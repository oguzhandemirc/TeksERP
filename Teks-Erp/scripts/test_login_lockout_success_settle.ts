// =============================================================================
// Test: başarılı giriş geniş (IP) kilit kovasını SIFIRLAMAZ (Y4; Adnan saha bulgusu, 2026-11-29)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_login_lockout_success_settle
// =============================================================================
// Bulgu: başarılı giriş geniş kovanın sayacını ve bloğunu sıfırlıyordu. Hesabı olan biri
// (eşik-1) yanlış deneme → kendi geçerli girişi → tekrar döngüsüyle başka hesabın parolasını
// ya da PIN uzayını SINIRSIZ tarıyordu.
//
// Kilitlenen sözleşme (`settleLoginSuccess`):
//   §1 hesap kimliği: dar kova sıfırlanır, geniş kovadan YALNIZ kendi hataları düşülür →
//      araya giriş sokan saldırgan fabrika ve vekil kipinde eşiğe varır; meşru kullanıcının
//      kendi yanlışları silinir.
//   §2 cihaz kimliği (PIN/kart, barındırılan `pin-dev` kovası dahil): yalnız kendi rezervasyonu.
//   §3 geniş kovanın aktif bloğu başarıyla kalkmaz; başkasının kurduğu kilit kalır; boşta çürüme.
//   §4 statik: controller giriş yollarında `resetLoginLockout` YOK; altı yol doğru türle settle eder.
//
// Global ayar YAZMAZ (yalnız kilit ayarını okur). Kovalar belgeleme IP'lerinden (198.51.100.0/24).
//
// Negatif sondalar (bir kezlik, geri alındı; sayılar commit mesajında):
//   P1 hesap kipinde geniş kova tamamen sıfırlandı (eski davranış) → kırmızı.
//   P2 cihaz kipinde kovalar tamamen sıfırlandı → kırmızı.
//   P3 PIN controller'ında settle yerine resetLoginLockout → kırmızı.
// =============================================================================
import { readFileSync } from "fs";
import { join } from "path";
import type { Request } from "express";
import prisma, { pool } from "../src/lib/prisma";
import {
  flushLoginLockoutPersistence,
  pinDeviceLockoutKeys,
  reserveLoginAttempt,
  resetLoginLockout,
  resolveLoginLockoutKeys,
  settleLoginSuccess,
  type LockoutKeySpec,
} from "../src/middlewares/login-lockout";
import { readPinLockoutConfig } from "../src/services/system-setting.service";

