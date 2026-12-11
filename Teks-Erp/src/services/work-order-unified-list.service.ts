// =============================================================================
// BİRLEŞİK İŞ EMRİ LİSTESİ — `GET /api/is-emirleri` (2026-12-11, D3)
// =============================================================================
// Dört belge (ana iş emri · levent · dokuma · terbiye) tek listede, `createdAt desc, id desc`. Her tablonun
// where'i BİR KEZ kurulur; items, cursor ve özet şeridi aynı where'den okunur (süzme sunucuda).
// TUMU: plana ait alt belge ayrı satır olmaz (`planId: null`), PLAN satırının `children`ında gelir.
// Ana iş emri durumu türetilmiştir — durum süzgeci `planGroupWhere` ile Prisma'ya çevrilir; bellek-içi
// ikizi `derivePlanStatus` (production-plan.helper). İkisi aynı kuralı söyler, bekçi sayıları eşler.
// =============================================================================
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { factoryDayEndOfKey, factoryDayStartOfKey } from "../constants/time";
import { STATUS_GROUP_MEMBERS, type StatusGroup } from "./helpers/production-plan.helper";
import {
  BEAM_ROW_SELECT, PLAN_ROW_SELECT, WEAVING_ROW_SELECT, WORK_ROW_SELECT, beamRow, planRow, weavingRow, workRow, type UnifiedRow,
} from "./helpers/unified-work-order-rows.helper";

export const UNIFIED_TABS = ["TUMU", "ANA", "DEVERE", "DOKUMA", "TERBIYE"] as const;
export const UNIFIED_STATES = ["ACIK", "KAPALI", "TUMU"] as const;
export interface UnifiedListParams {
  tur: (typeof UNIFIED_TABS)[number];
  q?: string;
  durum: (typeof UNIFIED_STATES)[number];
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
  /** Okuma izni olan türler (route çözer); izinsiz tür TUMU'de listelenmez. Verilmezse hepsi. */
  readable?: { beam: boolean; weaving: boolean; work: boolean };
}
export interface UnifiedSummary { toplam: number; planlandi: number; uretimde: number; bitti: number; iptal: number }

const GROUPS_BY_STATE: Record<UnifiedListParams["durum"], StatusGroup[]> = {
  ACIK: ["PLANNED", "IN_PROGRESS"],
  KAPALI: ["DONE", "CANCELLED"],
  TUMU: ["PLANNED", "IN_PROGRESS", "DONE", "CANCELLED"],
};
const ALL_GROUPS: StatusGroup[] = ["PLANNED", "IN_PROGRESS", "DONE", "CANCELLED"];
const members = (groups: StatusGroup[]) => ({
  beam: groups.flatMap((g) => STATUS_GROUP_MEMBERS[g].beam),
  weaving: groups.flatMap((g) => STATUS_GROUP_MEMBERS[g].weaving),
  work: groups.flatMap((g) => STATUS_GROUP_MEMBERS[g].work),
});

/** "Bu grupta en az bir alt belgesi var" — ana iş emrinin üç ilişkisi üzerinden. */
function hasChildIn(groups: StatusGroup[]): Prisma.ProductionPlanWhereInput {
  const m = members(groups);
  return { OR: [{ warpBeams: { some: { status: { in: m.beam } } } }, { weavingOrders: { some: { status: { in: m.weaving } } } }, { workOrders: { some: { status: { in: m.work } } } }] };
}
function noChildIn(groups: StatusGroup[]): Prisma.ProductionPlanWhereInput {
  const m = members(groups);
  return { AND: [{ warpBeams: { none: { status: { in: m.beam } } } }, { weavingOrders: { none: { status: { in: m.weaving } } } }, { workOrders: { none: { status: { in: m.work } } } }] };
}

