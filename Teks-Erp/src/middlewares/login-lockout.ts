// =============================================================================
// TeksERP - Login Deneme Kilidi (şifre + hızlı PIN + kart + ayar/yedek parolası)
// =============================================================================
// Kova başına ardışık yanlış denemeyi sayar, eşik aşılınca artan ceza uygular.
// Bellekteki harita tek süreçte otoritedir (F20 atomik rezervasyon senkron bölgede);
// her değişiklik `login-lockout-store`a yazılır ve açılışta geri yüklenir — yeniden
// başlatma kilidi/ceza merdivenini SIFIRLAMAZ. Anahtar SHA-256'lıdır: IP, kullanıcı adı,
// cihaz kimliği ne bellekte düz anahtar ne DB'de düz değer olarak durur.
// =============================================================================

import { createHash } from "node:crypto";
import type { Request } from "express";
import { readPinLockoutConfig } from "../services/system-setting.service";
import { loadActiveBuckets, pruneIdleBuckets, saveBucket } from "../services/helpers/login-lockout-store.helper";
import { uyari } from "../lib/logger";
import { readWebHardeningConfig, resolveClientIp } from "./web-hardening";
import { isHostedInstallation } from "../services/helpers/install-class.helper";
import { factoryMultiplierFor, readFactoryEgressConfig } from "./factory-egress";
import "../types/express-augment";

/** Anahtar başına deneme durumu: ardışık yanlış (fails), toplam ceza turu
 *  (penaltyRounds — escalate için), blok bitiş zamanı (epoch ms) ve son deneme
 *  anı (lastFailAt — F48 idle-decay için). */
type FailEntry = {
  fails: number; penaltyRounds: number; blockedUntil: number; lastFailAt: number;
  /** Y4: son rezervasyonun / kilidi kuranın sıra no'su + o andaki sayaç — eşiği kuran deneme BAŞARILI
   *  çıkarsa `settleLoginSuccess` yalnız KENDİ kurduğu kilidi geri alabilsin (kalıcı değil). */
  lastSeq?: number; lockSeq?: number; lockedAtFails?: number;
};

/** Rezervasyon sıra sayacı (tek süreç; yalnız eşitlik için). */
let reserveSeq = 0;

const failCounts = new Map<string, FailEntry>();
/** Bellek tavanı — bu sayının üstünde sweep ile bayat girişler budanır. */
const MAX_ENTRIES = 5000;

function hashKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

// ── Kalıcılık: açılışta bir kez yükle, değişeni arkadan yaz, saatte bir buda ──────────
let hydration: Promise<void> | null = null;
const dirty = new Set<string>();
let pendingFlush: Promise<void> | null = null;
let lastPruneMs = 0;
let lastPersistWarnMs = 0;
const PRUNE_EVERY_MS = 60 * 60 * 1000;

function warnPersist(err: unknown): void {
  // Kalıcılık düşerse kilit BELLEKTE çalışmaya devam eder; log'u boğmadan bildir.
  if (Date.now() - lastPersistWarnMs < 5 * 60 * 1000) return;
  lastPersistWarnMs = Date.now();
  uyari("login-lockout", "kilit kalıcı kopyası yazılamadı/okunamadı (bellekte sürüyor):", err instanceof Error ? err.message : err);
}

function ensureHydrated(): Promise<void> {
  if (!hydration) {
    hydration = loadActiveBuckets(MAX_ENTRIES)
      .then((rows) => {
        for (const r of rows) {
          if (!failCounts.has(r.keyHash)) {
            failCounts.set(r.keyHash, {
              fails: r.fails,
              penaltyRounds: r.penaltyRounds,
              blockedUntil: r.blockedUntil,
              lastFailAt: r.lastFailAt,
            });
          }
        }
      })
      .catch(warnPersist);
  }
  return hydration;
}

async function flushDirty(): Promise<void> {
  const keys = [...dirty];
  dirty.clear();
  for (const h of keys) {
    const e = failCounts.get(h);
    if (!e) continue;
    await saveBucket({ keyHash: h, ...e });
  }
  if (Date.now() - lastPruneMs > PRUNE_EVERY_MS) {
    lastPruneMs = Date.now();
    await pruneIdleBuckets();
  }
}

