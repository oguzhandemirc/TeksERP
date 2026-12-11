// =============================================================================
// OPERASYON MERKEZİ — "her sipariş kalemi zincirin neresinde, termine yetişir mi" (2026-12-11)
// =============================================================================
// Satır = AÇIK sipariş kalemi. YALNIZ OKUR ve hiçbir sayıyı yeniden tanımlamaz: renk/risk
// `order-line-production-state` + `order-line-risk`, hazır metre `readyWorkOrdersOf` (hazırlık TEK çağrı),
// dokuma metresi `weavingOrderListProgress`, istasyon `loadWorkOrderLocations`, rota % `routeProgressPct`,
// gösterilen belge `pickPrimaryDoc`, kalan `lineOpenQty`, sevk BRÜT `shippedQty`. Liste + cursor + özet TEK
// süzülmüş diziden (`matchesOpsFilter`); sorgu sayısı satırdan bağımsız. İzinsiz/kapalı bölüm ANAHTAR olarak düşer.
// =============================================================================
import { OrderStatus, Prisma, WarpBeamStatus } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { decodeDynamicCursor, encodeDynamicCursor } from "../utils/cursor";
import { listSearchWhere } from "../utils/list-search";
import { readFilterList } from "../utils/query-parser";
import { factoryDayEndOfKey, factoryDayStartOfKey } from "../constants/time";
import { TERIM } from "../constants/terim";
import { ACTIVE_LINE, isMeasuredLine, lineOpenQty } from "./helpers/order-line-scope.helper";
import { DEADLINE_OPEN_ORDER_STATUSES } from "./helpers/order-deadline.helper";
import { WO_ROLLUP_ACTIVE } from "./helpers/order-where.helper";
import { ACTIVE_ORDER_LINK } from "./helpers/order-link.helper";
import { deriveProductionState, readyWorkOrdersOf, STATE_WEAVING_LINK_WHERE, STATE_WORK_ORDER_LINK_WHERE, type OrderLineProductionState } from "./helpers/order-line-production-state.helper";
import { ORDER_LINE_RISKS, orderLineRisk, readDeadlineApproachDays, type OrderLineRisk } from "./helpers/order-line-risk.helper";
import { pickPrimaryDoc } from "./helpers/primary-linked-doc.helper";
import { routeProgressPct } from "./helpers/work-order-route-progress.helper";
import { loadWorkOrderLocations, type WorkOrderLocation, type WorkOrderLocationClass } from "./helpers/workorder-location.helper";
import { weavingOrderListProgress, type WeavingOrderListProgress } from "./helpers/weaving-order-list-progress.helper";
import { readDevereEnabled, readDokumaEnabled, readProductionEnabled } from "./system-setting.service";
import { UUID_RE } from "./ready-works.service";

export const OPS_STAGES = ["BEKLIYOR", "DEVERE", "DOKUMA", "TERBIYE", "HAZIR", "KISMI_SEVK"] as const;
export type OpsStage = (typeof OPS_STAGES)[number];
/** Bellek süzgecine giren satır tavanı — aşılırsa `warnings` (sessiz kırpma yok). */
export const OPS_CEILING = 3000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/** Route'un `.strict()` Zod şemasından geçmiş ham sorgu (CSV'ler henüz bölünmemiş). */
export interface OpsQuery {
  customerId?: string; terminFrom?: string; terminTo?: string; istasyon?: string;
  risk?: string; asama?: string; q?: string; cursor?: string; limit?: number;
}
/** Kullanıcının okuma izinleri (route doldurur); modül bayrağıyla servis birleştirir. */
export interface OpsPermissions { warpBeam: boolean; weaving: boolean; workOrder: boolean }

