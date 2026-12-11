// =============================================================================
// test_operasyon_merkezi — GET /api/operasyon-merkezi sözleşmesi (servis düzeyi, 2026-12-11)
// =============================================================================
//   §1 ⭐ limit=1 sayfaları tam listeyle birebir; özet = süzülmüş dizi (toplam + risk kovaları)
//   §2 ⭐ iade sonrası sevkM değişmez (BRÜT `shippedQty`); MT dışı kalemde sevkM/kalanM/hazirM null
//   §3 risk ↔ üretim rengi: RED⇔GECIKTI · WHITE⇔BEKLIYOR · GREEN→ZAMANINDA · YELLOW→ZAMANINDA|RISKLI
//   §4 ⭐ sorgu sayısı 10 ve 60 satırda AYNI (satır başına sorgu yok)
//   §5 ⭐ izinsiz → devere/dokuma/terbiye anahtarı YOK; devere modülü kapalı → yalnız `devere` anahtarı yok; detay da aynı
//      + yanıt `columns` (izin ∧ modül) boş sonuçta da sütun varlığını söyler
//   §6 iptal kalem listede yok; yalnız iptal/devredilmiş iş emrine bağlı kalemde terbiye null
//   §7 tanınmayan parametre 400 (Zod strict) · tanınmayan risk değeri 400 · bozuk imleç 400 · izinsiz istasyon süzgeci 403
//   §8 ⭐ ana iş emri (AE) zinciri: dokuma + terbiye AYNI satırda, planNumber AE; detayda ana iş emri + belgeler
//   §9 istasyon süzgeci yalnız o istasyonda canlı topu olan kalemi getirir
// NEGATİF SONDALAR (ölçüldü 2026-12-11, geri alındı): özet süzülmemiş satırlardan kurulunca §1c ❌ ·
//   sevkM iadeyi düşünce (−10) §2a ❌ · MT dışı süzgeci kalkınca §2b ❌ · `loadSections`te iş emri başına
//   `workOrder.findUnique` → §4b ❌ · `columns` hep true yapılınca §5d + §5e ❌.
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım; bayraklar fotoğrafına döner. Fikstür `TEST-OM-<ts>`.
// Çalıştır: npx tsx scripts/test_operasyon_merkezi.ts
// =============================================================================
import { Prisma, RollStatus, StationType } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { ensureTestAdmin } from "./fixture-test-user";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { listOperationsCenter, type OpsPermissions, type OpsQuery, type OpsRow } from "../src/services/operations-center.service";
import { getOperationsCenterLine } from "../src/services/operations-center-detail.service";
import { createProductionPlan } from "../src/services/production-plan.service";
import { opsQuerySchema } from "../src/routes/operations-center.routes";