function markDirty(h: string): void {
  dirty.add(h);
  if (pendingFlush) return;
  pendingFlush = new Promise<void>((resolve) => setImmediate(resolve))
    .then(flushDirty)
    .catch(warnPersist)
    .finally(() => {
      pendingFlush = null;
      if (dirty.size > 0) markDirty([...dirty][0]!);
    });
}

/** Bekleyen yazımları bitirir — kapanışta ve bekçide ölçüm öncesi. */
export async function flushLoginLockoutPersistence(): Promise<void> {
  while (pendingFlush || dirty.size > 0) {
    if (!pendingFlush) markDirty([...dirty][0]!);
    await pendingFlush;
  }
}

/** Yalnız bekçi: süreç yeniden başlamış gibi belleği boşaltır (sonraki rezervasyon DB'den yükler). */
export async function simulateLockoutRestartForTests(): Promise<void> {
  await flushLoginLockoutPersistence();
  failCounts.clear();
  hydration = null;
}

/**
 * Login isteğinden kilit anahtarını çöz: IP öncelikli (LAN brute-force'a karşı
 * device-id'den daha sağlam — device-id spoof edilebilir). IP yoksa cihaz
 * kimliği (eşleşmiş cihaz ya da ham x-device-id), o da yoksa "unknown".
 */
export function resolveLoginLockoutKey(
  req: Request,
  /** Gerçek istemci IP'sini taşıyan güvenilen başlık — bkz. resolveClientIp. */
  clientIpHeader: string | null = null,
): string {
  const ip = resolveClientIp(req, clientIpHeader);
  if (ip) return ip;
  if (req.device?.deviceId) return `dev:${req.device.deviceId}`;
  const h = req.headers["x-device-id"];
  const v = Array.isArray(h) ? h[0] : h;
  if (typeof v === "string" && v.trim()) return `dev:${v.trim().slice(0, 64)}`;
  return "unknown";
}

/** Yapılandırılmış kenar başlığıyla istemci kaynağı (IPv6 /64'lü) — kilit dışı tavanlar için. */
export function resolveRequestSourceKey(req: Request, env: NodeJS.ProcessEnv = process.env): string {
  return resolveLoginLockoutKey(req, readWebHardeningConfig(env, () => {}).clientIpHeader);
}

// =============================================================================
// TERS VEKİL ARKASINDA ANAHTAR: iki katman (2026-08-14, internete açma)
// =============================================================================
// Yukarıdaki tek-anahtar (=IP) modeli fabrika LAN'ında DOĞRUDUR ve gerekçesi
// `auth.controller.ts`te yazılı: her cihaz kendi IP'sini taşır, dolayısıyla
// kullanıcı adını anahtara katmamak password-spraying'i kapatır.
//
// ⚠️ İnternete açılınca aynı model TERSİNE DÖNER. nginx/Cloudflare arkasında
// `req.ip` bütün ziyaretçiler için AYNI kenar IP'sidir; şifresini yanlış giren
// İLK ziyaretçi 5 denemede TÜM kurulumu kilitler — kimlik doğrulama gerektirmeyen,
// tek kişilik bir hizmet kesintisi. (`trust proxy` set edilirse `req.ip` yeniden
// gerçek istemci IP'si olur ve bu senaryo büyük ölçüde kapanır; ama kurumsal
// NAT arkasındaki ofis hâlâ tek IP'dir — yani "tek kişi hepsini kilitler"
// riski tamamen bitmez.)
//
// ÇÖZÜM: kimliği anahtara KATMAK ama IP katmanını da BIRAKMAK — iki kova:
//   • DAR  (`ip|kimlik`, bütçe ×1)  → hesabı brute-force'tan korur.
//   • GENİŞ(`ip`,        bütçe ×N)  → aynı kaynaktan çok hesap denemesini
//                                     (password spraying) yakalar.
// Yalnız dar kova olsaydı saldırgan kullanıcı adını değiştirerek kilidi
// atlardı (mevcut yorumun haklı olarak korktuğu şey). Yalnız geniş kova
// olsaydı bugünkü demo-kilitleme sorunu sürerdi. İkisi birlikte, meşru
// kullanıcının komşusunu kilitlemeden saldırganı durdurur.
//
// Bu davranış `LOGIN_LOCKOUT_SCOPE`/`TRUST_PROXY` ile açılır; ortam değişkeni
// YOKKEN geniş kova ×1'dir (eşik bugünkü gibi IP başına) ve dar kova yalnız
// başarılı girişin kendi hatalarını geniş kovadan düşmesi için tutulur (Y4).
// =============================================================================

