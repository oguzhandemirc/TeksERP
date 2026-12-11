// =============================================================================
// ANA İŞ EMRİ (ProductionPlan) — numara + TÜRETİLMİŞ durum (tek kaynak, 2026-12-11)
// =============================================================================
// Ana iş emrinin durumu SAKLANMAZ: alt belgelerin (levent · dokuma · terbiye) durum grubundan okunurken
// türetilir. Durum grubu eşlemesi TEK yerde — zincir ucu (`production-plan.service`) ve birleşik liste
// (`work-order-unified-list.service`) aynı fonksiyonları çağırır; ikinci tablo yazılmaz.
// Numara: `AE`+GGAAYY+NNNN, 8029 kod-kapsam kilidi (yeni advisory uzayı YOK) numaradan ÖNCE.
// =============================================================================
import { Prisma, WarpBeamStatus, WeavingOrderStatus, WorkOrderStatus } from "@prisma/client";
import { nextSeriesNo, resolveSeriesFormat, seriesPrefix } from "../number-series.service";
import { lockCodeScopeTx } from "./code-unique.helper";

const PLAN_CODE_SCOPE = "productionPlan";

/** Sıradaki ana iş emri numarası — 8029 kilidi bu fonksiyonun İLK ifadesi (`nextBeamNoTx` emsali, biçim bir kez okunur). */
export async function nextPlanNumberTx(tx: Prisma.TransactionClient, date: Date): Promise<string> {
  const fmt = resolveSeriesFormat("productionPlan");
  await lockCodeScopeTx(tx, PLAN_CODE_SCOPE, seriesPrefix(fmt, date));
  return nextSeriesNo("productionPlan", async (prefix) =>
    tx.productionPlan
      .findMany({ where: { planNumber: { gte: prefix, startsWith: prefix } }, select: { planNumber: true, createdAt: true } })
      .then((rows) => rows.map((r) => ({ code: r.planNumber, createdAt: r.createdAt }))), date, fmt);
}

export type StatusGroup = "PLANNED" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type PlanDerivedStatus = "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

/** Levent: plan (PLANNED) → sarılmış her hâl iş olarak BİTMİŞTİR (devere aşaması); iptal/hurda → iptal. */
export function warpBeamStatusGroup(s: WarpBeamStatus): StatusGroup {
  if (s === WarpBeamStatus.PLANNED) return "PLANNED";
  if (s === WarpBeamStatus.CANCELLED || s === WarpBeamStatus.SCRAPPED) return "CANCELLED";
  return "DONE";
}

export function weavingOrderStatusGroup(s: WeavingOrderStatus): StatusGroup {
  if (s === WeavingOrderStatus.PLANNED) return "PLANNED";
  if (s === WeavingOrderStatus.IN_PROGRESS) return "IN_PROGRESS";
  if (s === WeavingOrderStatus.COMPLETED) return "DONE";
  return "CANCELLED";
}

/** SUPERSEDED (devredildi) malzemesi devam iş emrinde — iş olarak bitmiş sayılır, iptal değil. */
export function workOrderStatusGroup(s: WorkOrderStatus): StatusGroup {
  if (s === WorkOrderStatus.PLANNED) return "PLANNED";
  if (s === WorkOrderStatus.IN_PROGRESS) return "IN_PROGRESS";
  if (s === WorkOrderStatus.CANCELLED) return "CANCELLED";
  return "DONE";
}

/** Grup → alt belge durum kümeleri (birleşik listenin SQL/Prisma süzgeci bu tablodan; yukarıdaki eşlemenin ikizi). */
export const STATUS_GROUP_MEMBERS: Readonly<Record<StatusGroup, { beam: WarpBeamStatus[]; weaving: WeavingOrderStatus[]; work: WorkOrderStatus[] }>> = (() => {
  const out = {} as Record<StatusGroup, { beam: WarpBeamStatus[]; weaving: WeavingOrderStatus[]; work: WorkOrderStatus[] }>;
  for (const g of ["PLANNED", "IN_PROGRESS", "DONE", "CANCELLED"] as StatusGroup[]) {
    out[g] = {
      beam: Object.values(WarpBeamStatus).filter((s) => warpBeamStatusGroup(s) === g),
      weaving: Object.values(WeavingOrderStatus).filter((s) => weavingOrderStatusGroup(s) === g),
      work: Object.values(WorkOrderStatus).filter((s) => workOrderStatusGroup(s) === g),
    };
  }
  return out;
})();

/**
 * Ana iş emri durumu (okurken): iptal damgası ya da hiç canlı alt yok → CANCELLED; hepsi bitmiş/iptal (en az
 * biri bitmiş) → COMPLETED; herhangi biri başlamış (devam/bitmiş) → IN_PROGRESS; yoksa PLANNED.
 */
export function derivePlanStatus(cancelledAt: Date | null, groups: StatusGroup[]): PlanDerivedStatus {
  const live = groups.filter((g) => g !== "CANCELLED");
  if (cancelledAt || live.length === 0) return "CANCELLED";
  if (live.every((g) => g === "DONE")) return "COMPLETED";
  if (live.some((g) => g === "IN_PROGRESS" || g === "DONE")) return "IN_PROGRESS";
  return "PLANNED";
}

/** Türetilmiş plan durumu → liste satırının durum grubu. */
export function planStatusGroup(s: PlanDerivedStatus): StatusGroup {
  return s === "COMPLETED" ? "DONE" : s;
}
