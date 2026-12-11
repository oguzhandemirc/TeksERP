// =============================================================================
// BİRLEŞİK İŞ EMRİ SATIRI (Row) — seçimler + satır kurucular (2026-12-11)
// =============================================================================
// Birleşik liste (`GET /api/is-emirleri`) ve ana iş emri detayı/iptal önizlemesi AYNI satırı çizer;
// satır biçimi ve durum grubu tek yerde. Durum grubu eşlemesi `production-plan.helper`dadır.
// =============================================================================
import { Prisma } from "@prisma/client";
import {
  derivePlanStatus, planStatusGroup, warpBeamStatusGroup, weavingOrderStatusGroup, workOrderStatusGroup, type StatusGroup,
} from "./production-plan.helper";
import { IS_EMRI_UST } from "../../constants/terim";
import { qtyText } from "./qty-text.helper";

export type RowKind = "PLAN" | "WARP_BEAM" | "WEAVING_ORDER" | "WORK_ORDER";
export interface UnifiedRow {
  kind: RowKind;
  id: string;
  number: string;
  title: string;
  status: string;
  statusGroup: StatusGroup;
  customerName: string | null;
  quantityLabel: string | null;
  plannedEndDate: string | null;
  createdAt: string;
  planId: string | null;
  planNumber: string | null;
  children?: UnifiedRow[];
}

const PLAN_REF = { select: { planNumber: true } } as const;

export const BEAM_ROW_SELECT = {
  id: true, beamNo: true, status: true, plannedLengthM: true, createdAt: true, planId: true, plan: PLAN_REF,
  warpSpec: { select: { code: true, name: true } },
} satisfies Prisma.WarpBeamSelect;

export const WEAVING_ROW_SELECT = {
  id: true, weavingOrderNumber: true, status: true, plannedM: true, plannedEndDate: true, createdAt: true, planId: true, plan: PLAN_REF,
  executionKind: true, item: { select: { name: true } },
} satisfies Prisma.WeavingOrderSelect;

export const WORK_ROW_SELECT = {
  id: true, workOrderNumber: true, status: true, targetQuantity: true, plannedEndDate: true, createdAt: true, planId: true, plan: PLAN_REF,
  targetItem: { select: { name: true } }, targetColor: { select: { name: true } }, customer: { select: { name: true } },
} satisfies Prisma.WorkOrderSelect;

export const PLAN_ROW_SELECT = {
  id: true, planNumber: true, notes: true, cancelledAt: true, createdAt: true,
  warpBeams: { select: BEAM_ROW_SELECT, orderBy: { beamNo: "asc" } },
  weavingOrders: { select: WEAVING_ROW_SELECT, orderBy: { createdAt: "asc" } },
  workOrders: { select: WORK_ROW_SELECT, orderBy: { createdAt: "asc" } },
} satisfies Prisma.ProductionPlanSelect;

export type BeamRowData = Prisma.WarpBeamGetPayload<{ select: typeof BEAM_ROW_SELECT }>;
export type WeavingRowData = Prisma.WeavingOrderGetPayload<{ select: typeof WEAVING_ROW_SELECT }>;
export type WorkRowData = Prisma.WorkOrderGetPayload<{ select: typeof WORK_ROW_SELECT }>;
export type PlanRowData = Prisma.ProductionPlanGetPayload<{ select: typeof PLAN_ROW_SELECT }>;

const meters = (v: Prisma.Decimal | null): string | null => (v === null ? null : `${qtyText(v)} m`);
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function beamRow(b: BeamRowData): UnifiedRow {
  return {
    kind: "WARP_BEAM", id: b.id, number: b.beamNo, title: `Levent · ${b.warpSpec.code} ${b.warpSpec.name}`, status: b.status,
    statusGroup: warpBeamStatusGroup(b.status), customerName: null, quantityLabel: meters(b.plannedLengthM), plannedEndDate: null,
    createdAt: b.createdAt.toISOString(), planId: b.planId, planNumber: b.plan?.planNumber ?? null,
  };
}

export function weavingRow(w: WeavingRowData): UnifiedRow {
  return {
    kind: "WEAVING_ORDER", id: w.id, number: w.weavingOrderNumber, title: `Dokuma · ${w.item.name}${w.executionKind === "SUBCONTRACTED" ? " (fason)" : ""}`,
    status: w.status, statusGroup: weavingOrderStatusGroup(w.status), customerName: null, quantityLabel: meters(w.plannedM),
    plannedEndDate: iso(w.plannedEndDate), createdAt: w.createdAt.toISOString(), planId: w.planId, planNumber: w.plan?.planNumber ?? null,
  };
}

export function workRow(o: WorkRowData): UnifiedRow {
  const item = o.targetItem?.name ?? "—";
  return {
    kind: "WORK_ORDER", id: o.id, number: o.workOrderNumber, title: `Terbiye · ${item}${o.targetColor ? ` / ${o.targetColor.name}` : ""}`,
    status: o.status, statusGroup: workOrderStatusGroup(o.status), customerName: o.customer?.name ?? null, quantityLabel: meters(o.targetQuantity),
    plannedEndDate: iso(o.plannedEndDate), createdAt: o.createdAt.toISOString(), planId: o.planId, planNumber: o.plan?.planNumber ?? null,
  };
}

/** Alt belge satırları (devere → dokuma → terbiye sırasıyla). */
export function planChildren(p: PlanRowData): UnifiedRow[] {
  return [...p.warpBeams.map(beamRow), ...p.weavingOrders.map(weavingRow), ...p.workOrders.map(workRow)];
}

export function planRow(p: PlanRowData): UnifiedRow {
  const children = planChildren(p);
  const derived = derivePlanStatus(p.cancelledAt, children.map((c) => c.statusGroup));
  const stageNames = [p.warpBeams.length > 0 && "Devere", p.weavingOrders.length > 0 && "Dokuma", p.workOrders.length > 0 && "Terbiye"].filter(Boolean);
  const item = p.weavingOrders[0]?.item.name ?? p.workOrders[0]?.targetItem?.name ?? null;
  const ends = children.map((c) => c.plannedEndDate).filter((d): d is string => d !== null).sort();
  const parts = [p.warpBeams.length > 0 ? `${p.warpBeams.length} levent` : null, children.find((c) => c.kind !== "WARP_BEAM")?.quantityLabel ?? null].filter(Boolean);
  return {
    kind: "PLAN", id: p.id, number: p.planNumber, title: `${stageNames.join(" → ") || IS_EMRI_UST.ana.cumleBasi.yalin}${item ? ` · ${item}` : ""}`,
    status: derived, statusGroup: planStatusGroup(derived), customerName: p.workOrders.find((o) => o.customer)?.customer?.name ?? null,
    quantityLabel: parts.length > 0 ? parts.join(" · ") : null, plannedEndDate: ends.length > 0 ? ends[ends.length - 1] : null,
    createdAt: p.createdAt.toISOString(), planId: p.id, planNumber: p.planNumber, children,
  };
}