/** Bir kilit kovası: anahtar + eşik çarpanı (1 = bugünkü eşik). */
export type LockoutKeySpec = {
  key: string;
  budgetMultiplier: number;
  /** Başarılı girişte ceza merdiveni de sıfırlanır (O4: yalnız DAR kova — sahibi kanıtladı; geniş kova paylaşımlı). */
  resetPenaltyOnSuccess?: boolean;
  /** Kaynağın (IP / cihaz geneli) ORTAK kovası — başarılı giriş onu SIFIRLAMAZ (Y4, `settleLoginSuccess`). */
  wide?: boolean;
};

/**
 * GENİŞ (IP) kovanın bütçe çarpanı. 5 seçildi: varsayılan eşik 5 deneme →
 * IP başına 25 hatalı deneme. Meşru bir ofis (tek NAT IP'si) gün içinde bu
 * kadar yanlış şifre üretmez; buna karşılık 25 farklı hesabı deneyen bir
 * spray tam da bu sınıra takılır.
 */
export const WIDE_KEY_BUDGET_MULTIPLIER = 5;

/**
 * Barındırılanda hızlı PIN'e CİHAZ GENELİ kova (`pin-dev:<cihaz>`, VDS O3): kaynak döndüren saldırgan
 * onaylı bir tabletin PIN uzayını IP başına kovalarla tarayamasın. Bütçe geniş kovanınki (paylaşılan
 * tablette operatörler birbirini kilitlemesin); LAN'da kova yok (bayt-aynı).
 */
export function pinDeviceLockoutKeys(deviceId: string | null | undefined, hosted = isHostedInstallation()): LockoutKeySpec[] {
  return hosted && deviceId ? [{ key: `pin-dev:${deviceId}`, budgetMultiplier: WIDE_KEY_BUDGET_MULTIPLIER, wide: true }] : [];
}

/** Kimlik parçasını normalize et — anahtar patlamasını ve büyük/küçük harf
 *  ayrışmasını önler ("Admin" ile "admin" AYNI kova olmalı). */
function normalizeIdentity(identity: string | null | undefined): string {
  const v = (identity ?? "").trim().toLowerCase();
  return v ? v.slice(0, 80) : "-";
}

/**
 * Bu giriş denemesinin sayılacağı kovalar.
 *
 * `identity` ÇAĞIRANIN sorumluluğundadır ve **sır olmamalıdır**: şifre yolunda
 * kullanıcı adı, kart/PIN yolunda cihaz kimliği kullanılır. Kart kodunu ya da
 * PIN'i kimlik olarak vermek onları bellek-içi bir haritanın anahtarına yazmak
 * olurdu; ayrıca sır her denemede değişeceği için kova hiç dolmaz, yani koruma
 * sessizce kaybolurdu.
 */
export function resolveLoginLockoutKeys(
  req: Request,
  identity?: string | null,
  /** Yalnız bekçi için: `process.env`i mutasyona uğratıp geri almak paralel
   *  koşumda sızdıran bir desendir; kapsam kararı buradan enjekte edilebilir. */
  env: NodeJS.ProcessEnv = process.env,
): LockoutKeySpec[] {
  // Uyarılar boot'ta app.ts tarafından basılıyor — her giriş denemesinde
  // tekrarlamak log'u boğar, o yüzden burada sessiz okunur.
  const { loginLockoutScope, clientIpHeader } = readWebHardeningConfig(env, () => {});
  const ipKey = resolveLoginLockoutKey(req, clientIpHeader);
  const method = lockoutMethodOf(identity);
  // Ceza merdiveni başarıda yalnız HESAP kimlikli dar kovada sıfırlanır; PIN/kart dar kovası CİHAZDIR — kendi
  // PIN'ini bilen biri o cihazın merdivenini sıfırlayamasın.
  const narrow: LockoutKeySpec = {
    key: `${ipKey}|${normalizeIdentity(identity)}`,
    budgetMultiplier: 1,
    resetPenaltyOnSuccess: method === "password",
  };
  // Y4: fabrika kipinde de dar kova tutulur; eşik değişmez (geniş ×1 → aynı IP'den 5 hata yine kilit), işi
  // başarılı girişin geniş kovadan YALNIZ kendi hatalarını düşebilmesidir.
  if (loginLockoutScope === "ip") return [narrow, { key: ipKey, budgetMultiplier: 1, wide: true }];
  // O4: geniş kova YÖNTEME göre ayrı (parola `ip` — eski anahtar korunur; PIN/kart önekli) → tabletlerin PIN
  // yanlışları ofisin parola girişini kilitlemez. Kanıtlı cihazdan PIN/kart geniş kovaya hiç girmez (dar kova cihazdır).
  if (method !== "password" && req.device?.proofVerified) return [narrow];
  const factory = factoryMultiplierFor(ipKey, readFactoryEgressConfig(env, () => {}));
  const wideKey = method === "password" ? ipKey : `${method}|${ipKey}`;
  return [narrow, { key: wideKey, budgetMultiplier: WIDE_KEY_BUDGET_MULTIPLIER * factory, wide: true }];
}