let pass = 0, fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) pass++; else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${extra ? " — " + extra : ""}`);
}
async function codeOf(p: Promise<unknown>): Promise<string> {
  try { await p; return "OK"; } catch (e) { return String((e as { details?: { code?: string } }).details?.code ?? (e as Error).message); }
}

// Sorgu sayacı (yalnız ölçüm penceresinde).
let total = 0, capture = false;
pool.on("connect", (client: unknown) => {
  const c = client as { query: (...a: unknown[]) => unknown };
  const orig = c.query.bind(c);
  c.query = (...args: unknown[]) => { if (capture) total++; return orig(...args); };
});
async function measure(fn: () => Promise<unknown>): Promise<number> {
  total = 0; capture = true;
  try { await fn(); } finally { capture = false; }
  return total;
}

const T = `TEST-OM-${Date.now().toString(36).toUpperCase()}`;
const DAY = 86_400_000;
const FULL: OpsPermissions = { warpBeam: true, weaving: true, workOrder: true };
const NONE: OpsPermissions = { warpBeam: false, weaving: false, workOrder: false };
const KEYS = [SETTING_KEYS.DEVERE_ENABLED, SETTING_KEYS.DOKUMA_ENABLED, SETTING_KEYS.PRODUCTION_ENABLED, SETTING_KEYS.WORK_ORDER_CHAIN_ENABLED];
const saved = new Map<string, unknown>();
const made = { customers: [] as string[], items: [] as string[], orders: [] as string[], wos: [] as string[], weavings: [] as string[], plans: [] as string[], rolls: [] as string[], returns: [] as string[], station: "", route: "" };

async function setSetting(key: string, value: unknown): Promise<void> {
  await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
}

async function listAll(q: OpsQuery, perms: OpsPermissions = FULL): Promise<OpsRow[]> {
  const out: OpsRow[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 500; i++) {
    const d = (await listOperationsCenter({ ...q, cursor, limit: 1 }, perms)).data;
    out.push(...d.items);
    if (!d.nextCursor) break;
    cursor = d.nextCursor;
  }
  return out;
}

let seq = 0;
async function mkCustomer(): Promise<string> {
  const id = (await prisma.customer.create({ data: { code: `${T}-C${++seq}`, name: `${T} Müşteri ${seq}`, isCustomerRole: true }, select: { id: true } })).id;
  made.customers.push(id);
  return id;
}
async function mkOrder(customerId: string, deadline: Date, lines: Array<{ itemId: string; quantity: number; unit?: "MT" | "KG" }>): Promise<string[]> {
  const o = await prisma.order.create({
    data: { orderNumber: `${T}-O${++seq}`, customerId, deadline, status: "APPROVED", lines: { create: lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unit: l.unit ?? "MT" })) } },
    select: { id: true, lines: { select: { id: true }, orderBy: { createdAt: "asc" } } },
  });
  made.orders.push(o.id);
  return o.lines.map((l) => l.id);
}
async function mkWo(itemId: string, status: "IN_PROGRESS" | "CANCELLED" | "SUPERSEDED" = "IN_PROGRESS"): Promise<{ id: string; stepId: string }> {
  const wo = await prisma.workOrder.create({
    data: { workOrderNumber: `${T}-W${++seq}`, type: "ORDER_PRODUCTION", targetItemId: itemId, targetQuantity: 100, status, steps: { create: [{ stationId: made.station, stepSequence: 1, status: "ACTIVE" }] } },
    select: { id: true, steps: { select: { id: true } } },
  });
  made.wos.push(wo.id);
  return { id: wo.id, stepId: wo.steps[0]!.id };
}
async function mkWeaving(itemId: string): Promise<string> {
  const id = (await prisma.weavingOrder.create({ data: { weavingOrderNumber: `${T}-DK${++seq}`, itemId, executionKind: "IN_HOUSE", plannedM: 500 }, select: { id: true } })).id;
  made.weavings.push(id);
  return id;
}
const linkWo = (workOrderId: string, orderLineId: string) => prisma.workOrderToOrderLine.create({ data: { workOrderId, orderLineId, allocatedQty: 100 } });
const linkWv = (weavingOrderId: string, orderLineId: string) => prisma.weavingOrderToOrderLine.create({ data: { weavingOrderId, orderLineId } });

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) throw new Error(engel);
  for (const k of KEYS) saved.set(k, (await prisma.systemSetting.findUnique({ where: { key: k }, select: { value: true } }))?.value);
  for (const k of KEYS) await setSetting(k, true);
  const admin = await ensureTestAdmin();

  const fabric = (await prisma.item.create({ data: { code: `${T}-K`, name: `${T} kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  const yarnLike = (await prisma.item.create({ data: { code: `${T}-KG`, name: `${T} kg kumaş`, itemType: "FABRIC", unit: "KG" }, select: { id: true } })).id;
  made.items.push(fabric, yarnLike);
  made.station = (await prisma.station.create({ data: { code: `${T}-S`.slice(0, 32), name: `${T} Boya`, type: StationType.INTERNAL }, select: { id: true } })).id;
  made.route = (await prisma.route.create({ data: { name: `${T} rota`, steps: { create: [{ stationId: made.station, sequence: 1 }] } }, select: { id: true } })).id;

  // ── Ana fikstür (müşteri A) ─────────────────────────────────────────────
  const custA = await mkCustomer();
  const now = new Date();
  const [l1, l2, l3, l4, l5] = await mkOrder(custA, new Date(now.getTime() + 10 * DAY), [
    { itemId: fabric, quantity: 100 }, { itemId: yarnLike, quantity: 50, unit: "KG" }, { itemId: fabric, quantity: 70 }, { itemId: fabric, quantity: 80 }, { itemId: fabric, quantity: 100 },
  ]);
  const [l6] = await mkOrder(custA, new Date(now.getTime() - 3 * DAY), [{ itemId: fabric, quantity: 30 }]);
  const wo1 = await mkWo(fabric);
  await linkWo(wo1.id, l1!);
  const roll = await prisma.roll.create({ data: { barcode: `${T}-R1`, itemId: fabric, initialQty: 60, currentQty: 60, status: RollStatus.IN_PRODUCTION, entrySource: "SEMI_FINISHED", currentStepId: wo1.stepId }, select: { id: true } });
  made.rolls.push(roll.id);
  await linkWo(wo1.id, l2!);
  await prisma.orderLine.update({ where: { id: l3! }, data: { cancelledAt: now } });
  await linkWo((await mkWo(fabric, "CANCELLED")).id, l4!);
  await linkWo((await mkWo(fabric, "SUPERSEDED")).id, l4!);
  await prisma.orderLine.update({ where: { id: l5! }, data: { shippedQty: 40 } });
  await linkWo((await mkWo(fabric)).id, l6!);

  // ── §1 sayfa ↔ özet ─────────────────────────────────────────────────────
  console.log("\n§1 sayfalar ↔ özet");
  const fullA = (await listOperationsCenter({ customerId: custA, limit: 100 }, FULL)).data;
  const pagedA = await listAll({ customerId: custA });
  check("§1a limit=1 sayfaları tam listeyle aynı sırada, tekrar yok", pagedA.map((r) => r.lineId).join() === fullA.items.map((r) => r.lineId).join() && new Set(pagedA.map((r) => r.lineId)).size === pagedA.length, `${pagedA.length}/${fullA.items.length}`);
  const s = fullA.summary;
  check("§1b ⭐ özet = süzülmüş dizi (toplam + kovalar)", s.toplam === fullA.items.length && s.zamaninda + s.riskli + s.gecikti + s.bekliyor === s.toplam && s.gecikti === fullA.items.filter((r) => r.risk === "GECIKTI").length, JSON.stringify(s));
  const late = (await listOperationsCenter({ customerId: custA, risk: "GECIKTI" }, FULL)).data;
  check("§1c risk süzgeci sunucuda ve özete uyar", late.items.length === 1 && late.items[0]!.lineId === l6 && late.summary.toplam === 1, `${late.items.length}`);
  check("§1d sıralama termin ASC (gecikmiş önce)", fullA.items[0]?.lineId === l6);
  check("§1e körlük zemini: 5 aktif kalem", fullA.items.length === 5, `${fullA.items.length}`);

  // ── §2 BRÜT sevk + MT dışı ──────────────────────────────────────────────
  console.log("\n§2 sevk BRÜT, MT dışı null");
  const shippedRoll = await prisma.roll.create({ data: { barcode: `${T}-R2`, itemId: fabric, initialQty: 10, currentQty: 10, status: RollStatus.STOCK, entrySource: "SEMI_FINISHED" }, select: { id: true } });
  made.rolls.push(shippedRoll.id);
  const orderOfL5 = (await prisma.orderLine.findUniqueOrThrow({ where: { id: l5! }, select: { orderId: true } })).orderId;
  made.returns.push((await prisma.rollReturn.create({ data: { rollId: shippedRoll.id, customerId: custA, orderId: orderOfL5, itemId: fabric, qty: 10, receivedById: admin.id }, select: { id: true } })).id);
  const after = (await listOperationsCenter({ customerId: custA, limit: 100 }, FULL)).data.items;
  const r5 = after.find((r) => r.lineId === l5);
  check("§2a ⭐ iade sonrası sevkM BRÜT kalır (40), kalanM 60, aşama KISMI_SEVK", r5?.sevkM === 40 && r5.kalanM === 60 && r5.asama === "KISMI_SEVK", JSON.stringify(r5 && { s: r5.sevkM, k: r5.kalanM, a: r5.asama }));
  const r2 = after.find((r) => r.lineId === l2);
  check("§2b ⭐ KG kalemde sevkM/kalanM/hazirM null", r2?.sevkM === null && r2.kalanM === null && r2.hazirM === null && r2.unit === "KG", JSON.stringify(r2 && { s: r2.sevkM, k: r2.kalanM, h: r2.hazirM }));
  check("§2c özet kalanM yalnız ölçülen kalemlerin toplamı", fullA.summary.kalanM === fullA.items.reduce((a, r) => a + (r.kalanM ?? 0), 0));

  // ── §3 risk ↔ renk ──────────────────────────────────────────────────────
  console.log("\n§3 risk ↔ üretim rengi");
  const bad = after.filter((r) => (r.uretimRengi === "RED") !== (r.risk === "GECIKTI") || (r.uretimRengi === "WHITE") !== (r.risk === "BEKLIYOR")
    || (r.uretimRengi === "GREEN" && r.risk !== "ZAMANINDA") || (r.uretimRengi === "YELLOW" && !["ZAMANINDA", "RISKLI"].includes(r.risk)));
  check("§3a her satırda risk rengin türevi", bad.length === 0 && after.length > 0, bad.map((r) => `${r.uretimRengi}/${r.risk}`).join(","));
  check("§3b termini geçmiş bağlı kalem KIRMIZI/GECIKTI", after.find((r) => r.lineId === l6)?.risk === "GECIKTI");

  // ── §6 iptaller ─────────────────────────────────────────────────────────
  console.log("\n§6 iptal kalem / iş emri");
  check("§6a iptal kalem listede yok", !after.some((r) => r.lineId === l3));
  const r4 = after.find((r) => r.lineId === l4);
  check("§6b yalnız iptal + devredilmiş İE bağlı kalem: terbiye null", r4?.terbiye === null, JSON.stringify(r4?.terbiye));

  // ── §9 istasyon ─────────────────────────────────────────────────────────
  console.log("\n§9 istasyon süzgeci");
  const atSt = (await listOperationsCenter({ customerId: custA, istasyon: made.station }, FULL)).data.items;
  check("§9a yalnız istasyonda canlı topu olan kalemler (l1 + aynı İE'ye bağlı l2)", atSt.map((r) => r.lineId).sort().join() === [l1, l2].sort().join(), atSt.map((r) => r.lineId).join());
  const r1 = after.find((r) => r.lineId === l1);
  check("§9b terbiye istasyonu + top + metre + rota %0", r1?.terbiye?.istasyonlar[0]?.id === made.station && r1.terbiye.istasyonlar[0]!.topSayisi === 1 && r1.terbiye.istasyonlar[0]!.metre === 60 && r1.terbiye.rotaPct === 0 && r1.asama === "TERBIYE", JSON.stringify(r1?.terbiye));

  // ── §7 kapılar ──────────────────────────────────────────────────────────
  console.log("\n§7 fail-closed");
  check("§7a tanınmayan parametre Zod strict'te reddedilir", !opsQuerySchema.safeParse({ foo: "1" }).success && opsQuerySchema.safeParse({ risk: "GECIKTI", limit: "5" }).success);
  check("§7b tanınmayan risk değeri 400 INVALID_FILTER_VALUE", (await codeOf(listOperationsCenter({ risk: "COK_RISKLI" }, FULL))) === "INVALID_FILTER_VALUE");
  check("§7c tanınmayan aşama 400", (await codeOf(listOperationsCenter({ asama: "BOYA" }, FULL))) === "INVALID_FILTER_VALUE");
  check("§7d bozuk imleç 400 INVALID_CURSOR", (await codeOf(listOperationsCenter({ cursor: "bozuk" }, FULL))) === "INVALID_CURSOR");
  check("§7e iş emri izni yokken istasyon süzgeci 403", (await codeOf(listOperationsCenter({ istasyon: made.station }, { ...FULL, workOrder: false }))) === "OPS_FILTER_FORBIDDEN");
  check("§7f termin biçimi YYYY-AA-GG değilse Zod reddeder", !opsQuerySchema.safeParse({ terminFrom: "11.12.2026" }).success);

  // ── §8 ana iş emri zinciri ──────────────────────────────────────────────
  console.log("\n§8 ana iş emri (AE)");
  const custAE = await mkCustomer();
  const [l7] = await mkOrder(custAE, new Date(now.getTime() + 20 * DAY), [{ itemId: fabric, quantity: 300 }]);
  const plan = (await createProductionPlan({
    clientToken: crypto.randomUUID(), notes: T, orderLines: [{ orderLineId: l7!, allocatedM: 300 }],
    weaving: { itemId: fabric, executionKind: "IN_HOUSE", plannedM: 320, notes: T },
    finishing: { type: "ORDER_PRODUCTION", targetItemId: fabric, routeTemplateId: made.route, targetQuantity: 300 },
  }, { writeWarpBeam: true, writeWeaving: true, writeWorkOrder: true }, admin.id)).data!;
  made.plans.push(plan.plan.id);
  const aeRow = (await listOperationsCenter({ customerId: custAE }, FULL)).data.items[0];
  check("§8a ⭐ dokuma + terbiye AYNI satırda, planNumber AE", aeRow?.lineId === l7 && aeRow.dokuma?.id === plan.weavingOrder?.id && aeRow.terbiye?.id === plan.workOrder?.id && /^AE/.test(aeRow.planNumber ?? ""), JSON.stringify(aeRow && { d: aeRow.dokuma?.no, t: aeRow.terbiye?.no, p: aeRow.planNumber }));
  check("§8b devere bölümü var (levent yok → toplam 0)", aeRow?.devere?.toplam === 0);
  const det = (await getOperationsCenterLine(l7!, FULL)).data;
  check("§8c detay: ana iş emri + dokuma + terbiye listesi, sevkiyat dizisi, serbest depo notu", det.belgeler.anaIsEmirleri?.[0]?.no === plan.plan.planNumber && det.belgeler.dokuma?.length === 1 && det.belgeler.terbiye?.length === 1
    && Array.isArray(det.belgeler.leventler) && Array.isArray(det.sevkiyatlar) && typeof det.serbestDepo?.metre === "number" && det.line.lineId === l7, JSON.stringify(det.belgeler));

  // ── §5 anahtar düşürme ──────────────────────────────────────────────────
  console.log("\n§5 izin / modül anahtar düşürme");
  const noPerm = (await listOperationsCenter({ customerId: custAE }, NONE)).data.items[0]!;
  check("§5a ⭐ izinsiz: devere/dokuma/terbiye anahtarı YOK", !("devere" in noPerm) && !("dokuma" in noPerm) && !("terbiye" in noPerm), Object.keys(noPerm).join(","));
  const detNo = (await getOperationsCenterLine(l7!, NONE)).data;
  check("§5b detay izinsiz: belgeler boş nesne (anahtar yok)", Object.keys(detNo.belgeler).length === 0 && !("devere" in detNo.line), Object.keys(detNo.belgeler).join(","));
  const emptyFull = (await listOperationsCenter({ customerId: custAE, q: `${T}-YOK` }, FULL)).data;
  const emptyNone = (await listOperationsCenter({ customerId: custAE, q: `${T}-YOK` }, NONE)).data;
  check("§5d ⭐ sütun varlığı yanıttan: boş sonuçta da columns tam; izinsizde hepsi false", emptyFull.items.length === 0
    && emptyFull.columns.devere && emptyFull.columns.dokuma && emptyFull.columns.terbiye
    && !emptyNone.columns.devere && !emptyNone.columns.dokuma && !emptyNone.columns.terbiye, JSON.stringify({ f: emptyFull.columns, n: emptyNone.columns }));
  await setSetting(SETTING_KEYS.DEVERE_ENABLED, false);
  const devOffList = (await listOperationsCenter({ customerId: custAE }, FULL)).data;
  check("§5e devere kapalı: columns.devere false, dokuma/terbiye true", !devOffList.columns.devere && devOffList.columns.dokuma && devOffList.columns.terbiye, JSON.stringify(devOffList.columns));
  const devOff = devOffList.items[0]!;
  const detOff = (await getOperationsCenterLine(l7!, FULL)).data;
  check("§5c ⭐ devere kapalı: yalnız `devere` düşer, dokuma/terbiye durur", !("devere" in devOff) && devOff.dokuma != null && devOff.terbiye != null && !("leventler" in detOff.belgeler) && Array.isArray(detOff.belgeler.dokuma));
  await setSetting(SETTING_KEYS.DEVERE_ENABLED, true);

  // ── §4 sorgu sayısı ─────────────────────────────────────────────────────
  console.log("\n§4 sorgu sayısı satırdan bağımsız");
  const shape = async (n: number): Promise<string> => {
    const c = await mkCustomer();
    const lines = await mkOrder(c, new Date(now.getTime() + 15 * DAY), Array.from({ length: n }, () => ({ itemId: fabric, quantity: 10 })));
    const wo = await mkWo(fabric);
    const wv = await mkWeaving(fabric);
    await prisma.workOrderToOrderLine.createMany({ data: lines.map((id) => ({ workOrderId: wo.id, orderLineId: id, allocatedQty: 10 })) });
    await prisma.weavingOrderToOrderLine.createMany({ data: lines.map((id) => ({ weavingOrderId: wv, orderLineId: id })) });
    return c;
  };
  const c10 = await shape(10);
  const c60 = await shape(60);
  await listOperationsCenter({ customerId: c10 }, FULL); // ısınma (önbellekli ayar okumaları)
  let n10 = 0, n60 = 0;
  const q10 = await measure(async () => { n10 = (await listOperationsCenter({ customerId: c10, limit: 100 }, FULL)).data.items.length; });
  const q60 = await measure(async () => { n60 = (await listOperationsCenter({ customerId: c60, limit: 100 }, FULL)).data.items.length; });
  check("§4a körlük zemini: 10 ve 60 satır döndü, sorgu atıldı", n10 === 10 && n60 === 60 && q10 > 0, `n=${n10}/${n60} q=${q10}`);
  check("§4b ⭐ sorgu sayısı 10 ve 60 satırda AYNI", q10 === q60, `10=${q10} · 60=${q60}`);
}

