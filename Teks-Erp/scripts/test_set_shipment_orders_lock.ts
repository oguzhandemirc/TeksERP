// =============================================================================
// BEKÇİ — SEVKİYATI SİPARİŞE BAĞLA KİLİDİ (`setShipmentOrders`, inceleme 2026-12-03)
// =============================================================================
// `setShipmentOrders` tx'i eskiden kilitsizdi: "eski küme" okuması ve tahsis damgası
// hiçbir kilidin altında değildi. İki eşzamanlı bağlama aynı ESKİ kümeyi okuyordu;
// ikincisi birincinin yeni tahsislerini görmeden yeniden hesaplıyor ve birincinin
// siparişinin `shippedQty`si (denormalize defter) ETKİN tahsisi kalmadığı hâlde
// sevk edilmiş metreyi taşımaya devam ediyordu → aynı çuval iki siparişte sayılıyordu.
//
// ÖLÇTÜĞÜ (servis + prisma GERÇEK; yarış DETERMİNİSTİK — elle açık tutulan tx ile):
//  §1 ⭐ eşzamanlı iki bağlama (Promise.all): ilki kilit altında tutulur, ikincisi
//     BEKLER (ikisi de yerleşmez); bırakınca ikincisi TAZE kümeyi görür → son küme
//     {B}, A'nın shippedQty'si 0, B 300; Σ shippedQty = sevk edilen metre (çift sayım yok);
//     her sipariş için shippedQty = Σ etkin tahsis.
//  §2 ⭐ bağlama uçuşta (8023'te bekliyor) iken sevkiyat iptal edilir → kilit altında
//     taze durum okunur → 409 `SHIPMENT_CANCELLED`, sevkiyata sipariş bağı yazılmaz.
//  §3 önceden iptal edilmiş sevkiyat → 409 (ön kontrol).
//  §4 `expectedOrderIds`: bayat küme → 409 `SHIPMENT_ORDERS_CHANGED` (hiçbir şey
//     değişmez); doğru küme → geçer; alan yok (eski istemci) → bugünkü davranış.
//
// Kaynak: Adnan reposunun 2026-12-03 düzeltmesi; bize `lockShipmentForOrderLinkTx` (shipment-locks.helper) ile taşındı.
// Bizde iptal de 8023 alır → §2'de iptal kilit kuyruğuna bağlamadan ÖNCE girer.
// NEGATİF SONDA (2026-12-07, 17 kontrol, iki sonda, ikisi de geri alındı):
//   A · 8023 + satır claim'i kaldırıldı (claim düz `count` okuması) → 6 ✗: §1d/§1e/§1f
//       (A=300 B=300, Σ 600 — çift sayım üretildi) + §2a/§2b/§2c (iptal edilmiş sevkiyata bağ yazıldı).
//   B · yalnız 8023 kaldırıldı → 3 ✗ (§2a/§2b/§2c). §1 yeşil kalır: sevkiyat satırı claim'i
//       iki bağlamayı da serileştirir; 8023'ün ayrıca taşıdığı yük iptal/storno/iade ile serileşmedir.
// =============================================================================
import { RollStatus, ShipmentStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { ShippingService } from "../src/services/shipping.service";
import { ACTIVE_SACK_ALLOCATION } from "../src/services/helpers/sack-allocation.helper";
import { SHIPMENT_LOCK_NS } from "../src/services/helpers/shipment-locks.helper";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { fixtureWarehouseId } from "./fixture-warehouse";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const ts = Date.now();
const TAG = `TST-SSO-${ts}`;
const ORDER_PREFIX = "TEST-SSO-";
const svc = new ShippingService();
const sackIds: string[] = [];
const rollIds: string[] = [];
const shipmentIds: string[] = [];
let customerId = "";
let itemId = "";
let onayEskiDeger: string | null = null;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}
type Sonuc = { ok: true } | { ok: false; status?: number; code?: string; message: string };
function settle(p: Promise<unknown>, onDone: () => void): Promise<Sonuc> {
  return p.then(
    () => { onDone(); return { ok: true } as const; },
    (e: { statusCode?: number; details?: { code?: string }; message?: string }) => {
      onDone();
      return { ok: false, status: e.statusCode, code: e.details?.code, message: e.message ?? String(e) } as const;
    },
  );
}