/** Kimlik önekinden yöntem: `pin:` · `card:` · diğerleri (u:, sp:, cp:, bp:, wt:) parola sınıfı. */
function lockoutMethodOf(identity: string | null | undefined): "password" | "pin" | "card" {
  const v = (identity ?? "").trim().toLowerCase();
  if (v.startsWith("pin:")) return "pin";
  if (v.startsWith("card:")) return "card";
  return "password";
}

/** `string` (eski sözleşme) ya da kova listesi → kova listesi (+ SHA-256 anahtar). */
function toSpecs(key: string | LockoutKeySpec[]): Array<LockoutKeySpec & { hash: string }> {
  const specs = typeof key === "string" ? [{ key, budgetMultiplier: 1 }] : key;
  return specs.map((s) => ({ ...s, hash: hashKey(s.key) }));
}

/**
 * F20: Login denemesini ATOMİK rezerve et — blok kontrolü + sayaç artışı tek
 * çağrıda, get→mutate→set arasında AWAIT YOK. Node tek-thread olduğundan ayar
 * okumaları bittikten sonraki senkron bölge, N paralel isteği seri işletir; her
 * biri kendi fails++'ını görür → eşik tam sayıda denemede kurulur (eski
 * check→verify→record akışında N istek record'dan önce check'i geçip
 * brute-force penceresi açıyordu).
 *
 * Deneme başarısız VARSAYIMIYLA sayılır; başarılı giriş `settleLoginSuccess` ile
 * kendi payını geri alır. Eşiği kuran deneme yine doğrulamaya geçer, SONRAKİ
 * denemeler bloklanır (orijinal "N deneme sonra kilit" semantiği korunur). Kilit
 * kapatılamaz: `pinLockoutEnabled` yalnız `true` olabilir (O-04).
 *
 * ⚠️ `justLocked` = "kilit TAM BU DENEMEDE kuruldu" (bir kova ilk kez
 * `blockedUntil` aldı). Çağıranlar denetim satırını YALNIZ bu anda yazar.
 * Gerekçe ÖLÇÜLDÜ (D2, 2026-09-03): audit `blocked` dalında yazılıyordu, yani
 * kilitliyken gelen HER istek bir satır üretiyordu — 60 paralel istek 60 satır
 * ekledi (koşum toplamı 319 LOCKED). Yetkili bir oturumdan saniyede yüzlerce
 * satırla `system_logs` şişirilebiliyordu ve asıl sinyal ("kilit kuruldu")
 * gürültüde kayboluyordu. Olay bir DURUM değil bir GEÇİŞTİR; bir kez yazılır.
 *
 * ⚠️ `justLocked` dönen istek `blocked:false`tur ve doğrulamaya DEVAM EDER —
 * bu, "N deneme sonra kilit" semantiğinin doğal sonucudur; kilit bir SONRAKİ
 * istekte hissedilir.
 */