export interface OpsDevere { toplam: number; planli: number; hazir: number; takili: number; biten: number }
export interface OpsDokuma { id: string; no: string; status: string; producedM: number | null; plannedM: number | null; adet: number }
export interface OpsTerbiye {
  id: string; no: string; status: string; rotaPct: number | null; sinif: WorkOrderLocationClass;
  istasyonlar: Array<{ id: string; ad: string; topSayisi: number; metre: number }>; adet: number;
}
export interface OpsRow {
  lineId: string;
  order: { id: string; no: string; status: OrderStatus; deadline: string | null };
  customer: { id: string; name: string };
  item: { id: string; name: string };
  color: { id: string; name: string } | null;
  unit: string; quantity: number; planNumber: string | null;
  devere?: OpsDevere | null; dokuma?: OpsDokuma | null; terbiye?: OpsTerbiye | null;
  hazirM: number | null; sevkM: number | null; kalanM: number | null;
  risk: OrderLineRisk; uretimRengi: OrderLineProductionState; asama: OpsStage; planBitis: string | null;
}
export interface OpsSummary { toplam: number; zamaninda: number; riskli: number; gecikti: number; bekliyor: number; kalanM: number }
/** `columns`: zincir sütunlarının görünürlüğü yanıtın kendisinden (izin ∧ modül) — boş sonuçta da sütunlar kaybolmasın. */
export interface OpsList { items: OpsRow[]; nextCursor: string | null; summary: OpsSummary; warnings: string[]; guncellendi: string; columns: OpsVisibility }
export interface OpsVisibility { devere: boolean; dokuma: boolean; terbiye: boolean }

const num3 = (v: Prisma.Decimal | null): number | null => (v === null ? null : Number(v.toFixed(3)));

/** Görünürlük = izin ∧ modül (fail-closed: biri yoksa bölüm anahtarı yanıtta YOK). */
export async function opsVisibility(p: OpsPermissions): Promise<OpsVisibility> {
  const dokuma = p.weaving && (await readDokumaEnabled());
  return { dokuma, devere: dokuma && p.warpBeam && (await readDevereEnabled()), terbiye: p.workOrder && (await readProductionEnabled()) };
}

function enumList<T extends string>(raw: string | undefined, allowed: readonly T[], field: string): T[] {
  const list = readFilterList(raw);
  const bad = list.find((v) => !allowed.includes(v as T));
  if (bad) throw AppError.badRequest(`Tanınmayan ${field} değeri: "${bad}" (geçerli: ${allowed.join(", ")})`, { code: "INVALID_FILTER_VALUE", field });
  return list as T[];
}
function uuidList(raw: string | undefined, field: string): string[] {
  const list = readFilterList(raw);
  const bad = list.find((v) => !UUID_RE.test(v));
  if (bad) throw AppError.badRequest(`Geçersiz kimlik: "${bad}"`, { code: "INVALID_FILTER_VALUE", field });
  return list;
}

type SortKey = [string | null, string, string];
/** Termin ASC (terminsiz en sona) → sipariş no → kalem id; DB `orderBy` ile aynı sıra. */
function compareKeys(a: SortKey, b: SortKey): number {
  if (a[0] !== b[0]) { if (a[0] === null) return 1; if (b[0] === null) return -1; return a[0] < b[0] ? -1 : 1; }
  if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
  return a[2] === b[2] ? 0 : a[2] < b[2] ? -1 : 1;
}
const keyOf = (r: OpsRow): SortKey => [r.order.deadline, r.order.no, r.lineId];
function parseCursor(raw: string | undefined): SortKey | null {
  if (!raw) return null;
  const c = decodeDynamicCursor(raw);
  let p: unknown = null;
  try { p = c?.v ? (JSON.parse(c.v) as unknown) : null; } catch { /* aşağıda 400 */ }
  if (!c || !Array.isArray(p) || !(p[0] === null || typeof p[0] === "string") || typeof p[1] !== "string") {
    throw AppError.badRequest("Geçersiz sayfa imleci", { code: "INVALID_CURSOR" });
  }
  return [p[0] as string | null, p[1], c.id];
}

