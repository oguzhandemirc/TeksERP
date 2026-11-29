// =============================================================================
// MAKİNE KARNESİ — tezgâh başına 4 puan, elle hesapla eşit (GERÇEK DB + süreç içi HTTP)
// =============================================================================
// Koşum: npx tsx scripts/run-all-tests.ts makine_karnesi   (DB'ye YAZAR; TST-MK fikstürü; ayarlar fotoğrafa döner)
//   §0 saf: hata puanı sırası (kayıtlı → boyut/sabit → tür tahmini → puansız) · alan formülü four-point ile özdeş
//   §1 iki tezgâh, bilinen fikstür: metre · top · kusur · puan · 100 m² başına · 1. kalite % · kaynak beyanı
//   §2 tezgâh bağı yalnız doff'tan (KK1 makinesi `createdMachineId` OKUNMAZ); iptal top, dönem dışı doff, iptal muayene sayılmaz
//   §3 özet Σ/Σ · kırılım (kumaş/vardiya/dokumacı) · doff'suz dokuma topu "atanmamış" kovasında
//   §4 süzgeç: tezgâh · kumaş · vardiya · dokumacı · bilinmeyen lot → boş; seçenekler süzgeçten bağımsız
//   §5 HTTP: zarf + suzgec · strict 400 · dokuma kapalı → 403 MODULE_DISABLED
// NEGATİF SONDA (arşiv notu "Makine Karnesi"): ① `errorPoints` tahmin kolu sökülünce §0b/§1c/§1d ❌;
//   ② makine `doffEvent.machine` yerine `createdMachineId`den okununca §1a/§2a ❌.
// =============================================================================
import type { AddressInfo } from "node:net";
import { Prisma, QualityGradeRole, RollEntrySource, RollStatus, StationType } from "@prisma/client";
import app from "../src/app";
import prisma, { pool } from "../src/lib/prisma";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { ensureTestAdmin, kosumaOzguParola } from "./fixture-test-user";
import { fixtureWarehouseId } from "./fixture-warehouse";
import { factoryYmd } from "../src/constants/time";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { loadQualityRoles } from "../src/services/helpers/quality-role.helper";
import { scorePer100M2 } from "../src/services/helpers/four-point.helper";
import { errorPoints, scoreRoll } from "../src/services/helpers/makine-karnesi.helper";
import { makineKarnesiReport, type MakineKarnesiRow } from "../src/services/reports/makine-karnesi.report.service";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}
const TAG = `TST-MK-${process.pid}`;
const DAY = 86_400_000;
const D = (v: number) => new Prisma.Decimal(v);
const FLAGS = [SETTING_KEYS.PRODUCTION_ENABLED, SETTING_KEYS.DOKUMA_ENABLED];
const setSetting = (key: string, v: Prisma.InputJsonValue) => prisma.systemSetting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
const ago = (d: number) => new Date(Date.now() - d * DAY);