export async function reserveLoginAttempt(
  key: string | LockoutKeySpec[],
): Promise<{ blocked: boolean; retryAfterSec: number; justLocked: boolean }> {
  // Beş ayar TEK sorguda (readPinLockoutConfig). Önbellek YOK — her denemede canlı
  // DB okunur, yani "middleware tazeliği" garantisi aynen korunur; yalnız
  // round-trip 5→1 iner. Ayrıca bu, aşağıdaki SENKRON BÖLGE invariant'ını
  // GÜÇLENDİRİR: iki await aşaması (enabled, sonra Promise.all) yerine tek
  // interleaving noktası kalır.
  // Kilit KAPATILAMAZ (O-04): `enabled` okunmaz, kapalı dalı yoktur.
  const { attempts, penaltySec, escalateAfter, longPenaltyMin } = await readPinLockoutConfig();
  await ensureHydrated();

  // --- SENKRON BÖLGE: buradan sonra await YOK → paralel N istek seri işlenir. ---
  const now = Date.now();
  const specs = toSpecs(key);

  // 1) BLOK KONTROLÜ — hiçbir sayaç ARTMADAN, TÜM kovalar için. Kontrol ile
  //    rezervasyon ayrı turlarda: tek turda yapılsaydı ilk kova bloklu iken
  //    ikinci kovanın sayacı artmış olurdu, yani bloklu bir istemci geniş kovayı
  //    doldurmaya devam eder ve cezayı sonsuza uzatırdı.
  let blockedForMs = 0;
  for (const spec of specs) {
    const e = failCounts.get(spec.hash);
    if (e && e.blockedUntil > now) blockedForMs = Math.max(blockedForMs, e.blockedUntil - now);
  }
  if (blockedForMs > 0) {
    return { blocked: true, retryAfterSec: Math.ceil(blockedForMs / 1000), justLocked: false };
  }

  // 2) REZERVASYON — her kova kendi eşiğiyle (çarpan 1 = bugünkü eşik).
  let justLocked = false;
  let newBlockMs = 0;
  const seq = ++reserveSeq;
  for (const spec of specs) {
    const entry = failCounts.get(spec.hash)
      ?? { fails: 0, penaltyRounds: 0, blockedUntil: 0, lastFailAt: 0 };
    // F48: escalation ladder (penaltyRounds) idle sürede çürür — meşru kullanıcı
    // kalıcı olarak uzun-cezaya yapışmasın. Pencere = longPenaltyMin (yeni ayar YOK).
    const decayMs = Math.max(1, longPenaltyMin) * 60_000;
    if (entry.lastFailAt > 0 && now - entry.lastFailAt > decayMs) {
      const drop = Math.floor((now - entry.lastFailAt) / decayMs);
      entry.penaltyRounds = Math.max(0, entry.penaltyRounds - drop);
      // Y4: başarılı giriş geniş kovayı artık sıfırlamadığından hatalar boşta ÇÜRÜR (ortak NAT'taki ofis gün
      // boyu biriktirmez); sürekli deneyenin sayacı çürümez — her deneme pencereyi tazeler.
      entry.fails = 0;
    }
    entry.lastFailAt = now;
    entry.lastSeq = seq;
    entry.fails += 1;
    // Eşik kovanın bütçesiyle ölçeklenir: dar kova ×1 (hesabı korur), geniş
    // (IP) kova ×N (spraying'i yakalar ama tek meşru kullanıcıyı kilitlemez).
    const budget = Math.max(1, attempts * spec.budgetMultiplier);
    if (entry.fails >= budget) {
      entry.penaltyRounds += 1;
      entry.lockSeq = seq;
      entry.lockedAtFails = entry.fails;
      entry.fails = 0;
      entry.blockedUntil =
        entry.penaltyRounds >= escalateAfter
          ? now + longPenaltyMin * 60 * 1000
          : now + penaltySec * 1000;
      // GEÇİŞ ANI — çağıranın denetim satırını yazacağı tek nokta.
      justLocked = true;
      newBlockMs = Math.max(newBlockMs, entry.blockedUntil - now);
    }
    failCounts.set(spec.hash, entry);
    rememberLabel(spec.hash, spec.key);
    markDirty(spec.hash);
  }

  // Sınırsız büyümeyi önle: tavan aşılınca aktif olmayan (blok bitmiş + fails=0 +
  // escalation yok) bayat girişleri buda. F48: penaltyRounds>0 olan escalation
  // state'i erken budanmasın (başarı sonrası fails=0 kalabilir).
  if (failCounts.size > MAX_ENTRIES) {
    for (const [k, e] of failCounts) {
      if (e.blockedUntil < now && e.fails === 0 && e.penaltyRounds === 0) failCounts.delete(k);
    }
  }

  // ⚠️ `retryAfterSec` burada BİLGİDİR, sözleşme değil: istek bloklanmadı (bu
  // deneme doğrulamaya geçer), yalnız kilidin kurulduğu an denetime yazılabilsin
  // diye cezanın süresi taşınır. `blocked` yüklemine bakmadan başlığa/mesaja
  // basan bir çağıran kullanıcıya yanlış cümle kurar.
  return { blocked: false, retryAfterSec: Math.ceil(newBlockMs / 1000), justLocked };
}