const STEP_SELECT = { select: { id: true, status: true, stepSequence: true, station: { select: { id: true, name: true, type: true, kind: true } } } } as const;
export const OPS_LINE_SELECT = {
  id: true, quantity: true, unit: true, shippedQty: true, cancelledAt: true, width: true,
  order: { select: { id: true, orderNumber: true, status: true, deadline: true, customer: { select: { id: true, name: true } } } },
  item: { select: { id: true, name: true } },
  color: { select: { id: true, name: true } },
  workOrderLinks: {
    where: { ...ACTIVE_ORDER_LINK, ...STATE_WORK_ORDER_LINK_WHERE }, // aktif yüklem görünür (link-unlink §13c AST bekçisi)
    select: { workOrderId: true, workOrder: { select: { id: true, workOrderNumber: true, status: true, createdAt: true, plannedEndDate: true, planId: true, plan: { select: { planNumber: true } }, steps: STEP_SELECT } } },
  },
  weavingOrderLinks: {
    where: STATE_WEAVING_LINK_WHERE,
    select: { weavingOrder: { select: { id: true, weavingOrderNumber: true, status: true, createdAt: true, plannedM: true, plannedEndDate: true, executionKind: true, planId: true, plan: { select: { planNumber: true } } } } },
  },
} satisfies Prisma.OrderLineSelect;
export type OpsLine = Prisma.OrderLineGetPayload<{ select: typeof OPS_LINE_SELECT }>;
type OpsWo = OpsLine["workOrderLinks"][number]["workOrder"];
type OpsWeaving = OpsLine["weavingOrderLinks"][number]["weavingOrder"];

/** Kalemin gösterilen terbiye iş emri (devredilmiş/iptal hariç) ve dokuma iş emri. */
export function primaryDocsOf(l: OpsLine): { wos: OpsWo[]; wo: OpsWo | null; dks: OpsWeaving[]; dk: OpsWeaving | null } {
  const wos = l.workOrderLinks.map((k) => k.workOrder).filter((w) => WO_ROLLUP_ACTIVE.includes(w.status));
  const dks = l.weavingOrderLinks.map((k) => k.weavingOrder);
  return { wos, wo: pickPrimaryDoc(wos), dks, dk: pickPrimaryDoc(dks) };
}

function buildWhere(q: OpsQuery): Prisma.OrderLineWhereInput {
  const customerIds = uuidList(q.customerId, "customerId");
  const deadline: Prisma.DateTimeNullableFilter = {
    ...(q.terminFrom ? { gte: factoryDayStartOfKey(q.terminFrom) } : {}),
    ...(q.terminTo ? { lte: factoryDayEndOfKey(q.terminTo) } : {}),
  };
  const search = listSearchWhere<Prisma.OrderLineWhereInput>(q.q, { text: ["order.customer.name", "item.name", "color.name"], code: ["order.orderNumber"] });
  return {
    ...ACTIVE_LINE,
    order: {
      status: { in: [...DEADLINE_OPEN_ORDER_STATUSES] },
      ...(customerIds.length > 0 ? { customerId: { in: customerIds } } : {}),
      ...(q.terminFrom || q.terminTo ? { deadline } : {}),
    },
    ...(search ? { AND: [search] } : {}),
  };
}

/** Bölüm ayrıntıları için toplu okumalar (görünür bölüm başına sabit sorgu). */
export async function loadSections(lines: OpsLine[], vis: OpsVisibility) {
  const picked = lines.map(primaryDocsOf);
  const wos = picked.flatMap((p) => (p.wo ? [p.wo] : []));
  const dks = [...new Map(picked.flatMap((p) => (p.dk ? [[p.dk.id, p.dk] as const] : []))).values()];
  const ready = await readyWorkOrdersOf(lines.flatMap((l) => l.workOrderLinks.map((k) => k.workOrderId)));
  const locations = vis.terbiye ? await loadWorkOrderLocations([...new Map(wos.map((w) => [w.id, w])).values()]) : new Map<string, WorkOrderLocation>();
  const weaving = vis.dokuma ? await weavingOrderListProgress(dks) : new Map<string, WeavingOrderListProgress>();
  const beams = new Map<string, OpsDevere>();
  if (vis.devere && dks.length > 0) {
    const g = await prisma.warpBeam.groupBy({ by: ["weavingOrderId", "status"], where: { weavingOrderId: { in: dks.map((d) => d.id) }, status: { not: WarpBeamStatus.CANCELLED } }, _count: { _all: true } });
    for (const r of g) {
      if (!r.weavingOrderId) continue;
      const d = beams.get(r.weavingOrderId) ?? { toplam: 0, planli: 0, hazir: 0, takili: 0, biten: 0 };
      const n = r._count._all;
      d.toplam += n;
      if (r.status === WarpBeamStatus.PLANNED) d.planli += n;
      else if (r.status === WarpBeamStatus.READY) d.hazir += n;
      else if (r.status === WarpBeamStatus.MOUNTED) d.takili += n;
      else if (r.status === WarpBeamStatus.EXHAUSTED) d.biten += n;
      beams.set(r.weavingOrderId, d);
    }
  }
  return { ready, locations, weaving, beams };
}
export type Sections = Awaited<ReturnType<typeof loadSections>>;