async function cleanup(): Promise<void> {
  const t = async (f: () => Promise<unknown>): Promise<void> => { await f().catch((e) => { fail++; console.log(`  ✗ temizlik: ${(e as Error).message.slice(0, 200)}`); }); };
  const lineIds = (await prisma.orderLine.findMany({ where: { orderId: { in: made.orders } }, select: { id: true } })).map((l) => l.id);
  const planWos = (await prisma.workOrder.findMany({ where: { planId: { in: made.plans } }, select: { id: true } })).map((r) => r.id);
  const planWv = (await prisma.weavingOrder.findMany({ where: { planId: { in: made.plans } }, select: { id: true } })).map((r) => r.id);
  const woIds = [...made.wos, ...planWos];
  const wvIds = [...made.weavings, ...planWv];
  await t(() => prisma.rollReturn.deleteMany({ where: { id: { in: made.returns } } }));
  await t(() => prisma.roll.deleteMany({ where: { id: { in: made.rolls } } }));
  await t(() => prisma.systemLog.deleteMany({ where: { recordId: { in: [...woIds, ...wvIds, ...made.plans] } } }));
  await t(() => prisma.recordFollow.deleteMany({ where: { OR: [{ weavingOrderId: { in: wvIds } }, { workOrderId: { in: woIds } }] } }));
  await t(() => prisma.workOrderToOrderLine.deleteMany({ where: { orderLineId: { in: lineIds } } }));
  await t(() => prisma.weavingOrderToOrderLine.deleteMany({ where: { orderLineId: { in: lineIds } } }));
  await t(() => prisma.travelerCard.deleteMany({ where: { workOrderId: { in: woIds } } }));
  // Olay defteri ekle-yalnız olabilir (emsal bekçiler yutar); İE silmesi ayrıca denetlenir.
  await prisma.workOrderEvent.deleteMany({ where: { workOrderId: { in: woIds } } }).catch(() => undefined);
  await t(() => prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: woIds } } }));
  await t(() => prisma.workOrder.deleteMany({ where: { id: { in: woIds } } }));
  await t(() => prisma.weavingOrder.deleteMany({ where: { id: { in: wvIds } } }));
  await t(() => prisma.productionPlan.deleteMany({ where: { id: { in: made.plans } } }));
  await t(() => prisma.orderLine.deleteMany({ where: { orderId: { in: made.orders } } }));
  await t(() => prisma.order.deleteMany({ where: { id: { in: made.orders } } }));
  await t(() => prisma.route.deleteMany({ where: { id: made.route } }));
  await t(() => prisma.station.deleteMany({ where: { id: made.station } }));
  await t(() => prisma.item.deleteMany({ where: { id: { in: made.items } } }));
  await t(() => prisma.customer.deleteMany({ where: { id: { in: made.customers } } }));
  for (const [key, value] of saved) {
    await t(() => (value === undefined ? prisma.systemSetting.deleteMany({ where: { key } }) : setSetting(key, value as Prisma.InputJsonValue)));
  }
}

main()
  .catch((e) => { fail++; console.error("  ✗ beklenmeyen hata:", e); })
  .finally(async () => {
    if (made.items.length > 0 || made.customers.length > 0) await cleanup();
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    process.exitCode = fail > 0 ? 1 : 0;
    await prisma.$disconnect();
    await pool.end();
  });