/**
 * TAM TEMİZLİK: verilen kovaların sayacını ve aktif bloğunu sıfırlar, geniş kova dahil.
 * ⚠️ GİRİŞ YOLUNDA KULLANILMAZ — başarılı giriş `settleLoginSuccess`ten geçer (Y4; bekçi
 * `test_login_lockout_success_settle` controller'larda bu çağrıyı yasaklar). Yalnız bekçi temizliği içindir.
 * F48: penaltyRounds yalnız `resetPenaltyOnSuccess` kovada silinir (idle-decay ile çürür).
 */
export function resetLoginLockout(key: string | LockoutKeySpec[]): void {
  for (const spec of toSpecs(key)) {
    const e = failCounts.get(spec.hash);
    if (!e) continue;
    e.fails = 0;
    e.blockedUntil = 0;
    if (spec.resetPenaltyOnSuccess) e.penaltyRounds = 0;
    markDirty(spec.hash);
  }
}

/**
 * Y4 (Adnan saha bulgusu, 2026-11-29): başarılı girişin kilide etkisi. Eskiden geniş (IP) kova da
 * sıfırlanıyordu: hesabı olan biri "4 yanlış + kendi doğru girişi" döngüsüyle başka hesabın parolasını
 * ya da PIN uzayını SINIRSIZ tarıyordu.
 * - `"account"` (parola girişi `u:`, parola değiştirme `cp:`, web TOTP `wt:`): dar kova sıfırlanır;
 *   geniş kovadan YALNIZ bu kimliğin kendi hataları (dar sayaç kadar) düşülür, geniş bloğu kaldırılmaz.
 * - `"device"` (PIN, kart): başarı önceki hataların sahibini kanıtlamaz → her kovada yalnız bu
 *   denemenin rezervasyonu geri alınır.
 * Eşiği BU başarılı deneme kurduysa o kilit geri alınır; başkasının kurduğu kilit kalır.
 */
export function settleLoginSuccess(key: string | LockoutKeySpec[], identityKind: "account" | "device"): void {
  const specs = toSpecs(key);
  // Bu denemenin sıra no'su dar kovadan okunur (dar kova kimliğe özeldir).
  let mySeq: number | undefined;
  for (const spec of specs) {
    if (!spec.wide) mySeq = failCounts.get(spec.hash)?.lastSeq ?? mySeq;
  }
  if (identityKind === "device") {
    for (const spec of specs) {
      const e = failCounts.get(spec.hash);
      if (!e) continue;
      if (lockedBy(e, mySeq)) undoOwnLock(e, 1);
      else if (e.fails > 0) e.fails -= 1;
      markDirty(spec.hash);
    }
    return;
  }
  let credit = 1; // en az bu denemenin kendi rezervasyonu
  for (const spec of specs) {
    if (spec.wide) continue;
    const e = failCounts.get(spec.hash);
    if (!e) continue;
    credit = Math.max(credit, lockedBy(e, mySeq) ? (e.lockedAtFails ?? 1) : e.fails);
    e.fails = 0;
    e.blockedUntil = 0;
    e.lockSeq = undefined;
    if (spec.resetPenaltyOnSuccess) e.penaltyRounds = 0;
    markDirty(spec.hash);
  }
  for (const spec of specs) {
    if (!spec.wide) continue;
    const e = failCounts.get(spec.hash);
    if (!e) continue;
    if (lockedBy(e, mySeq)) undoOwnLock(e, credit);
    else e.fails = Math.max(0, e.fails - credit);
    markDirty(spec.hash);
  }
}

/** Bu denemenin kurduğu kilidi geri al: sayaç kilit öncesine döner, `credit` düşülür. */
function undoOwnLock(e: FailEntry, credit: number): void {
  e.blockedUntil = 0;
  e.penaltyRounds = Math.max(0, e.penaltyRounds - 1);
  e.fails = Math.max(0, (e.lockedAtFails ?? 0) - credit);
  e.lockSeq = undefined;
}

/** Kilidi `seq` rezervasyonu mu kurdu ve ondan sonra kovaya dokunan olmadı mı? */
function lockedBy(e: FailEntry, seq: number | undefined): boolean {
  return seq !== undefined && e.blockedUntil > 0 && e.lockSeq === seq && e.lastSeq === seq;
}