function pure(): void {
  console.log("── §0 saf ──");
  const e = (o: Partial<Parameters<typeof errorPoints>[0]>) => ({ startMeter: D(1), points: null, sizeClass: null, fixedPoints: null, estimatedPoints: null, ...o });
  check("§0a kayıtlı puan önce, sonra boyut, sonra sabit", errorPoints(e({ points: 3, estimatedPoints: 1 })).puan === 3 && errorPoints(e({ sizeClass: "IN_6_TO_9", estimatedPoints: 1 })).puan === 3 && errorPoints(e({ fixedPoints: 4, estimatedPoints: 1 })).tur === "KAYITLI");
  check("§0b ⭐ boy/sabit yoksa tür varsayılanı TAHMİN", errorPoints(e({ estimatedPoints: 2 })).puan === 2 && errorPoints(e({ estimatedPoints: 2 })).tur === "TAHMIN");
  check("§0c hiçbiri yoksa puansız (null, sıfır değil)", errorPoints(e({})).puan === null && errorPoints(e({})).tur === "PUANSIZ");
  const s = scoreRoll({ lengthM: D(200), itemWidthCm: D(150), rollWidth: null, isFirstQuality: false, inspection: null, errors: [e({ fixedPoints: 4 })] });
  const ref = scorePer100M2(4, D(150), D(200))!;
  check("§0d alan = en × boy; 100 m² skoru four-point formülüyle özdeş", s.alanCmM?.equals(D(30000)) === true && ref.toFixed(4) === D(4).mul(10000).div(30000).toFixed(4));
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(`⛔ ${engel}`);
    process.exitCode = 2;
    await pool.end();
    return;
  }
  console.log("=== MAKİNE KARNESİ ===\n");
  pure();
  const foto = await prisma.systemSetting.findMany({ where: { key: { in: FLAGS } }, select: { key: true, value: true } });
  const roles = await loadQualityRoles(prisma);
  const first = roles.find(QualityGradeRole.FIRST);
  check("§1z zemin: '1. kalite' rolü atanmış", first !== null);
  const other = await prisma.qualityGrade.findFirst({ where: { id: { not: first?.id }, isActive: true }, select: { id: true } });
  const cred = await ensureTestAdmin({ password: kosumaOzguParola() });
  const admin = await prisma.user.findFirstOrThrow({ where: { username: cred.username }, select: { id: true } });
  const wh = await fixtureWarehouseId();

  const k1 = await prisma.item.create({ data: { code: `${TAG}-K1`, name: `${TAG} K1 kumaş`, itemType: "FABRIC", unit: "MT", widthCm: D(150) }, select: { id: true } });
  const k2 = await prisma.item.create({ data: { code: `${TAG}-K2`, name: `${TAG} K2 kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } });
  const dt = async (s: string, o: { fixedPoints?: number; estimatedPoints?: number }) =>
    prisma.defectType.create({ data: { code: `${TAG}-${s}`.slice(0, 32), name: `${TAG} ${s}`, ...o }, select: { id: true } });
  const dtFixed = await dt("SABIT", { fixedPoints: 4 });
  const dtEst = await dt("TAHMIN", { estimatedPoints: 2 });
  const dtNone = await dt("BOS", {});
  const st = await prisma.station.create({ data: { name: `${TAG}-DOKUMA`, code: `${TAG}-DK`.slice(0, 32), type: StationType.INTERNAL, kind: "WEAVING" }, select: { id: true } });
  const mA = await prisma.machine.create({ data: { stationId: st.id, name: `${TAG} Tezgâh A`, code: `${TAG}-A`.slice(0, 32) }, select: { id: true } });
  const mB = await prisma.machine.create({ data: { stationId: st.id, name: `${TAG} Tezgâh B`, code: `${TAG}-B`.slice(0, 32) }, select: { id: true } });
  const shiftCode = `M${process.pid % 1000000}`.slice(0, 8);
  const shift = await prisma.shiftDefinition.create({ data: { code: shiftCode, name: `${TAG} tam gün`, startMinute: 0, durationMinutes: 1440, sortOrder: -100000 }, select: { id: true } });

  const doffIds: string[] = [];
  const rollIds: string[] = [];
  let seq = 0;
  const doff = async (machineId: string, daysAgo: number, createdById: string | null) => {
    const d = await prisma.doffEvent.create({ data: { machineId, doffedAt: ago(daysAgo), pieceCount: 1, counterSource: "OPERATOR", code: `${TAG}-D${++seq}`, createdById }, select: { id: true } });
    doffIds.push(d.id);
    return d.id;
  };
  const roll = async (o: { itemId: string; m: number; doffEventId: string | null; first: boolean; width?: number; status?: RollStatus; createdMachineId?: string }) => {
    const r = await prisma.roll.create({
      data: {
        barcode: `${TAG}-R${++seq}`, itemId: o.itemId, initialQty: o.m, currentQty: o.m, warehouseId: wh, entrySource: RollEntrySource.WEAVING,
        doffEventId: o.doffEventId, qualityGradeId: o.first ? first?.id ?? null : other?.id ?? null, width: o.width ?? null,
        status: o.status ?? RollStatus.STOCK, createdMachineId: o.createdMachineId ?? null,
      },
      select: { id: true },
    });
    rollIds.push(r.id);
    return r.id;
  };
  const err = (rollId: string, defectTypeId: string, meter: number) => prisma.rollError.create({ data: { rollId, defectTypeId, startMeter: D(meter), errorType: "test" } });
  const inspect = (rollId: string, o: { points: number; defects: number; voided?: boolean }) => prisma.rollInspection.create({
    data: {
      rollId, phase: "RAW", inspectedLengthM: D(100), widthCm: D(150), widthSource: "ITEM_CARD", totalPoints: o.points, defectCount: o.defects, unplacedDefectCount: 0,
      ruleSnapshot: {}, inspectedById: admin.id, ...(o.voided ? { voidedAt: new Date(), voidedById: admin.id, voidReason: "test" } : {}),
    },
  });

  const server = app.listen(0);
  await new Promise<void>((res) => server.once("listening", () => res()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for (const k of FLAGS) await setSetting(k, "true");
    const dA = await doff(mA.id, 2, admin.id);
    const dB = await doff(mB.id, 2, null);
    const dOld = await doff(mA.id, 40, admin.id);
    // A: R1 muayeneli (12 puan / 5 kusur, 150 × 100) — KK1 makinesi B olarak damgalı (bağ doff'tan okunmalı).
    const r1 = await roll({ itemId: k1.id, m: 100, doffEventId: dA, first: true, createdMachineId: mB.id });
    await inspect(r1, { points: 12, defects: 5 });
    // A: R2 saha kaydı — sabit 4 + tahmin 2 + puansız; iptal muayene (99 puan) okunmaz. 150 × 200.
    const r2 = await roll({ itemId: k1.id, m: 200, doffEventId: dA, first: false });
    await err(r2, dtFixed.id, 10); await err(r2, dtEst.id, 50); await err(r2, dtNone.id, 80);
    await inspect(r2, { points: 99, defects: 9, voided: true });
    // B: R3 kusursuz, en topta 100 cm; R4 eni bilinmiyor + tahmin 2.
    await roll({ itemId: k2.id, m: 50, doffEventId: dB, first: true, width: 100 });
    const r4 = await roll({ itemId: k2.id, m: 80, doffEventId: dB, first: true });
    await err(r4, dtEst.id, 5);
    // Sayılmayanlar: iptal top, dönem dışı doff.
    const rc = await roll({ itemId: k1.id, m: 500, doffEventId: dA, first: false, status: RollStatus.CANCELLED });
    await err(rc, dtFixed.id, 1);
    await roll({ itemId: k1.id, m: 700, doffEventId: dOld, first: false });

    const range = { from: factoryYmd(ago(10)), to: factoryYmd(new Date()) };
    const before = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id] });
    await roll({ itemId: k1.id, m: 70, doffEventId: null, first: false });
    const rep = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id] });
    const row = (id: string): MakineKarnesiRow | undefined => rep.data.satirlar.find((r) => r.machine.id === id);
    const a = row(mA.id);
    const b = row(mB.id);

    console.log("── §1 tezgâh satırları ──");
    check("§1a ⭐ A: 2 top · 300 m (iptal ve dönem dışı yok)", a?.top === 2 && a.metre === 300, JSON.stringify(a && { top: a.top, m: a.metre }));
    check("§1b A: kusur 5 (ölçülen) + 3 (saha) = 8", a?.kusur === 8, String(a?.kusur));
    check("§1c ⭐ A: puan 12 + 4 + 2 (tahmin) = 18", a?.toplamPuan === 18, String(a?.toplamPuan));
    check("§1d ⭐ A: 18 × 10 000 / 45 000 = 4,00 / 100 m²", a?.yuzM2Puan === 4, String(a?.yuzM2Puan));
    check("§1e A: 1. kalite 100/300 = %33,3", a?.birinciKalitePct === 33.3, String(a?.birinciKalitePct));
    check("§1f A kaynak: 1 muayeneli · 1 saha · 1 tahmini · 1 puansız", a?.kaynak.muayeneliTop === 1 && a.kaynak.sahaTop === 1 && a.kaynak.tahminiKusur === 1 && a.kaynak.puansizKusur === 1, JSON.stringify(a?.kaynak));
    check("§1g B: eni bilinmeyen top puana girer, 100 m² paydasına girmez → 0,00; 1 top eni bilinmiyor", b?.toplamPuan === 2 && b.yuzM2Puan === 0 && b.kaynak.enBilinmeyenTop === 1 && b.birinciKalitePct === 100, JSON.stringify(b && { p: b.toplamPuan, s: b.yuzM2Puan, k: b.kaynak }));

    console.log("── §2 bağ ve kapsam ──");
    check("§2a ⭐ tezgâh bağı doff'tan: B'de 2 top / 130 m (KK1 makinesi damgası sayılmaz)", b?.top === 2 && b.metre === 130, JSON.stringify(b && { top: b.top, m: b.metre }));
    check("§2b iptal muayene okunmaz (A'da 99 puan yok)", (a?.toplamPuan ?? 0) < 99);

    console.log("── §3 özet · kırılım · atanmamış ──");
    const o = rep.data.ozet;
    check("§3a özet Σ/Σ: 4 top · 430 m · 20 puan · 18×10 000/50 000 = 3,60 · 1. kalite 230/430 = %53,5", o.top === 4 && o.metre === 430 && o.toplamPuan === 20 && o.yuzM2Puan === 3.6 && o.birinciKalitePct === 53.5, JSON.stringify(o));
    const kumas = rep.data.kirilimlar.kumas;
    check("§3b kumaş kırılımı: K1 300 m, K2 130 m (metre azalan)", kumas.length === 2 && kumas[0]!.key === k1.id && kumas[0]!.metre === 300 && kumas[1]!.metre === 130);
    check("§3c vardiya kırılımı tek vardiya (tam gün tanımı)", rep.data.kirilimlar.vardiya.length === 1 && rep.data.kirilimlar.vardiya[0]!.key === shiftCode, JSON.stringify(rep.data.kirilimlar.vardiya.map((v) => v.key)));
    check("§3d dokumacı kırılımı: kaydeden + 'Kaydeden yok'", rep.data.kirilimlar.dokumaci.length === 2 && rep.data.kirilimlar.dokumaci.some((d) => d.key === admin.id));
    check("§3e ⭐ doff'suz dokuma topu atanmamış kovasında (+1 top, +70 m), tezgâha uydurulmaz", rep.data.meta.atanmamis.top - before.data.meta.atanmamis.top === 1 && Math.abs(rep.data.meta.atanmamis.metre - before.data.meta.atanmamis.metre - 70) < 0.01 && o.top === 4);

    console.log("── §4 süzgeç ──");
    const fB = await makineKarnesiReport({ ...range, machineId: [mB.id] });
    check("§4a tezgâh süzgeci: yalnız B; seçenekler süzgeçten bağımsız (A da listede)", fB.data.satirlar.length === 1 && fB.data.satirlar[0]!.machine.id === mB.id && fB.data.meta.secenekler.machineId.some((s) => s.id === mA.id) && (fB.dusenSatir ?? 0) >= 1);
    const fK = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id], itemId: [k2.id] });
    check("§4b kumaş süzgeci: yalnız K2 → yalnız B", fK.data.satirlar.length === 1 && fK.data.satirlar[0]!.machine.id === mB.id && fK.dusenSatir === 1);
    const fV = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id], vardiya: ["YOKVRD"] });
    const fV2 = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id], vardiya: [shiftCode] });
    check("§4c vardiya süzgeci: bilinmeyen kod boş, tam gün kodu ikisini de tutar", fV.data.satirlar.length === 0 && fV2.data.satirlar.length === 2);
    const fD = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id], dokumaciId: [admin.id] });
    check("§4d dokumacı süzgeci: yalnız A", fD.data.satirlar.length === 1 && fD.data.satirlar[0]!.machine.id === mA.id);
    const fL = await makineKarnesiReport({ ...range, machineId: [mA.id, mB.id], lotNo: `${TAG}-YOK` });
    check("§4e bilinmeyen lot → boş rapor (hata değil)", fL.data.satirlar.length === 0 && fL.data.ozet.top === 0 && fL.data.ozet.yuzM2Puan === null);

    console.log("── §5 HTTP ──");
    const login = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: cred.username, password: cred.password, clientType: "electron" }) });
    const tok = ((await login.json()) as { data?: { token?: string } }).data?.token;
    check("§5z oturum açıldı (körlük zemini)", !!tok, `HTTP ${login.status}`);
    const get = async (qs: string) => {
      const r = await fetch(`${base}/api/reports/dokuma/makine-karnesi?${qs}`, { headers: { Authorization: `Bearer ${tok}` } });
      return { status: r.status, body: (await r.json()) as { data?: { satirlar?: unknown[] }; suzgec?: Record<string, unknown>; details?: { code?: string } } };
    };
    const h = await get(`from=${range.from}&to=${range.to}&machineId=${mA.id}`);
    check("§5a 200 zarf + kökte suzgec (machineId, dusenSatir)", h.status === 200 && h.body.data?.satirlar?.length === 1 && Array.isArray(h.body.suzgec?.machineId) && typeof h.body.suzgec?.dusenSatir === "number", `HTTP ${h.status}`);
    const s400 = await get(`from=${range.from}&to=${range.to}&bilinmeyen=1`);
    check("§5b tanınmayan parametre 400 (strict)", s400.status === 400, `HTTP ${s400.status}`);
    await setSetting(SETTING_KEYS.DOKUMA_ENABLED, "false");
    const s403 = await get(`from=${range.from}&to=${range.to}`);
    check("§5c dokuma kapalı → 403 MODULE_DISABLED", s403.status === 403 && s403.body.details?.code === "MODULE_DISABLED", `HTTP ${s403.status} ${s403.body.details?.code}`);
  } finally {
    server.close();
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...rollIds, ...doffIds] } } });
    await prisma.rollError.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.rollInspection.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.roll.deleteMany({ where: { id: { in: rollIds } } });
    await prisma.doffEvent.deleteMany({ where: { id: { in: doffIds } } });
    await prisma.defectType.deleteMany({ where: { id: { in: [dtFixed.id, dtEst.id, dtNone.id] } } });
    await prisma.item.deleteMany({ where: { id: { in: [k1.id, k2.id] } } });
    await prisma.machine.deleteMany({ where: { id: { in: [mA.id, mB.id] } } });
    await prisma.station.deleteMany({ where: { id: st.id } });
    await prisma.shiftDefinition.deleteMany({ where: { id: shift.id } });
    for (const key of FLAGS) {
      const f = foto.find((x) => x.key === key);
      if (f) await setSetting(key, f.value as Prisma.InputJsonValue);
      else await prisma.systemSetting.deleteMany({ where: { key } });
    }
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  process.exitCode = fail > 0 ? 1 : 0;
  await prisma.$disconnect();
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
  await prisma.$disconnect();
  await pool.end();
});