/** `derivePlanStatus`in Prisma ikizi: açık = PLANNED|IN_PROGRESS, başlamış = IN_PROGRESS|DONE. */
export function planGroupWhere(g: StatusGroup): Prisma.ProductionPlanWhereInput {
  const open: StatusGroup[] = ["PLANNED", "IN_PROGRESS"];
  const started: StatusGroup[] = ["IN_PROGRESS", "DONE"];
  if (g === "CANCELLED") return { OR: [{ cancelledAt: { not: null } }, { AND: [noChildIn(open), noChildIn(["DONE"])] }] };
  const alive: Prisma.ProductionPlanWhereInput = { cancelledAt: null };
  if (g === "DONE") return { AND: [alive, noChildIn(open), hasChildIn(["DONE"])] };
  if (g === "IN_PROGRESS") return { AND: [alive, hasChildIn(open), hasChildIn(started)] };
  return { AND: [alive, hasChildIn(open), noChildIn(started)] };
}

function dateRange(p: UnifiedListParams): { gte?: Date; lte?: Date } | undefined {
  const key = /^\d{4}-\d{2}-\d{2}$/;
  if ((p.from && !key.test(p.from)) || (p.to && !key.test(p.to))) throw AppError.badRequest("Tarih YYYY-AA-GG biçiminde olmalı.");
  if (!p.from && !p.to) return undefined;
  return { ...(p.from ? { gte: factoryDayStartOfKey(p.from) } : {}), ...(p.to ? { lte: factoryDayEndOfKey(p.to) } : {}) };
}

interface TableWheres {
  plan: Prisma.ProductionPlanWhereInput | null;
  beam: Prisma.WarpBeamWhereInput | null;
  weaving: Prisma.WeavingOrderWhereInput | null;
  work: Prisma.WorkOrderWhereInput | null;
}

/** Durum grubu hariç ortak süzgeç (sekme + arama + tarih). Özet grup başına bunun üstüne grup koşulunu ekler. */
function baseWheres(p: UnifiedListParams): TableWheres {
  const createdAt = dateRange(p);
  const q = p.q?.trim();
  const ci = (v: string) => ({ contains: v, mode: "insensitive" as const });
  const tumu = p.tur === "TUMU";
  const loose = tumu ? { planId: null } : {};
  const r = p.readable ?? { beam: true, weaving: true, work: true };
  const can = { DEVERE: r.beam, DOKUMA: r.weaving, TERBIYE: r.work, ANA: true, TUMU: true };
  const on = (tab: UnifiedListParams["tur"]) => (tumu || p.tur === tab) && can[tab];
  return {
    plan: on("ANA") ? { ...(createdAt ? { createdAt } : {}), ...(q ? { OR: [{ planNumber: ci(q) }, { notes: ci(q) }, { weavingOrders: { some: { OR: [{ weavingOrderNumber: ci(q) }, { item: { name: ci(q) } }] } } }, { workOrders: { some: { OR: [{ workOrderNumber: ci(q) }, { targetItem: { name: ci(q) } }, { customer: { name: ci(q) } }] } } }, { warpBeams: { some: { beamNo: ci(q) } } }] } : {}) } : null,
    beam: on("DEVERE") ? { ...loose, ...(createdAt ? { createdAt } : {}), ...(q ? { OR: [{ beamNo: ci(q) }, { warpSpec: { OR: [{ code: ci(q) }, { name: ci(q) }] } }, { plan: { planNumber: ci(q) } }] } : {}) } : null,
    weaving: on("DOKUMA") ? { ...loose, ...(createdAt ? { createdAt } : {}), ...(q ? { OR: [{ weavingOrderNumber: ci(q) }, { item: { name: ci(q) } }, { plan: { planNumber: ci(q) } }] } : {}) } : null,
    work: on("TERBIYE") ? { ...loose, isActive: true, ...(createdAt ? { createdAt } : {}), ...(q ? { OR: [{ workOrderNumber: ci(q) }, { targetItem: { name: ci(q) } }, { customer: { name: ci(q) } }, { plan: { planNumber: ci(q) } }] } : {}) } : null,
  };
}