/**
 * F49: brute-force OLMAYAN sonuç (409 SESSION_EXISTS, 403 yöntem-kapalı) sonrası
 * bu denemenin assume-fail rezervasyonunu TEK adım geri al (fails--). resetLoginLockout'tan
 * farkı: birikmiş gerçek 401 hatalarını SİLMEZ — yalnız kendi artışını düşer; böylece
 * saldırgan araya 403/409 sokarak lockout'u sıfırlayamaz. (Nadir durum: bu deneme eşiği
 * tetiklediyse fails zaten 0 + blok kuruldu → güvenli tarafta blok bırakılır.)
 */
export function releaseLoginAttempt(key: string | LockoutKeySpec[]): void {
  for (const spec of toSpecs(key)) {
    const e = failCounts.get(spec.hash);
    if (!e) continue;
    if (e.fails > 0) e.fails -= 1;
    markDirty(spec.hash);
  }
}

// ─── Yönetici görünümü (O4): kilitli kovalar + audit'li kaldırma ─────────────────────────────────
// DB yalnız SHA-256 özeti tutar; okunur etiket (IP | kimlik — sır yok) bu süreçte görülen kovalar için
// bellekte. Yeniden başlatma öncesinden kalan kovada etiket null (yalnız kısa özet gösterilir).
const labels = new Map<string, string>();
const MAX_LABELS = 5000;

function rememberLabel(hash: string, key: string): void {
  if (labels.size >= MAX_LABELS && !labels.has(hash)) labels.delete(labels.keys().next().value as string);
  labels.set(hash, key.slice(0, 200));
}

export type BlockedLoginBucket = { id: string; label: string | null; blockedUntil: Date; penaltyRounds: number };

/** Şu an kilitli kovalar (en geç açılan önce). */
export async function listBlockedLoginBuckets(now = Date.now()): Promise<BlockedLoginBucket[]> {
  await ensureHydrated();
  const out: BlockedLoginBucket[] = [];
  for (const [hash, e] of failCounts) {
    if (e.blockedUntil > now && !isProtectedGateLabel(labels.get(hash) ?? null)) {
      out.push({ id: hash, label: labels.get(hash) ?? null, blockedUntil: new Date(e.blockedUntil), penaltyRounds: e.penaltyRounds });
    }
  }
  return out.sort((a, b) => b.blockedUntil.getTime() - a.blockedUntil.getTime());
}

/** Ayar/yedek şifresi, parola değişimi ve web-TOTP kapılarının kovaları: yönetici bu kilitleri GÖRMEZ ve
 *  KALDIRAMAZ — ayar şifresi admin'i korumalı ayardan uzak tutan ikinci kapıdır (O-04, superadmin.md). */
export function isProtectedGateLabel(label: string | null): boolean {
  return label !== null && /^(sp|bp|cp|wt):/.test(label);
}

/** Yalnız etiketi bilinen GİRİŞ kovası kaldırılabilir; etiketsiz kova (yeniden başlatma öncesi) türü belirsiz → fail-closed. */
export function isReleasableLoginLabel(label: string | null): boolean {
  return label !== null && !isProtectedGateLabel(label);
}

export type ReleaseLoginBucketResult =
  | { status: "OK"; bucket: BlockedLoginBucket }
  | { status: "NOT_ACTIVE" }
  | { status: "NOT_RELEASABLE" };

/** Kilidi kaldırır (sayaç + ceza merdiveni sıfır). Kontrol ile mutasyon arasında await yok (atomik). */
export async function releaseBlockedLoginBucket(id: string, now = Date.now()): Promise<ReleaseLoginBucketResult> {
  await ensureHydrated();
  const e = failCounts.get(id);
  if (!e || e.blockedUntil <= now) return { status: "NOT_ACTIVE" };
  if (!isReleasableLoginLabel(labels.get(id) ?? null)) return { status: "NOT_RELEASABLE" };
  const before: BlockedLoginBucket = { id, label: labels.get(id) ?? null, blockedUntil: new Date(e.blockedUntil), penaltyRounds: e.penaltyRounds };
  e.fails = 0;
  e.blockedUntil = 0;
  e.penaltyRounds = 0;
  markDirty(id);
  await flushLoginLockoutPersistence();
  return { status: "OK", bucket: before };
}