async function makeSack(tag: string, qty: number): Promise<string> {
  const sack = await prisma.sack.create({ data: { sackNo: `${TAG}-${tag}`, customerId }, select: { id: true } });
  sackIds.push(sack.id);
  const roll = await prisma.roll.create({
    data: { warehouseId: await fixtureWarehouseId(), barcode: `${TAG}-${tag}`, itemId, initialQty: qty, currentQty: qty, status: RollStatus.WAREHOUSE, sackId: sack.id },
    select: { id: true },
  });
  rollIds.push(roll.id);
  return sack.id;
}
async function kur(sackId: string, orderIds: string[]): Promise<string> {
  const r = await svc.createShipment({ sackIds: [sackId], customerId, orderIds }, undefined);
  const id = (r.data as { id: string }).id;
  shipmentIds.push(id);
  return id;
}
async function mkOrder(tag: string): Promise<{ id: string; lineId: string }> {
  const o = await prisma.order.create({
    data: { orderNumber: `${ORDER_PREFIX}${tag}-${ts}`, customerId, lines: { create: [{ itemId, quantity: 500 }] } },
    select: { id: true, lines: { select: { id: true } } },
  });
  return { id: o.id, lineId: o.lines[0]!.id };
}
async function shippedOf(lineId: string): Promise<number> {
  const l = await prisma.orderLine.findUnique({ where: { id: lineId }, select: { shippedQty: true } });
  return Number(l?.shippedQty ?? 0);
}
async function aktifOf(lineId: string): Promise<number> {
  const a = await prisma.sackAllocation.aggregate({ where: { orderLineId: lineId, ...ACTIVE_SACK_ALLOCATION }, _sum: { qty: true } });
  return Number(a._sum.qty ?? 0);
}
async function kumesi(shipmentId: string): Promise<string[]> {
  return (await prisma.shipmentOrder.findMany({ where: { shipmentId }, select: { orderId: true } })).map((o) => o.orderId).sort();
}