const AUTH_CTRL = join(__dirname, "../src/controllers/auth.controller.ts");
const DEVICE_CTRL = join(__dirname, "../src/controllers/device.controller.ts");

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${extra ? " — " + extra : ""}`);
}

const FACTORY_ENV: NodeJS.ProcessEnv = { NODE_ENV: "development" };
const PROXY_ENV: NodeJS.ProcessEnv = { NODE_ENV: "development", TRUST_PROXY: "1" };
const used: LockoutKeySpec[][] = [];
const STAMP = Date.now().toString(36);

function track(k: LockoutKeySpec[]): LockoutKeySpec[] {
  used.push(k);
  return k;
}
function keysFor(ip: string, identity: string, env: NodeJS.ProcessEnv): LockoutKeySpec[] {
  const req = { method: "POST", originalUrl: "/api/auth/login", ip, headers: {} } as unknown as Request;
  return track(resolveLoginLockoutKeys(req, `${identity}-${STAMP}`, env));
}
let ipSeq = Math.floor(Math.random() * 200);
function freshIp(): string {
  ipSeq = (ipSeq % 250) + 1;
  return `198.51.100.${ipSeq}`;
}

/** Y4 saldırısı: her turda (eşik-1) kurban denemesi + kendi geçerli girişi. Kaçıncı kurban
 *  denemesinde blok geldiğini döner (-1 = hiç). `rotate` = her denemede başka kurban (spraying). */
async function interleaveAttack(env: NodeJS.ProcessEnv, attempts: number, rounds: number, rotate: boolean): Promise<number> {
  const ip = freshIp();
  const self = keysFor(ip, "u:tst-saldirgan", env);
  let n = 0;
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < attempts - 1; i++) {
      n++;
      const victim = keysFor(ip, rotate ? `u:tst-kurban-${n}` : "u:tst-kurban", env);
      if ((await reserveLoginAttempt(victim)).blocked) return n;
    }
    const own = await reserveLoginAttempt(self);
    if (own.blocked) return n;
    settleLoginSuccess(self, "account");
  }
  return -1;
}

async function behaviour(): Promise<void> {
  const cfg = await readPinLockoutConfig();
  console.log(`(ayar: attempts=${cfg.attempts} longPenaltyMin=${cfg.longPenaltyMin})`);
  const A = cfg.attempts;
  check("ön koşul: eşik ≥ 2 (araya giriş senaryosu kurulabilir)", A >= 2, `${A}`);

  console.log("\n§1 Hesap kimliği — araya giriş sokan saldırgan");
  const f = await interleaveAttack(FACTORY_ENV, A, 20, true);
  check("fabrika kipi: kurban döndürüp araya kendi girişini sokan saldırgan eşiğe varır", f !== -1 && f <= A + 1, `blok ${f}. denemede`);
  const p = await interleaveAttack(PROXY_ENV, A, 40, true);
  check("vekil kipi: aynı spraying geniş (×5) kovada kilitlenir", p !== -1 && p <= 5 * A + 1, `blok ${p}. denemede`);

  for (const [name, env] of [["fabrika", FACTORY_ENV], ["vekil", PROXY_ENV]] as const) {
    const me = keysFor(freshIp(), "u:tst-mesru", env);
    for (let i = 0; i < A - 1; i++) await reserveLoginAttempt(me);
    await reserveLoginAttempt(me);
    settleLoginSuccess(me, "account");
    let blockedEarly = false;
    for (let i = 0; i < A - 1; i++) if ((await reserveLoginAttempt(me)).blocked) blockedEarly = true;
    check(`${name}: meşru kullanıcının kendi yanlışları başarıyla silinir (bütçe tazelenir)`, !blockedEarly);
  }

  console.log("\n§2 Cihaz kimliği (PIN/kart) — başarı önceki hataları silmez");
  {
    const dev = keysFor(freshIp(), "pin:tst-tablet", FACTORY_ENV);
    let blockedRound = -1;
    for (let r = 0; r < 10 && blockedRound === -1; r++) {
      for (let i = 0; i < A - 1; i++) {
        if ((await reserveLoginAttempt(dev)).blocked) { blockedRound = r; break; }
      }
      if (blockedRound !== -1) break;
      await reserveLoginAttempt(dev);
      settleLoginSuccess(dev, "device");
    }
    check("PIN: araya geçerli PIN sokmak kilidi sıfırlamaz", blockedRound !== -1 && blockedRound <= 1, `blok ${blockedRound}. turda`);

    const dev2 = keysFor(freshIp(), "pin:tst-tablet2", FACTORY_ENV);
    await reserveLoginAttempt(dev2);
    settleLoginSuccess(dev2, "device");
    let early = false;
    for (let i = 0; i < A - 1; i++) if ((await reserveLoginAttempt(dev2)).blocked) early = true;
    check("PIN: başarılı denemenin kendi rezervasyonu geri alınır (net sıfır)", !early);

    // Barındırılan kurulumun cihaz geneli kovası da geniştir: kaynak döndüren saldırgan sıfırlayamaz.
    const hostedDev = track(pinDeviceLockoutKeys(`tst-dev-${STAMP}`, true));
    check("pin-dev kovası geniş olarak işaretli", hostedDev.length === 1 && hostedDev[0]!.wide === true);
    const budget = 5 * A;
    for (let i = 0; i < budget - 2; i++) await reserveLoginAttempt([...keysFor(freshIp(), "pin:tst-dondur", PROXY_ENV), ...hostedDev]);
    const ok = [...keysFor(freshIp(), "pin:tst-dondur", PROXY_ENV), ...hostedDev];
    await reserveLoginAttempt(ok);
    settleLoginSuccess(ok, "device");
    let hostedBlock = false;
    for (let i = 0; i < 3 && !hostedBlock; i++) {
      hostedBlock = (await reserveLoginAttempt([...keysFor(freshIp(), "pin:tst-dondur", PROXY_ENV), ...hostedDev])).blocked;
    }
    check("barındırılan: geçerli PIN pin-dev kovasını sıfırlamaz", hostedBlock);
  }

  console.log("\n§3 Blok kalkmaz · yarış · boşta çürüme");
  {
    const ip = freshIp();
    const other = keysFor(ip, "u:tst-baska", FACTORY_ENV);
    const self = keysFor(ip, "u:tst-ben", FACTORY_ENV);
    for (let i = 0; i < A; i++) await reserveLoginAttempt(other);
    const blocked = await reserveLoginAttempt(self);
    check("ön koşul: geniş kova kilitli (başka kimlikle bile)", blocked.blocked);
    settleLoginSuccess(self, "account");
    const after = await reserveLoginAttempt(self);
    check("başarı geniş kovanın AKTİF bloğunu kaldırmaz", after.blocked, JSON.stringify(after));

    // Benim rezervasyonum doğrulamadayken başkası kilidi kurar → benim başarım o kilidi geri alamaz.
    const ip3 = freshIp();
    const mine = keysFor(ip3, "u:tst-yaris-ben", FACTORY_ENV);
    const theirs = keysFor(ip3, "u:tst-yaris-o", FACTORY_ENV);
    await reserveLoginAttempt(mine);
    for (let i = 0; i < A - 1; i++) await reserveLoginAttempt(theirs);
    settleLoginSuccess(mine, "account");
    const race = await reserveLoginAttempt(mine);
    check("yarış: başkasının kurduğu kilit sonradan biten başarıyla kalkmaz", race.blocked, JSON.stringify(race));

    // Eşiği kuran deneme BAŞARILI çıkarsa kendi kurduğu kilit geri alınır (meşru kullanıcı kilitlenmez).
    const ip4 = freshIp();
    const typo = keysFor(ip4, "u:tst-son-deneme", FACTORY_ENV);
    for (let i = 0; i < A - 1; i++) await reserveLoginAttempt(typo);
    const last = await reserveLoginAttempt(typo);
    check("ön koşul: eşiği son (başarılı) deneme kurdu", last.justLocked);
    settleLoginSuccess(typo, "account");
    check("kendi kurduğu kilit başarıyla geri alınır", !(await reserveLoginAttempt(typo)).blocked);

    const k = keysFor(freshIp(), "u:tst-curume", FACTORY_ENV);
    for (let i = 0; i < A - 1; i++) await reserveLoginAttempt(k);
    const realNow = Date.now;
    const skew = cfg.longPenaltyMin * 60_000 + 5_000;
    Date.now = () => realNow() + skew;
    try {
      let early = false;
      for (let i = 0; i < A - 1; i++) if ((await reserveLoginAttempt(k)).blocked) early = true;
      check("boşta çürüme: pencere geçince hatalar sıfırdan sayılır", !early);
    } finally {
      Date.now = realNow;
    }
  }
}

function handlerBody(src: string, name: string): string {
  const start = src.indexOf(`static async ${name}(`);
  if (start === -1) return "";
  const rest = src.slice(start + 1);
  const nextAt = rest.search(/\n  static async \w+\(/);
  return nextAt === -1 ? rest : rest.slice(0, nextAt);
}

function staticSection(): void {
  console.log("\n§4 Statik — controller giriş yolları");
  const files: Array<[string, string, Record<string, "account" | "device">]> = [
    ["auth.controller", readFileSync(AUTH_CTRL, "utf8"), {
      login: "account", loginCard: "device", loginQuickPin: "device", changePassword: "account", webTotpSet: "account",
    }],
    ["device.controller", readFileSync(DEVICE_CTRL, "utf8"), { onsiteApproveRebind: "account" }],
  ];
  let calls = 0;
  for (const [file, src, want] of files) {
    check(`${file} resetLoginLockout ÇAĞIRMAZ (tam temizlik giriş yolunda yasak)`, !/resetLoginLockout\(/.test(src));
    calls += [...src.matchAll(/settleLoginSuccess\(\w+,\s*"(account|device)"\)/g)].length;
    for (const [name, kind] of Object.entries(want)) {
      const re = new RegExp(`settleLoginSuccess\\(\\w+,\\s*"${kind}"\\)`);
      check(`${file}.${name}: settleLoginSuccess(..., "${kind}")`, re.test(handlerBody(src, name)));
    }
  }
  check("körlük zemini: 6 settleLoginSuccess çağrısı bulundu", calls === 6, `${calls}`);
}

async function main(): Promise<void> {
  console.log("=== Başarılı giriş geniş kilit kovasını sıfırlamaz (Y4) ===\n");
  try {
    await behaviour();
    staticSection();
  } finally {
    for (const k of used) resetLoginLockout(k);
    await flushLoginLockoutPersistence();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  await pool.end();
  process.exitCode = fail > 0 ? 1 : 0;
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  await pool.end();
  process.exitCode = 1;
});
