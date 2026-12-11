// =============================================================================
// test_ana_is_emri — ana iş emri (production plan) zinciri + birleşik iş emri listesi (2026-12-11)
// =============================================================================
//   §1 zincir D→T: dokuma + terbiye tek tx'te; terbiye `weavingOrderId` = yeni dokuma işi, ikisi de planId taşır
//   §2 V→D→T: leventler dokuma işine bağlı (weavingOrderId + planId); dokuma çözgü kartı deverenin kartı
//   §3 yalnız V (beamCount 3) ayar KAPALIYKEN de serbest; çok aşama ayar kapalı → 400 PLAN_CHAIN_DISABLED
//   §4 şekil kapıları: V+T 400 PLAN_STAGES_NOT_CONTIGUOUS · çözgü kartı farkı 400 PLAN_WARP_SPEC_MISMATCH · boş 400 PLAN_NO_STAGE
//   §5 ⭐ replay: aynı token aynı gövde → aynı id'ler, sayım değişmez; aynı token farklı aşama → 409
//   §6 iptal: başlamış alt belge → 409 PLAN_HAS_STARTED_CHILDREN; başlamamış plan → planCancelled, derivedStatus CANCELLED
//   §7 derivedStatus: PLANNED → (dokuma başladı) IN_PROGRESS
//   §8 ⭐ birleşik liste: TUMU'de plan alt belgesi ayrı satır değil (children'da); özet = items grup sayıları
//      (her durum süzgecinde); cursor sayfaları tam listeyle birebir, tekrar yok
//   §8g/h dokuma satırı müşteri + termin sipariş bağından (en erken termin, "+N"); ana iş emri müşterisi oradan düşer
//      Negatif sonda: `planGroupWhere` IN_PROGRESS dalında `hasChildIn(started)` → `noChildIn(started)` yapılınca §8b kırmızı.
//      Negatif sonda (2026-12-11): `weavingRow` customerName null yapılınca §8g + §8h kırmızı.
// Çalıştır: npx tsx scripts/test_ana_is_emri.ts (yalnız test DB)
// =============================================================================
import { randomUUID } from "node:crypto";
import { StationType, WarpBeamOrigin } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { createProductionPlan, type PlanAccess, type PlanCreateInput } from "../src/services/production-plan.service";
import { cancelProductionPlan, getProductionPlan, previewCancelProductionPlan } from "../src/services/production-plan-cancel.service";
import { listUnifiedWorkOrders, type UnifiedListParams } from "../src/services/work-order-unified-list.service";
import { markWeavingOrderInProgressTx } from "../src/services/helpers/weaving-order.helper";
import type { UnifiedRow } from "../src/services/helpers/unified-work-order-rows.helper";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0, fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) pass++; else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${extra ? " — " + extra : ""}`);
}

const TAG = `TEST-AIE-${Date.now().toString(36).toUpperCase()}`;
const FULL: PlanAccess = { writeWarpBeam: true, writeWeaving: true, writeWorkOrder: true };
const KEYS = [SETTING_KEYS.WORK_ORDER_CHAIN_ENABLED, SETTING_KEYS.DEVERE_ENABLED, SETTING_KEYS.DOKUMA_ENABLED, SETTING_KEYS.PRODUCTION_ENABLED];
const saved = new Map<string, unknown>();
const made = { items: [] as string[], specs: [] as string[], station: "", route: "", plans: [] as string[], orders: [] as string[], customers: [] as string[] };

async function setSetting(key: string, value: unknown): Promise<void> {
  await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
}
async function codeOf(p: Promise<unknown>): Promise<string> {
  try { await p; return "OK"; } catch (e) { return String((e as { details?: { code?: string } }).details?.code ?? (e as Error).message); }
}

async function fixtures() {
  const yarn = await prisma.item.create({ data: { code: `${TAG}-Y`, name: `${TAG} iplik`, itemType: "YARN", unit: "KG", linearDensityDen: 150 }, select: { id: true } });
  made.items.push(yarn.id);
  const fabric = await prisma.item.create({ data: { code: `${TAG}-K`, name: `${TAG} tül`, itemType: "FABRIC", unit: "MT" }, select: { id: true } });
  made.items.push(fabric.id);
  for (const s of ["CK1", "CK2"]) made.specs.push((await prisma.warpSpec.create({ data: { code: `${TAG}-${s}`, name: `${TAG} çözgü ${s}`, yarnItemId: yarn.id, endsCount: 3000 }, select: { id: true } })).id);
  made.station = (await prisma.station.create({ data: { code: `${TAG}-BY`.slice(0, 32), name: `${TAG} Boya`, type: StationType.INTERNAL }, select: { id: true } })).id;
  made.route = (await prisma.route.create({ data: { name: `${TAG} rota`, steps: { create: [{ stationId: made.station, sequence: 1 }] } }, select: { id: true } })).id;
  return { fabric: fabric.id, spec: made.specs[0]!, spec2: made.specs[1]! };
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) throw new Error(engel);
  for (const k of KEYS) saved.set(k, (await prisma.systemSetting.findUnique({ where: { key: k }, select: { value: true } }))?.value);
  const admin = await ensureTestAdmin();
  for (const k of [SETTING_KEYS.DEVERE_ENABLED, SETTING_KEYS.DOKUMA_ENABLED, SETTING_KEYS.PRODUCTION_ENABLED]) await setSetting(k, true);
  await prisma.systemSetting.deleteMany({ where: { key: SETTING_KEYS.WORK_ORDER_CHAIN_ENABLED } });
  const fx = await fixtures();
  const weaving = { itemId: fx.fabric, executionKind: "IN_HOUSE" as const, plannedM: 1200, notes: TAG };
  const finishing = { type: "STOCK_PRODUCTION", targetItemId: fx.fabric, routeTemplateId: made.route, targetQuantity: 1000 };
  const warping = (beamCount: number, warpSpecId = fx.spec) => ({ warpSpecId, beamCount, plannedLengthM: 4000, originKind: WarpBeamOrigin.IN_HOUSE });
  const create = async (body: Omit<PlanCreateInput, "clientToken">, token: string = randomUUID()) => {
    const r = await createProductionPlan({ clientToken: token, notes: TAG, ...body }, FULL, admin.id);
    if (r.data && !made.plans.includes(r.data.plan.id)) made.plans.push(r.data.plan.id);
    return r;
  };

  // §3 — ayar KAPALI (varsayılan)
  check("§3a ayar kapalı: D→T 400 PLAN_CHAIN_DISABLED", (await codeOf(create({ weaving, finishing }))) === "PLAN_CHAIN_DISABLED");
  const v3 = (await create({ warping: warping(3) })).data!;
  const v3Beams = await prisma.warpBeam.findMany({ where: { planId: v3.plan.id }, select: { weavingOrderId: true, status: true } });
  check("§3b ayar kapalı: yalnız devere 3 levent serbest, planId'li, bağsız, PLANNED", /^AE/.test(v3.plan.planNumber) && v3.warpBeams.length === 3 && v3Beams.length === 3
    && v3Beams.every((b) => b.weavingOrderId === null && b.status === "PLANNED") && v3.weavingOrder === null && v3.workOrder === null, v3.plan.planNumber);
  await setSetting(SETTING_KEYS.WORK_ORDER_CHAIN_ENABLED, true);

  // §4 şekil kapıları
  check("§4a V+T 400 PLAN_STAGES_NOT_CONTIGUOUS", (await codeOf(create({ warping: warping(1), finishing }))) === "PLAN_STAGES_NOT_CONTIGUOUS");
  check("§4b V+D çözgü kartı farklı 400 PLAN_WARP_SPEC_MISMATCH", (await codeOf(create({ warping: warping(1), weaving: { ...weaving, warpSpecId: fx.spec2 } }))) === "PLAN_WARP_SPEC_MISMATCH");
  check("§4c aşamasız 400 PLAN_NO_STAGE", (await codeOf(create({}))) === "PLAN_NO_STAGE");

  // §1 D→T
  const dt = (await create({ weaving, finishing })).data!;
  const dtWo = await prisma.workOrder.findUniqueOrThrow({ where: { id: dt.workOrder!.id }, select: { weavingOrderId: true, planId: true } });
  const dtW = await prisma.weavingOrder.findUniqueOrThrow({ where: { id: dt.weavingOrder!.id }, select: { planId: true } });
  check("§1 D→T: terbiye.weavingOrderId = dokuma, ikisi de planId", dtWo.weavingOrderId === dt.weavingOrder!.id && dtWo.planId === dt.plan.id && dtW.planId === dt.plan.id, JSON.stringify(dtWo));

  // §2 V→D→T + §5 replay
  const token = randomUUID();
  const body = { warping: warping(2), weaving, finishing };
  const vdt = await create(body, token);
  const v = vdt.data!;
  const vBeams = await prisma.warpBeam.findMany({ where: { planId: v.plan.id }, select: { weavingOrderId: true } });
  const vW = await prisma.weavingOrder.findUniqueOrThrow({ where: { id: v.weavingOrder!.id }, select: { warpSpecId: true } });
  check("§2a V→D→T: 2 levent dokuma işine bağlı + planId", vBeams.length === 2 && vBeams.every((b) => b.weavingOrderId === v.weavingOrder!.id));
  check("§2b dokuma çözgü kartı boş verildi → deverenin kartı", vW.warpSpecId === fx.spec);
  const rep = await create(body, token);
  const counts = await Promise.all([prisma.warpBeam.count({ where: { planId: v.plan.id } }), prisma.weavingOrder.count({ where: { planId: v.plan.id } }), prisma.workOrder.count({ where: { planId: v.plan.id } })]);
  check("§5a ⭐ aynı token → replay, aynı id'ler, sayım 2/1/1", rep.idempotentReplay === true && rep.data!.plan.id === v.plan.id && rep.data!.weavingOrder!.id === v.weavingOrder!.id
    && rep.data!.workOrder!.id === v.workOrder!.id && rep.data!.warpBeams.map((b) => b.id).join() === v.warpBeams.map((b) => b.id).join() && counts.join() === "2,1,1", counts.join());
  check("§5b aynı token farklı aşama kümesi → 409 çakışma", (await codeOf(create({ weaving, finishing }, token))) !== "OK");

  // §7 derivedStatus
  check("§7a yeni plan derivedStatus PLANNED", (await getProductionPlan(v.plan.id)).data!.derivedStatus === "PLANNED");
  await prisma.$transaction((tx) => markWeavingOrderInProgressTx(tx, v.weavingOrder!.id, admin.id));
  check("§7b dokuma başladı → IN_PROGRESS", (await getProductionPlan(v.plan.id)).data!.derivedStatus === "IN_PROGRESS");

  // §6 iptal
  const pv = (await previewCancelProductionPlan(v.plan.id)).data!;
  check("§6a önizleme: başlamış dokuma engel, leventler + terbiye iptal edilebilir", pv.blocking.length === 1 && pv.blocking[0]!.kind === "WEAVING_ORDER" && pv.cancellable.length === 3, JSON.stringify({ b: pv.blocking.map((r) => r.kind), c: pv.cancellable.map((r) => r.kind) }));
  check("§6b başlamış alt belge seçili → 409 PLAN_HAS_STARTED_CHILDREN", (await codeOf(cancelProductionPlan(v.plan.id, {}, FULL, admin.id))) === "PLAN_HAS_STARTED_CHILDREN");
  const c1 = (await cancelProductionPlan(dt.plan.id, { reason: `${TAG} iptal` }, FULL, admin.id)).data!;
  const dtWoAfter = await prisma.workOrder.findUniqueOrThrow({ where: { id: dt.workOrder!.id }, select: { status: true } });
  const dtWAfter = await prisma.weavingOrder.findUniqueOrThrow({ where: { id: dt.weavingOrder!.id }, select: { status: true } });
  check("§6c başlamamış plan iptali → planCancelled, alt belgeler iptal", c1.planCancelled === true && c1.cancelled.length === 2 && dtWAfter.status === "CANCELLED" && dtWoAfter.status === "CANCELLED", JSON.stringify({ wo: dtWoAfter.status, w: dtWAfter.status }));
  check("§6d iptal plan derivedStatus CANCELLED; ikinci iptal 409 PLAN_ALREADY_CANCELLED", (await getProductionPlan(dt.plan.id)).data!.derivedStatus === "CANCELLED"
    && (await codeOf(cancelProductionPlan(dt.plan.id, {}, FULL, admin.id))) === "PLAN_ALREADY_CANCELLED");
  check("§6e iptal edilmiş plan token'ı replay → 409 PLAN_CANCELLED", (await codeOf(create({ weaving, finishing }, (await prisma.productionPlan.findUniqueOrThrow({ where: { id: dt.plan.id }, select: { clientToken: true } })).clientToken!))) === "PLAN_CANCELLED");

  // §8 birleşik liste (yalnız bu bekçinin kayıtları: q = TAG)
  const list = (p: Partial<UnifiedListParams>) => listUnifiedWorkOrders({ tur: "TUMU", durum: "TUMU", q: TAG, limit: 100, ...p });
  const all = (await list({})).data;
  const planIds = new Set(made.plans);
  const planRows = all.items.filter((r) => r.kind === "PLAN");
  check("§8 körlük: üç plan listede", planRows.length === 3 && planRows.every((r) => planIds.has(r.id)), String(planRows.length));
  check("§8a ⭐ TUMU'de plan alt belgesi ayrı satır değil, PLAN children'ında", all.items.every((r) => r.kind === "PLAN" || r.planId === null)
    && planRows.find((r) => r.id === v.plan.id)?.children?.length === 4);
  const tally = (items: UnifiedRow[]) => ({ planlandi: items.filter((r) => r.statusGroup === "PLANNED").length, uretimde: items.filter((r) => r.statusGroup === "IN_PROGRESS").length, bitti: items.filter((r) => r.statusGroup === "DONE").length, iptal: items.filter((r) => r.statusGroup === "CANCELLED").length });
  for (const durum of ["TUMU", "ACIK", "KAPALI"] as const) {
    const d = (await list({ durum })).data;
    const t = tally(d.items);
    const s = d.summary;
    check(`§8b ⭐ durum=${durum}: özet şeridi items'ın grup sayılarıyla birebir`, s.toplam === d.items.length && s.planlandi === t.planlandi && s.uretimde === t.uretimde && s.bitti === t.bitti && s.iptal === t.iptal, JSON.stringify({ s, t }));
  }
  const byGroup = Object.fromEntries(planRows.map((r) => [r.id, r.statusGroup]));
  check("§8c plan durum grupları: V=PLANNED · V→D→T=IN_PROGRESS · D→T=CANCELLED", byGroup[v3.plan.id] === "PLANNED" && byGroup[v.plan.id] === "IN_PROGRESS" && byGroup[dt.plan.id] === "CANCELLED", JSON.stringify(byGroup));
  const paged: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const pg = (await list({ limit: 1, cursor })).data;
    paged.push(...pg.items.map((r) => r.id));
    if (!pg.nextCursor) break;
    cursor = pg.nextCursor;
  }
  check("§8d cursor (limit 1) sayfaları tam listeyle aynı sırada, tekrar yok", paged.join() === all.items.map((r) => r.id).join() && new Set(paged).size === paged.length, `${paged.length}/${all.items.length}`);
  const dokuma = (await list({ tur: "DOKUMA" })).data.items;
  check("§8e DOKUMA sekmesi plana ait dokuma işlerini düz listeler (planNumber dolu)", dokuma.length === 2 && dokuma.every((r) => r.kind === "WEAVING_ORDER" && r.planNumber !== null));
  check("§8f geçersiz cursor 400 INVALID_CURSOR", (await codeOf(list({ cursor: "bozuk" }))) === "INVALID_CURSOR");

  // §8g dokuma satırının müşterisi + termini sipariş kalemi bağından; iki siparişte en erken termin + "+1"
  const early = new Date("2031-03-05T09:00:00.000Z");
  const late = new Date("2031-04-05T09:00:00.000Z");
  const cust = (await prisma.customer.create({ data: { code: `${TAG}-C`.slice(0, 32), name: `${TAG} Müşteri`, isCustomerRole: true }, select: { id: true } })).id;
  made.customers.push(cust);
  const lineIds: string[] = [];
  for (const [i, deadline] of [[1, late], [2, early]] as const) {
    const o = await prisma.order.create({ data: { orderNumber: `${TAG}-O${i}`, customerId: cust, deadline, status: "APPROVED", lines: { create: [{ itemId: fx.fabric, quantity: 100, unit: "MT" }] } }, select: { id: true, lines: { select: { id: true } } } });
    made.orders.push(o.id);
    lineIds.push(o.lines[0]!.id);
  }
  await prisma.weavingOrderToOrderLine.createMany({ data: lineIds.map((orderLineId) => ({ weavingOrderId: v.weavingOrder!.id, orderLineId })) });
  const linked = (await list({ tur: "DOKUMA" })).data.items.find((r) => r.id === v.weavingOrder!.id);
  check("§8g ⭐ dokuma satırı: müşteri sipariş bağından (+1), termin en erken sipariş termini, konu türsüz", linked?.customerName === `${TAG} Müşteri +1`
    && linked.plannedEndDate === early.toISOString() && linked.subject === `${TAG} tül` && linked.quantityM === 1200, JSON.stringify({ c: linked?.customerName, d: linked?.plannedEndDate, s: linked?.subject, q: linked?.quantityM }));
  const vPlan = (await list({})).data.items.find((r) => r.id === v.plan.id);
  check("§8h ana iş emri müşterisi dokuma bağından düşer; levent adedi ayrı alan", vPlan?.customerName === `${TAG} Müşteri +1` && vPlan.beamCount === 2, JSON.stringify({ c: vPlan?.customerName, b: vPlan?.beamCount }));
}