/** Tek aşama, YALNIZ görünür bölümlerden (gizli bölüm aşamaya sızmaz). */
function stageOf(r: Omit<OpsRow, "asama">): OpsStage {
  if (r.sevkM !== null && r.sevkM > 0 && (r.kalanM ?? 0) > 0) return "KISMI_SEVK";
  if ((r.hazirM ?? 0) > 0 || r.uretimRengi === "GREEN") return "HAZIR";
  if (r.terbiye && (r.terbiye.status === "IN_PROGRESS" || r.terbiye.istasyonlar.length > 0)) return "TERBIYE";
  if (r.dokuma && (r.dokuma.status === "IN_PROGRESS" || (r.dokuma.producedM ?? 0) > 0)) return "DOKUMA";
  if (r.devere && r.devere.toplam > 0) return "DEVERE";
  return "BEKLIYOR";
}

export function toRow(l: OpsLine, s: Sections, vis: OpsVisibility, ctx: { now: Date; approachDays: number }): OpsRow {
  const { wos, wo, dks, dk } = primaryDocsOf(l);
  const measured = isMeasuredLine(l);
  const state = deriveProductionState(l, s.ready, ctx.now);
  const ends = [wo?.plannedEndDate, dk?.plannedEndDate].filter((d): d is Date => d instanceof Date);
  const planEnd = ends.length > 0 ? new Date(Math.max(...ends.map((d) => d.getTime()))) : null;
  const loc = wo ? s.locations.get(wo.id) : undefined;
  const prog = dk ? s.weaving.get(dk.id) : undefined;
  const base = {
    lineId: l.id,
    order: { id: l.order.id, no: l.order.orderNumber, status: l.order.status, deadline: l.order.deadline?.toISOString() ?? null },
    customer: l.order.customer, item: l.item, color: l.color,
    unit: l.unit, quantity: num3(l.quantity) ?? 0,
    planNumber: wo?.plan?.planNumber ?? dk?.plan?.planNumber ?? null,
    ...(vis.devere ? { devere: dk ? s.beams.get(dk.id) ?? { toplam: 0, planli: 0, hazir: 0, takili: 0, biten: 0 } : null } : {}),
    ...(vis.dokuma ? { dokuma: dk ? { id: dk.id, no: dk.weavingOrderNumber, status: dk.status, producedM: prog?.producedM ?? null, plannedM: num3(dk.plannedM), adet: dks.length } : null } : {}),
    ...(vis.terbiye ? { terbiye: wo ? {
      id: wo.id, no: wo.workOrderNumber, status: wo.status, rotaPct: routeProgressPct(wo.steps), sinif: loc?.sinif ?? "BASLAMADI",
      istasyonlar: (loc?.istasyonlar ?? []).map((i) => ({ id: i.istasyonId, ad: i.ad, topSayisi: i.topSayisi, metre: i.metre })),
      adet: wos.length,
    } : null } : {}),
    hazirM: measured && wo ? s.ready.get(wo.id)?.readyMeters ?? 0 : null,
    sevkM: measured ? num3(l.shippedQty) : null,
    kalanM: num3(lineOpenQty(l)),
    risk: orderLineRisk({ state, deadline: l.order.deadline, planEnd }, ctx.now.getTime(), ctx.approachDays),
    uretimRengi: state,
    planBitis: planEnd?.toISOString() ?? null,
  } satisfies Omit<OpsRow, "asama">;
  return { ...base, asama: stageOf(base) };
}

