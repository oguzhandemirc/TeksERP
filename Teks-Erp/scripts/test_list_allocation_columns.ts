// =============================================================================
// BEKÇİ — LİSTE "PLANLANAN PAY" SÜTUNLARI + TESLİM TOLERANSI (2026-11-29)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_list_allocation_columns
// ⚠️ DB'ye YAZAR (fikstür + `siparis.deliveryTolerancePct`) → `hedefDbEngeli()` ilk adım; ayar birebir geri yüklenir.
// =============================================================================
// Tek kaynak `services/helpers/order-allocation-summary.helper.ts`; liste ekleyici
// `order-allocation-columns.helper.ts`. Paylaştırma PLANDIR — sevk/karşılama okunmaz.
//  §1 Saf durum: allocationStateOf (tolerans 0 katı, %3 bant, payda yok → NONE/OPEN)
//  §2 Sipariş satırı: Σ pay / Σ aktif MT kalem; KG kalem paydaya girmez; iptal İE'nin payı SAYILMAZ;
//     MT kalemsiz sipariş payda null; sevk (shippedQty) sayıları DEĞİŞTİRMEZ
//  §3 İş emri satırı: liste `allocation` = detay `summarizeAllocation` (birebir), durum pay ↔ tavan
//  §4 Tolerans ayarı: varsayılan 0; %5 → 970/1000 SHORT→FULL; 21 → 400; null → 0'a döner
//  §5 Tolerans pay TAVANINI gevşetmez: %5'te bile tavan +%3 → 400 ALLOCATION_OVER_BASIS
//  §6 Kaynak kapısı: sipariş listesi ekleyiciyi çağırır, İE listesi `withAllocation` OPT-IN;
//     helper'lar tolerans okuyucusunu yalnız ekleyicide çağırır (assert yolunda YOK)
//  §7 Örtük tek sipariş payı (2026-12-07): min(tavan, kalem); saklanmaz; tavan kapısı saklananı
//     sayar; elle pay/çok bağ/KG/iptal İE'de yok; sipariş yüzü etkin payı sayar
//  §8 İE listesi açık metre: `orderedOpenMeters`/`orderedMeasuredMeters`/`orderedUnmeasuredLines`
//
// NEGATİF SONDALAR (2026-11-29, elle bozulup koşuldu, geri alındı):
//  S1 `COUNTED_ORDER_ALLOCATION_LINK`ten `workOrder` koşulu silindi → §2c/§2d kırmızı.
//  S2 `allocationStateOf`ta `band` 0'a sabitlendi → §1b ve §4b kırmızı.
//  S3 `assertAllocationWithinBasisTx` içinde `basis` toleransla büyütüldü → §5 kırmızı.
//  (2026-12-07) N1 örtük pay kalemle kırpılmadı → §7a/§7c · N2 özet örtüğü yok saydı → §7a/§7f ·
//  N3 `lineOpenQty` aşırı sevki kırpmadı → §8a · N4 iptal İE süzgeci silindi → §7j ·
//  N5 sipariş yüzü saklananı saydı → §7c kırmızı.
// =============================================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { AppError } from "../src/utils/app-error";
import { SETTING_KEYS } from "../src/services/system-setting/keys";
import { systemSettingService } from "../src/services/system-setting.service";
import { workOrderLinkService } from "../src/services/workorder-link.service";
import { setOrderLinkAllocations } from "../src/services/workorder-allocation.service";
import { assertAllocationWithinBasisTx, summarizeAllocation } from "../src/services/helpers/order-link-allocation.helper";
import { WorkOrderService } from "../src/services/workorder.service";
import { allocationStateOf } from "../src/services/helpers/order-allocation-summary.helper";
import {
  attachOrderAllocationColumns,
  attachWorkOrderAllocationColumns,
} from "../src/services/helpers/order-allocation-columns.helper";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { testActorId } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${extra ? ` — ${extra}` : ""}`); }
  else { fail++; console.log(`❌ ${label}${extra ? ` — ${extra}` : ""}`); }
}
function section(t: string): void { console.log(`\n── ${t} ──`); }

async function hata(fn: () => Promise<unknown>): Promise<{ code?: string; status?: number } | null> {
  try { await fn(); return null; } catch (e) {
    if (!(e instanceof AppError)) return { code: (e as Error).message };
    return { code: (e.details as { code?: string } | undefined)?.code, status: e.statusCode };
  }
}

const STAMP = `${process.pid % 10000}${Date.now().toString(36).slice(-4)}`;
const P = `TEST-LALC-${STAMP}`;
const fx = { woIds: [] as string[], stationIds: [] as string[], itemIds: [] as string[], orderIds: [] as string[], customerIds: [] as string[] };
let ITEM = "";
let ST = "";
let CUSTOMER = "";
let seq = 0;

async function mkWo(targetQuantity: number | null): Promise<string> {
  seq++;
  const wo = await prisma.workOrder.create({
    data: {
      workOrderNumber: `${P}-WO${seq}`, type: "STOCK_PRODUCTION", status: "PLANNED", targetItemId: ITEM, width: 180, targetQuantity,
      steps: { create: [{ stationId: ST, stepSequence: 1 }] },
    },
    select: { id: true },
  });
  fx.woIds.push(wo.id);
  return wo.id;
}

async function mkOrder(lines: { quantity: number; unit?: "MT" | "KG" }[]): Promise<{ id: string; lineIds: string[] }> {
  const o = await prisma.order.create({
    data: {
      orderNumber: `${P}-S${fx.orderIds.length + 1}`, customerId: CUSTOMER,
      lines: { create: lines.map((l) => ({ itemId: ITEM, quantity: l.quantity, unit: l.unit ?? "MT" })) },
    },
    select: { id: true, lines: { select: { id: true }, orderBy: { quantity: "desc" } } },
  });
  fx.orderIds.push(o.id);
  return { id: o.id, lineIds: o.lines.map((l) => l.id) };
}

async function orderRow(orderId: string) {
  return (await attachOrderAllocationColumns([{ id: orderId }]))[0]!;
}

function pureChecks(): void {
  section("§1 Saf durum");
  check("§1a tolerans 0: 970/1000 SHORT, 1000/1000 FULL, 1001/1000 OVER",
    allocationStateOf(970, 1000, 0) === "SHORT" && allocationStateOf(1000, 1000, 0) === "FULL" && allocationStateOf(1001, 1000, 0) === "OVER");
  check("§1b tolerans %3: 970 ve 1030 FULL, 969 SHORT, 1031 OVER",
    allocationStateOf(970, 1000, 3) === "FULL" && allocationStateOf(1030, 1000, 3) === "FULL"
      && allocationStateOf(969, 1000, 3) === "SHORT" && allocationStateOf(1031, 1000, 3) === "OVER");
  check("§1c pay 0 → NONE; payda yok + pay → OPEN; payda yok + pay yok → NONE",
    allocationStateOf(0, 1000, 3) === "NONE" && allocationStateOf(50, null, 3) === "OPEN" && allocationStateOf(0, null, 0) === "NONE");
}

function sourceChecks(): void {
  section("§6 Kaynak kapısı");
  const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8").replace(/\/\/.*$/gm, "");
  check("§6a sipariş listesi ekleyiciyi çağırır", /attachOrderAllocationColumns\(/.test(src("services/order.service.ts")));
  const list = src("services/workorder/list.ts");
  check("§6b İE listesi `withAllocation` OPT-IN ile ekler", /withAllocation\s*=\s*req\.query\.withAllocation === "true"/.test(list) && /attachWorkOrderAllocationColumns\(/.test(list));
  const link = src("services/helpers/order-link-allocation.helper.ts");
  const sum = src("services/helpers/order-allocation-summary.helper.ts");
  check("§6c tolerans okuyucusu pay tavanı/özet helper'larında YOK (yalnız liste ekleyicisinde)",
    !/readOrderDeliveryTolerancePct|deliveryTolerance/i.test(link) && !/readOrderDeliveryTolerancePct/.test(sum));
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) { console.log(`⛔ ${engel}`); process.exitCode = 2; return; }
  console.log("=== Liste planlanan pay sütunları + teslim toleransı ===");
  pureChecks();
  sourceChecks();

  const actor = await testActorId();
  await prisma.systemSetting.deleteMany({ where: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT } });
  ITEM = (await prisma.item.create({ data: { code: `${P}-ITM`, name: `TEST LALC kumaş ${STAMP}`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  fx.itemIds.push(ITEM);
  ST = (await prisma.station.create({ data: { code: `${P}-QC`.slice(0, 32), name: `TEST LALC ${STAMP}`, type: "INTERNAL", kind: "PROCESS_QC" }, select: { id: true } })).id;
  fx.stationIds.push(ST);
  CUSTOMER = (await prisma.customer.create({ data: { code: `${P}-CUS`, name: `TEST LALC müşteri ${STAMP}` }, select: { id: true } })).id;
  fx.customerIds.push(CUSTOMER);

  // Sipariş A: 700 MT + 300 MT + 50 KG; İE1 (hedef 1000) 670+300 pay; İE2 (hedef 500) 200 pay sonra iptal.
  const A = await mkOrder([{ quantity: 700 }, { quantity: 300 }, { quantity: 50, unit: "KG" }]);
  const [L700, L300] = A.lineIds;
  const wo1 = await mkWo(1000);
  await workOrderLinkService.linkOrderLines(wo1, [L700!, L300!], actor);
  await setOrderLinkAllocations(wo1, [{ orderLineId: L700!, allocatedQty: 670 }, { orderLineId: L300!, allocatedQty: 300 }], actor);
  const wo2 = await mkWo(500);
  await workOrderLinkService.linkOrderLines(wo2, [L700!], actor);
  await setOrderLinkAllocations(wo2, [{ orderLineId: L700!, allocatedQty: 30 }], actor);

  section("§2 Sipariş satırı");
  let r = await orderRow(A.id);
  check("§2a 670+300+30 / 1000 (KG kalem paydada yok) → FULL", r.allocatedMeters === 1000 && r.measuredMeters === 1000 && r.allocationState === "FULL", JSON.stringify(r));
  await prisma.workOrder.update({ where: { id: wo2 }, data: { status: "CANCELLED" } });
  r = await orderRow(A.id);
  check("§2c iptal İE'nin payı sayılmaz → 970 / 1000, tolerans 0'da SHORT", r.allocatedMeters === 970 && r.allocationState === "SHORT", JSON.stringify(r));
  await prisma.orderLine.update({ where: { id: L300! }, data: { shippedQty: new Prisma.Decimal(300) } });
  const r2 = await orderRow(A.id);
  check("§2d sevk (shippedQty) planlanan payı değiştirmez", r2.allocatedMeters === 970 && r2.measuredMeters === 1000, JSON.stringify(r2));
  const B = await mkOrder([{ quantity: 40, unit: "KG" }]);
  const rb = await orderRow(B.id);
  check("§2e MT kalemsiz sipariş: payda null, durum NONE", rb.measuredMeters === null && rb.allocatedMeters === 0 && rb.allocationState === "NONE", JSON.stringify(rb));

  section("§3 İş emri satırı");
  const rows = await attachWorkOrderAllocationColumns([{ id: wo1 }, { id: wo2 }]);
  const d1 = await summarizeAllocation(prisma, wo1);
  const d2 = await summarizeAllocation(prisma, wo2);
  check("§3a liste `allocation` = detay özeti (iki İE, birebir)",
    JSON.stringify(rows[0]!.allocation) === JSON.stringify(d1) && JSON.stringify(rows[1]!.allocation) === JSON.stringify(d2), JSON.stringify(rows.map((x) => x.allocation)));
  check("§3b İE1 970/1000 SHORT (tolerans 0); İE2 iptal ama kendi payını özetler 30/500", rows[0]!.allocationState === "SHORT" && rows[1]!.allocation?.allocated === 30);

  section("§4 Tolerans ayarı");
  const flags0 = await systemSettingService.getFeatureFlags();
  check("§4a kayıt yokken varsayılan 0", flags0.data?.orderDeliveryTolerancePct === 0, String(flags0.data?.orderDeliveryTolerancePct));
  await systemSettingService.setFeatureFlags({ orderDeliveryTolerancePct: 5 }, actor);
  r = await orderRow(A.id);
  const w = (await attachWorkOrderAllocationColumns([{ id: wo1 }]))[0]!;
  check("§4b %5 → sipariş 970/1000 FULL, İE1 970/1000 FULL", r.allocationState === "FULL" && w.allocationState === "FULL", `${r.allocationState} ${w.allocationState}`);
  const bad = await hata(() => systemSettingService.setFeatureFlags({ orderDeliveryTolerancePct: 21 }, actor));
  check("§4c 21 → 400", bad?.status === 400, JSON.stringify(bad));

  section("§5 Tavan gevşemez");
  const over = await hata(() => setOrderLinkAllocations(wo1, [{ orderLineId: L700!, allocatedQty: 730 }], actor));
  check("§5 %5 tolerans açıkken 730+300 > 1000 → 400 ALLOCATION_OVER_BASIS", over?.code === "ALLOCATION_OVER_BASIS" && over.status === 400, JSON.stringify(over));

  await systemSettingService.setFeatureFlags({ orderDeliveryTolerancePct: null }, actor);
  const flags1 = await systemSettingService.getFeatureFlags();
  check("§4d null → varsayılana (0) döner", flags1.data?.orderDeliveryTolerancePct === 0, String(flags1.data?.orderDeliveryTolerancePct));

  await implicitChecks(actor);
  await openBalanceChecks(actor);
}

async function woRow(id: string) {
  return (await attachWorkOrderAllocationColumns([{ id }]))[0]!;
}

async function implicitChecks(actor: string): Promise<void> {
  section("§7 Örtük tek sipariş payı (türetilir, saklanmaz)");
  // C: 800 MT; İE3 hedef 1000 → pay 800'de kırpılır (fazla 200 stok). D: 900 MT; İE4 hedef 500 → pay 500.
  const C = await mkOrder([{ quantity: 800 }]);
  const wo3 = await mkWo(1000);
  await workOrderLinkService.linkOrderLines(wo3, [C.lineIds[0]!], actor);
  const r3 = await woRow(wo3);
  check("§7a tek bağ + elle pay yok → 800 / 1000, implicit, durum FULL (fazlası stok)",
    r3.allocation?.allocated === 800 && r3.allocation.implicit === true && r3.allocationState === "FULL", JSON.stringify(r3));
  check("§7b detay özeti = liste özeti", JSON.stringify(await summarizeAllocation(prisma, wo3)) === JSON.stringify(r3.allocation));
  const rc = await orderRow(C.id);
  check("§7c sipariş satırı örtük payı sayar → 800 / 800", rc.allocatedMeters === 800 && rc.measuredMeters === 800, JSON.stringify(rc));
  const stored = await prisma.workOrderToOrderLine.findFirst({ where: { workOrderId: wo3, orderLineId: C.lineIds[0]! }, select: { allocatedQty: true } });
  check("§7d DB'ye yazılmaz: saklanan allocatedQty 0", stored != null && Number(stored.allocatedQty) === 0, String(stored?.allocatedQty));
  const gate = await prisma.$transaction((tx) => assertAllocationWithinBasisTx(tx, wo3));
  check("§7e tavan kapısı yalnız saklananı sayar → 0, implicit false", gate.allocated === 0 && gate.implicit === false, JSON.stringify(gate));

  const D = await mkOrder([{ quantity: 900 }]);
  const wo4 = await mkWo(500);
  await workOrderLinkService.linkOrderLines(wo4, [D.lineIds[0]!], actor);
  const r4 = await woRow(wo4);
  check("§7f tavan < sipariş → pay = tavan 500", r4.allocation?.allocated === 500 && r4.allocation.implicit === true, JSON.stringify(r4.allocation));

  await setOrderLinkAllocations(wo3, [{ orderLineId: C.lineIds[0]!, allocatedQty: 200 }], actor);
  const r3b = await woRow(wo3);
  check("§7g elle pay yazılınca örtük düşer → 200, implicit false, SHORT",
    r3b.allocation?.allocated === 200 && r3b.allocation.implicit === false && r3b.allocationState === "SHORT", JSON.stringify(r3b));

  const E = await mkOrder([{ quantity: 600 }, { quantity: 400 }]);
  const wo5 = await mkWo(800);
  await workOrderLinkService.linkOrderLines(wo5, E.lineIds, actor);
  const r5 = await woRow(wo5);
  check("§7h iki bağ, elle pay yok → örtük YOK (0)", r5.allocation?.allocated === 0 && r5.allocation.implicit === false, JSON.stringify(r5.allocation));

  const K = await mkOrder([{ quantity: 70, unit: "KG" }]);
  const wo6 = await mkWo(300);
  await workOrderLinkService.linkOrderLines(wo6, [K.lineIds[0]!], actor);
  const r6 = await woRow(wo6);
  check("§7i KG kalem → örtük YOK", r6.allocation?.allocated === 0 && r6.allocation.implicit === false, JSON.stringify(r6.allocation));

  await prisma.workOrder.update({ where: { id: wo4 }, data: { status: "CANCELLED" } });
  const r4b = await woRow(wo4);
  const rd = await orderRow(D.id);
  check("§7j iptal İE'ye örtük pay türetilmez (İE ve sipariş yüzü)", r4b.allocation?.implicit === false && rd.allocatedMeters === 0, `${JSON.stringify(r4b.allocation)} ${JSON.stringify(rd)}`);
}

async function openBalanceChecks(actor: string): Promise<void> {
  section("§8 İE listesi açık sipariş metresi");
  // 1000 MT (350 sevk) + 200 MT (300 sevk, aşırı) + 50 KG + 100 MT (sonra iptal).
  const G = await mkOrder([{ quantity: 1000 }, { quantity: 200 }, { quantity: 100 }, { quantity: 50, unit: "KG" }]);
  const [g1000, g200, g100, gKg] = G.lineIds;
  const wo7 = await mkWo(1500);
  await workOrderLinkService.linkOrderLines(wo7, [g1000!, g200!, g100!, gKg!], actor);
  await prisma.orderLine.update({ where: { id: g1000! }, data: { shippedQty: new Prisma.Decimal(350) } });
  await prisma.orderLine.update({ where: { id: g200! }, data: { shippedQty: new Prisma.Decimal(300) } });
  await prisma.orderLine.update({ where: { id: g100! }, data: { cancelledAt: new Date() } });
  const [row] = await new WorkOrderService().withProductionMeters([{ id: wo7, steps: [] }]);
  check("§8a açık = 650 (aşırı sevk 0, iptal kalem yok), istenen MT = 1200, metre dışı kalem 1",
    row!.orderedOpenMeters === 650 && row!.orderedMeasuredMeters === 1200 && row!.orderedUnmeasuredLines === 1, JSON.stringify(row));
  check("§8b eski `orderedMeters` anlamını korur (birim ayrımsız Σ = 1350)", row!.orderedMeters === 1350, String(row!.orderedMeters));
  const src = readFileSync(join(__dirname, "..", "src", "services", "workorder", "list.ts"), "utf8");
  check("§8c liste açığı tek tanımdan (`lineOpenQty`) okur", /lineOpenQty\(/.test(src));
}

async function cleanup(): Promise<void> {
  const del = async (ad: string, f: () => Promise<unknown>) => {
    try { await f(); } catch (e) { fail++; console.log(`❌ temizlik ${ad}: ${(e as Error).message.split("\n")[0]}`); }
  };
  await prisma.workOrderEvent.deleteMany({ where: { workOrderId: { in: fx.woIds } } }).catch(() => undefined);
  await del("travelerCard", () => prisma.travelerCard.deleteMany({ where: { workOrderId: { in: fx.woIds } } }));
  await del("bağ", () => prisma.workOrderToOrderLine.deleteMany({ where: { workOrderId: { in: fx.woIds } } }));
  await del("step", () => prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: fx.woIds } } }));
  await del("workOrder", () => prisma.workOrder.deleteMany({ where: { id: { in: fx.woIds } } }));
  await del("orderLine", () => prisma.orderLine.deleteMany({ where: { orderId: { in: fx.orderIds } } }));
  await del("order", () => prisma.order.deleteMany({ where: { id: { in: fx.orderIds } } }));
  await del("customer", () => prisma.customer.deleteMany({ where: { id: { in: fx.customerIds } } }));
  await del("station", () => prisma.station.deleteMany({ where: { id: { in: fx.stationIds } } }));
  await del("item", () => prisma.item.deleteMany({ where: { id: { in: fx.itemIds } } }));
  const left = await prisma.workOrder.count({ where: { workOrderNumber: { startsWith: P } } });
  check("temizlik: TEST-LALC iş emri kalıntısı yok", left === 0, String(left));
}

let tolFoto: { value: Prisma.JsonValue } | null | undefined;
(async () => {
  if (!hedefDbEngeli()) tolFoto = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT }, select: { value: true } });
  await main();
})()
  .catch((e) => { fail++; console.error(e); })
  .finally(async () => {
    if (tolFoto !== undefined) {
      await cleanup().catch((e) => { fail++; console.error(e); });
      // Anahtar SETTING_KEYS ile yazılır: test_bekci_ayar_geri_alma geri alımı anahtar düzeyinde eşler.
      if (tolFoto) await prisma.systemSetting.upsert({ where: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT }, create: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT, value: tolFoto.value as Prisma.InputJsonValue }, update: { value: tolFoto.value as Prisma.InputJsonValue } });
      else await prisma.systemSetting.deleteMany({ where: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT } });
    }
    if (pass + fail === 0 && process.exitCode !== 2) { fail++; console.log("❌ hiçbir kontrol koşmadı"); }
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    if (process.exitCode !== 2) process.exitCode = fail > 0 ? 1 : 0;
    await prisma.$disconnect();
    await pool.end().catch(() => {});
  });