async function main(): Promise<void> {
  console.log("\n=== setShipmentOrders — sevkiyat kapsam kilidi (8023) + taze durum ===\n");
  customerId = (await prisma.customer.create({ data: { code: `${TAG}-CUS`, name: `Bağlama kilidi ${ts}` }, select: { id: true } })).id;
  itemId = (await prisma.item.create({ data: { code: `${TAG}-ITM`, name: `Bağlama kumaş ${ts}`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  const eski = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEYS.SHIPMENT_CONFIRMATION_ENABLED }, select: { value: true } });
  onayEskiDeger = eski ? JSON.stringify(eski.value) : null;
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEYS.SHIPMENT_CONFIRMATION_ENABLED },
    create: { key: SETTING_KEYS.SHIPMENT_CONFIRMATION_ENABLED, value: true },
    update: { value: true },
  });

  const A = await mkOrder("A");
  const B = await mkOrder("B");
  const C = await mkOrder("C");

  // ── §1 eşzamanlı iki bağlama ──────────────────────────────────────────────
  const sack1 = await makeSack("S1", 300);
  const sh1 = await kur(sack1, [C.id]);
  await svc.dispatchShipment(sh1, {}, undefined);
  check("§1 fikstür: sevk edildi, C 300 m", (await shippedOf(C.lineId)) === 300, `${await shippedOf(C.lineId)}`);

  // Tutucu tx, sevkiyatın ETKİN tahsis satırını tutar → ilk bağlama damgada bekler.
  const kilitAlindi = deferred();
  const birak = deferred();
  const tutucu = prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sack_allocations" WHERE "sackId" = ${sack1}::uuid AND "clearedAt" IS NULL FOR NO KEY UPDATE`;
    kilitAlindi.resolve();
    await birak.promise;
  }, { timeout: 20_000 });
  tutucu.catch(() => {}); // [TD-19] beklenmeden düşerse süreç Sonuç satırı basılmadan ölmesin
  await kilitAlindi.promise;

  let bitti1 = false;
  let bitti2 = false;
  const [p1, p2] = [
    settle(svc.setShipmentOrders(sh1, [A.id], undefined), () => { bitti1 = true; }),
    settle((async () => { await wait(150); return svc.setShipmentOrders(sh1, [B.id], undefined); })(), () => { bitti2 = true; }),
  ];
  await wait(900);
  check("§1a ⭐ tutucu açıkken iki bağlama da BEKLİYOR (ikisi de yerleşmedi)", !bitti1 && !bitti2, `${bitti1}/${bitti2}`);
  birak.resolve();
  await tutucu;
  const [r1, r2] = await Promise.all([p1, p2]);
  check("§1b iki bağlama da başarılı", r1.ok && r2.ok, JSON.stringify([r1, r2]));
  const son = await kumesi(sh1);
  check("§1c ⭐ son küme = ikinci isteğin kümesi {B}", son.join() === B.id, son.join());
  const [sA, sB, sC] = [await shippedOf(A.lineId), await shippedOf(B.lineId), await shippedOf(C.lineId)];
  check("§1d ⭐ ikincisi TAZE kümeyi gördü: A 0 · B 300 · C 0", sA === 0 && sB === 300 && sC === 0, `A=${sA} B=${sB} C=${sC}`);
  check("§1e ⭐ çift sayım yok: Σ shippedQty = 300 (sevk edilen)", sA + sB + sC === 300, `${sA + sB + sC}`);
  const [aA, aB, aC] = [await aktifOf(A.lineId), await aktifOf(B.lineId), await aktifOf(C.lineId)];
  check("§1f shippedQty = Σ etkin tahsis (her sipariş)", aA === sA && aB === sB && aC === sC, `etkin A=${aA} B=${aB} C=${aC}`);

  // ── §2 uçuştaki bağlama ‖ iptal ───────────────────────────────────────────
  const sack2 = await makeSack("S2", 120);
  const sh2 = await kur(sack2, []);
  const kilit2 = deferred();
  const birak2 = deferred();
  const tutucu2 = prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHIPMENT_LOCK_NS}::int, hashtext(${sh2}))`;
    kilit2.resolve();
    await birak2.promise;
  }, { timeout: 20_000 });
  tutucu2.catch(() => {}); // [TD-19]
  await kilit2.promise;
  // Bizde iptal de 8023'ü İLK ifade olarak alır: iptal kuyruğa ÖNCE girer, bağlama
  // ARKASINA; PG kilit kuyruğu sırayla verir → iptal commit eder, bağlama sonra uyanır.
  let bitti3 = false;
  let iptalBitti = false;
  const pIptal = settle(svc.cancelShipment(sh2, undefined), () => { iptalBitti = true; });
  await wait(300);
  const p3 = settle(svc.setShipmentOrders(sh2, [A.id], undefined), () => { bitti3 = true; });
  await wait(600);
  check("§2a bağlama ve iptal sevkiyat kilidinde BEKLİYOR", !bitti3 && !iptalBitti, `${bitti3}/${iptalBitti}`);
  birak2.resolve();
  await tutucu2;
  const rIptal = await pIptal;
  check("§2a2 iptal başarılı", rIptal.ok, JSON.stringify(rIptal));
  const r3 = await p3;
  check("§2b ⭐ kilit altında taze durum → 409 SHIPMENT_CANCELLED", !r3.ok && r3.status === 409 && r3.code === "SHIPMENT_CANCELLED", JSON.stringify(r3));
  const st2 = await prisma.shipment.findUnique({ where: { id: sh2 }, select: { status: true } });
  check("§2c iptal edilmiş sevkiyata sipariş bağı/tahsis YAZILMADI", st2?.status === ShipmentStatus.CANCELLED && (await kumesi(sh2)).length === 0 &&
    (await prisma.sackAllocation.count({ where: { sackId: sack2, ...ACTIVE_SACK_ALLOCATION } })) === 0);

  // ── §3 önceden iptal edilmiş ──────────────────────────────────────────────
  const r4 = await settle(svc.setShipmentOrders(sh2, [B.id], undefined), () => undefined);
  check("§3 ⭐ iptal edilmiş sevkiyat → 409", !r4.ok && r4.status === 409, JSON.stringify(r4));

  // ── §4 expectedOrderIds ───────────────────────────────────────────────────
  const onceB = await shippedOf(B.lineId);
  const r5 = await settle(svc.setShipmentOrders(sh1, [A.id], undefined, { expectedOrderIds: [C.id] }), () => undefined);
  check("§4a ⭐ bayat küme → 409 SHIPMENT_ORDERS_CHANGED", !r5.ok && r5.status === 409 && r5.code === "SHIPMENT_ORDERS_CHANGED", JSON.stringify(r5));
  check("§4b bayat istek hiçbir şey değiştirmedi (küme {B}, B 300)", (await kumesi(sh1)).join() === B.id && (await shippedOf(B.lineId)) === onceB);
  const r6 = await settle(svc.setShipmentOrders(sh1, [A.id], undefined, { expectedOrderIds: [B.id] }), () => undefined);
  check("§4c doğru küme → geçer (A 300, B 0)", r6.ok && (await shippedOf(A.lineId)) === 300 && (await shippedOf(B.lineId)) === 0, JSON.stringify(r6));
  const r7 = await settle(svc.setShipmentOrders(sh1, [B.id], undefined), () => undefined);
  check("§4d alan yok (eski istemci) → bugünkü davranış", r7.ok && (await kumesi(sh1)).join() === B.id && (await shippedOf(B.lineId)) === 300, JSON.stringify(r7));
  const r8 = await settle(svc.setShipmentOrders(sh1, [], undefined, { expectedOrderIds: [] }), () => undefined);
  check("§4e boş beklenen küme ≠ {B} → 409", !r8.ok && r8.code === "SHIPMENT_ORDERS_CHANGED", JSON.stringify(r8));
}

async function cleanup(): Promise<void> {
  if (onayEskiDeger !== null) {
    await prisma.systemSetting.update({ where: { key: SETTING_KEYS.SHIPMENT_CONFIRMATION_ENABLED }, data: { value: JSON.parse(onayEskiDeger) as boolean } }).catch(() => {});
  } else {
    await prisma.systemSetting.deleteMany({ where: { key: SETTING_KEYS.SHIPMENT_CONFIRMATION_ENABLED } }).catch(() => {});
  }
  const sids = [...new Set(shipmentIds)];
  await prisma.sackAllocation.deleteMany({ where: { sackId: { in: sackIds } } }).catch(() => {}); // fikstür temizliği — üretim yolu değil
  await prisma.printedDocument.deleteMany({ where: { sourceId: { in: sids } } }).catch(() => {});
  await prisma.shipmentEvent.deleteMany({ where: { shipmentId: { in: sids } } }).catch(() => {});
  await prisma.shipmentOrder.deleteMany({ where: { shipmentId: { in: sids } } }).catch(() => {});
  await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
  await prisma.rollMovement.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
  await prisma.rollVariance.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
  await prisma.roll.deleteMany({ where: { id: { in: rollIds } } }).catch(() => {});
  await prisma.sack.deleteMany({ where: { id: { in: sackIds } } }).catch(() => {});
  await prisma.shipment.deleteMany({ where: { id: { in: sids } } }).catch(() => {});
  await prisma.orderLine.deleteMany({ where: { order: { orderNumber: { startsWith: ORDER_PREFIX } } } }).catch(() => {});
  await prisma.order.deleteMany({ where: { orderNumber: { startsWith: ORDER_PREFIX } } }).catch(() => {});
  if (itemId) await prisma.item.deleteMany({ where: { id: itemId } }).catch(() => {});
  if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } }).catch(() => {});
}

const engel = hedefDbEngeli();
if (engel) {
  console.error(`⛔ DURDURULDU — ${engel}`);
  process.exitCode = 1;
  void prisma.$disconnect().then(() => pool.end());
} else {
  main()
    .catch((err) => {
      console.error("Beklenmeyen hata:", err);
      fail++;
    })
    .finally(async () => {
      await cleanup().catch((e) => console.error("temizlik hatası:", e));
      console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
      await prisma.$disconnect();
      await pool.end().catch(() => {});
      process.exitCode ||= fail > 0 ? 1 : 0;
    });
}