async function cleanup(): Promise<void> {
  const t = async (f: () => Promise<unknown>): Promise<void> => { await f().catch((e) => { fail++; console.log(`  ✗ temizlik: ${(e as Error).message.slice(0, 160)}`); }); };
  const planWhere = { planId: { in: made.plans } };
  const beamIds = (await prisma.warpBeam.findMany({ where: { OR: [planWhere, { warpSpecId: { in: made.specs } }] }, select: { id: true } })).map((r) => r.id);
  const wIds = (await prisma.weavingOrder.findMany({ where: planWhere, select: { id: true } })).map((r) => r.id);
  const woIds = (await prisma.workOrder.findMany({ where: planWhere, select: { id: true } })).map((r) => r.id);
  await t(() => prisma.systemLog.deleteMany({ where: { recordId: { in: [...beamIds, ...wIds, ...woIds, ...made.plans] } } }));
  await t(() => prisma.recordFollow.deleteMany({ where: { OR: [{ weavingOrderId: { in: wIds } }, { workOrderId: { in: woIds } }] } }));
  await t(() => prisma.warpBeamEvent.deleteMany({ where: { beamId: { in: beamIds } } }));
  await t(() => prisma.warpBeam.deleteMany({ where: { id: { in: beamIds } } }));
  await t(() => prisma.travelerCard.deleteMany({ where: { workOrderId: { in: woIds } } }));
  await t(() => prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: woIds } } }));
  await t(() => prisma.workOrder.deleteMany({ where: { id: { in: woIds } } }));
  await t(() => prisma.weavingOrderToOrderLine.deleteMany({ where: { weavingOrderId: { in: wIds } } }));
  await t(() => prisma.weavingOrder.deleteMany({ where: { id: { in: wIds } } }));
  await t(() => prisma.order.deleteMany({ where: { id: { in: made.orders } } }));
  await t(() => prisma.customer.deleteMany({ where: { id: { in: made.customers } } }));
  await t(() => prisma.productionPlan.deleteMany({ where: { id: { in: made.plans } } }));
  await t(() => prisma.route.deleteMany({ where: { id: made.route } }));
  await t(() => prisma.station.deleteMany({ where: { id: made.station } }));
  await t(() => prisma.warpSpec.deleteMany({ where: { id: { in: made.specs } } }));
  await t(() => prisma.item.deleteMany({ where: { id: { in: made.items } } }));
  for (const [key, value] of saved) {
    await t(() => (value === undefined ? prisma.systemSetting.deleteMany({ where: { key } }) : setSetting(key, value)));
  }
}

main()
  .catch((e) => { fail++; console.error("  ✗ beklenmeyen hata:", e); })
  .finally(async () => {
    if (made.items.length > 0) await cleanup();
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    process.exitCode = fail > 0 ? 1 : 0;
    await prisma.$disconnect();
    await pool.end();
  });