/** Taban where'e grup kümesi eklenir — liste ve özet AYNI fonksiyondan. */
function withGroups(b: TableWheres, groups: StatusGroup[]): TableWheres {
  const m = members(groups);
  return {
    plan: b.plan && { AND: [b.plan, { OR: groups.map(planGroupWhere) }] },
    beam: b.beam && { AND: [b.beam, { status: { in: m.beam } }] },
    weaving: b.weaving && { AND: [b.weaving, { status: { in: m.weaving } }] },
    work: b.work && { AND: [b.work, { status: { in: m.work } }] },
  };
}

interface Cursor { c: Date; i: string }
function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { c?: string; i?: string };
    const c = new Date(String(o.c));
    if (Number.isNaN(c.getTime()) || typeof o.i !== "string" || !/^[0-9a-f-]{36}$/.test(o.i)) throw new Error("bad");
    return { c, i: o.i };
  } catch {
    throw AppError.badRequest("Geçersiz sayfa imleci.", { code: "INVALID_CURSOR" });
  }
}
const encodeCursor = (r: UnifiedRow) => Buffer.from(JSON.stringify({ c: r.createdAt, i: r.id }), "utf8").toString("base64url");
const after = (cur: Cursor | null) => (cur ? { OR: [{ createdAt: { lt: cur.c } }, { createdAt: cur.c, id: { lt: cur.i } }] } : {});
const ORDER = [{ createdAt: "desc" as const }, { id: "desc" as const }];

async function countGroup(w: TableWheres): Promise<number> {
  let n = 0;
  if (w.plan) n += await prisma.productionPlan.count({ where: w.plan });
  if (w.beam) n += await prisma.warpBeam.count({ where: w.beam });
  if (w.weaving) n += await prisma.weavingOrder.count({ where: w.weaving });
  if (w.work) n += await prisma.workOrder.count({ where: w.work });
  return n;
}

export async function listUnifiedWorkOrders(p: UnifiedListParams): Promise<{ success: true; data: { items: UnifiedRow[]; nextCursor: string | null; summary: UnifiedSummary } }> {
  const limit = Math.min(Math.max(1, p.limit ?? 50), 100);
  const base = baseWheres(p);
  const selected = GROUPS_BY_STATE[p.durum];
  const w = withGroups(base, selected);
  const cur = decodeCursor(p.cursor);
  const page = { orderBy: ORDER, take: limit + 1 };
  const rows: UnifiedRow[] = [];
  if (w.plan) rows.push(...(await prisma.productionPlan.findMany({ where: { AND: [w.plan, after(cur)] }, select: PLAN_ROW_SELECT, ...page })).map(planRow));
  if (w.beam) rows.push(...(await prisma.warpBeam.findMany({ where: { AND: [w.beam, after(cur)] }, select: BEAM_ROW_SELECT, ...page })).map(beamRow));
  if (w.weaving) rows.push(...(await prisma.weavingOrder.findMany({ where: { AND: [w.weaving, after(cur)] }, select: WEAVING_ROW_SELECT, ...page })).map(weavingRow));
  if (w.work) rows.push(...(await prisma.workOrder.findMany({ where: { AND: [w.work, after(cur)] }, select: WORK_ROW_SELECT, ...page })).map(workRow));
  // uuid sırası PG'de bayt sırasıdır = küçük harf hex dizgesi sırası; birleştirme DB sırasıyla birebir.
  rows.sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  const items = rows.slice(0, limit);
  const counts: Record<StatusGroup, number> = { PLANNED: 0, IN_PROGRESS: 0, DONE: 0, CANCELLED: 0 };
  for (const g of ALL_GROUPS) if (selected.includes(g)) counts[g] = await countGroup(withGroups(base, [g]));
  const summary: UnifiedSummary = {
    toplam: counts.PLANNED + counts.IN_PROGRESS + counts.DONE + counts.CANCELLED,
    planlandi: counts.PLANNED, uretimde: counts.IN_PROGRESS, bitti: counts.DONE, iptal: counts.CANCELLED,
  };
  return { success: true, data: { items, nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1]) : null, summary } };
}