/** TEK yüklem — liste, imleç ve özet bu süzgeçten geçmiş diziyi okur. */
export function matchesOpsFilter(r: OpsRow, f: { risks: OrderLineRisk[]; stages: OpsStage[]; stations: string[] }): boolean {
  return (f.risks.length === 0 || f.risks.includes(r.risk))
    && (f.stages.length === 0 || f.stages.includes(r.asama))
    && (f.stations.length === 0 || (r.terbiye?.istasyonlar ?? []).some((i) => f.stations.includes(i.id)));
}

function summarize(rows: readonly OpsRow[]): OpsSummary {
  const s: OpsSummary = { toplam: rows.length, zamaninda: 0, riskli: 0, gecikti: 0, bekliyor: 0, kalanM: 0 };
  let openTotal = new Prisma.Decimal(0);
  for (const r of rows) {
    if (r.risk === "ZAMANINDA") s.zamaninda++; else if (r.risk === "RISKLI") s.riskli++;
    else if (r.risk === "GECIKTI") s.gecikti++; else s.bekliyor++;
    if (r.kalanM !== null) openTotal = openTotal.plus(r.kalanM);
  }
  s.kalanM = Number(openTotal.toFixed(3));
  return s;
}

export async function listOperationsCenter(q: OpsQuery, perms: OpsPermissions, now: Date = new Date()): Promise<{ success: true; data: OpsList; warnings?: string[] }> {
  const risks = enumList(q.risk, ORDER_LINE_RISKS, "risk");
  const stages = enumList(q.asama, OPS_STAGES, "asama");
  const stations = uuidList(q.istasyon, "istasyon");
  const after = parseCursor(q.cursor);
  const limit = Math.min(q.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
  const where = buildWhere(q);
  const vis = await opsVisibility(perms);
  if (stations.length > 0 && !vis.terbiye) throw AppError.forbidden(`İstasyon filtresi ${TERIM.terbiyeIsEmri.cekimKucuk.yalin} okuma izni ve üretim modülü ister`, { code: "OPS_FILTER_FORBIDDEN", field: "istasyon" });

  const fetched = await prisma.orderLine.findMany({
    where, select: OPS_LINE_SELECT, take: OPS_CEILING + 1,
    orderBy: [{ order: { deadline: { sort: "asc", nulls: "last" } } }, { order: { orderNumber: "asc" } }, { id: "asc" }],
  });
  const warnings: string[] = [];
  if (fetched.length > OPS_CEILING) warnings.push(`Kalem sayısı ${OPS_CEILING} sınırını aşıyor; yalnız termini en yakın ${OPS_CEILING} kalem gösteriliyor — filtreyle daraltın.`);
  const lines = fetched.slice(0, OPS_CEILING);
  const approachDays = await readDeadlineApproachDays(prisma);
  const sections = await loadSections(lines, vis);
  const filtered = lines.map((l) => toRow(l, sections, vis, { now, approachDays }))
    .filter((r) => matchesOpsFilter(r, { risks, stages, stations }))
    .sort((a, b) => compareKeys(keyOf(a), keyOf(b)));

  const start = after ? filtered.findIndex((r) => compareKeys(keyOf(r), after) > 0) : 0;
  const page = start < 0 ? [] : filtered.slice(start, start + limit);
  const last = page[page.length - 1];
  const nextCursor = start >= 0 && start + limit < filtered.length && last
    ? encodeDynamicCursor({ v: JSON.stringify([last.order.deadline, last.order.no]), id: last.lineId, t: "s" })
    : null;
  const data: OpsList = { items: page, nextCursor, summary: summarize(filtered), warnings, guncellendi: now.toISOString(), columns: { ...vis } };
  return { success: true, data, ...(warnings.length > 0 ? { warnings } : {}) };
}

