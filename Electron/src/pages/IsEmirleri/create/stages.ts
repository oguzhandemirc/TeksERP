// =============================================================================
// İŞ EMRİ OLUŞTUR — saf kurallar: Nereden → Nereye aralığı, zincir kilidi, gönderim yolu, plan gövdesi
// =============================================================================
// Tek aşama Dokuma/Terbiye BUGÜNKÜ uçlara gider (gövde bugünkü formdan, bayt-eşit); yalnız Devere ya da çok aşama
// `POST /api/production-plans` (önce preview). Ayar `isEmri.zincir` kapalıyken aralık tek aşamaya kilitlenir.
// =============================================================================
import { buildPayload } from "@/pages/Operations/WeavingOrders/useWeavingOrderMutations";
import type { WeavingOrderFormValues } from "@/pages/Operations/WeavingOrders/schema";
import { plannedToIso } from "@/pages/Operations/WeavingOrders/types";
import type { FinishingStageBody, PlanBody, PlanStage, WarpingStageBody, WeavingStageBody } from "../types";

export const STAGE_ORDER: readonly PlanStage[] = ["WARPING", "WEAVING", "FINISHING"];

/** Bitişik aralık (sözleşme: aşamalar bitişik); ters seçimde boş. */
export function stageRange(from: PlanStage, to: PlanStage): PlanStage[] {
  const a = STAGE_ORDER.indexOf(from);
  const b = STAGE_ORDER.indexOf(to);
  return b < a ? [] : STAGE_ORDER.slice(a, b + 1);
}

/** Zincir kapalıyken "Nereye" = "Nereden" (tek aşama). */
export function effectiveTo(from: PlanStage, to: PlanStage, chainEnabled: boolean): PlanStage {
  if (!chainEnabled) return from;
  return STAGE_ORDER.indexOf(to) < STAGE_ORDER.indexOf(from) ? from : to;
}

export type SubmitMode = "WEAVING_ORDER" | "WORK_ORDER" | "PLAN";

/** Tek aşama dokuma/terbiye bugünkü uç; devere (tek başına da) ve her çok aşama Ana iş emri ucu. */
export function submitMode(stages: readonly PlanStage[]): SubmitMode {
  if (stages.length === 1 && stages[0] === "WEAVING") return "WEAVING_ORDER";
  if (stages.length === 1 && stages[0] === "FINISHING") return "WORK_ORDER";
  return "PLAN";
}

export interface WarpingValues {
  warpSpecId: string;
  beamCount: string;
  plannedLengthM: string;
  originKind: "IN_HOUSE" | "SUBCONTRACT";
  subcontractorId: string;
  notes: string;
}

export const WARPING_DEFAULTS: WarpingValues = { warpSpecId: "", beamCount: "1", plannedLengthM: "", originKind: "IN_HOUSE", subcontractorId: "", notes: "" };

export interface FinishingValues {
  targetItemId: string;
  targetColorId: string;
  routeTemplateId: string;
  targetQuantity: string;
  plannedEndDate: string;
  executionKind: "IN_HOUSE" | "SUBCONTRACTED";
  subcontractorId: string;
}

export const FINISHING_DEFAULTS: FinishingValues = {
  targetItemId: "", targetColorId: "", routeTemplateId: "", targetQuantity: "", plannedEndDate: "", executionKind: "IN_HOUSE", subcontractorId: "",
};

/** Bölüm başına eksik alan iletileri (boş dizi = tamam). */
export function warpingErrors(v: WarpingValues): string[] {
  const e: string[] = [];
  if (!v.warpSpecId) e.push("Devere: çözgü kartı seçilmeli");
  const n = Number(v.beamCount);
  if (!Number.isInteger(n) || n < 1 || n > 50) e.push("Devere: levent adedi 1–50 arası olmalı");
  if (!(Number(v.plannedLengthM) > 0)) e.push("Devere: levent boyu (m) sıfırdan büyük olmalı");
  if (v.originKind === "SUBCONTRACT" && !v.subcontractorId) e.push("Devere: fasonda sarılacaksa fasoncu seçilmeli");
  return e;
}

export function finishingErrors(v: FinishingValues): string[] {
  const e: string[] = [];
  if (!v.routeTemplateId) e.push("Terbiye: rota seçilmeli");
  if (v.targetQuantity.trim() !== "" && !(Number(v.targetQuantity) > 0)) e.push("Terbiye: hedef metre sıfırdan büyük olmalı");
  if (v.executionKind === "SUBCONTRACTED" && !v.subcontractorId) e.push("Terbiye: fasonda yapılacaksa fasoncu seçilmeli");
  return e;
}

export function warpingBody(v: WarpingValues): WarpingStageBody {
  return {
    warpSpecId: v.warpSpecId,
    beamCount: Number(v.beamCount),
    plannedLengthM: Number(v.plannedLengthM),
    originKind: v.originKind,
    subcontractorId: v.originKind === "SUBCONTRACT" ? v.subcontractorId || null : null,
    notes: v.notes.trim() || null,
  };
}

/** Dokuma aşaması = bugünkü form gövdesi eksi `orderLines` (plan gövdesine bir kez çıkar). */
export function weavingBody(v: WeavingOrderFormValues): { weaving: WeavingStageBody; orderLines: NonNullable<PlanBody["orderLines"]> } {
  const { orderLines, ...weaving } = buildPayload(v);
  return { weaving: weaving as WeavingStageBody, orderLines: orderLines ?? [] };
}

/** Terbiye aşaması; "Fasonda" seçilince rotanın HER adımına aynı fasoncu planlanır (adım bazlı ayar detayda). */
export function finishingBody(v: FinishingValues, routeStepSequences: readonly number[], hasOrderLines: boolean): FinishingStageBody {
  const qty = v.targetQuantity.trim();
  const body: FinishingStageBody = {
    type: hasOrderLines ? "ORDER_PRODUCTION" : "STOCK_PRODUCTION",
    routeTemplateId: v.routeTemplateId,
    targetItemId: v.targetItemId || null,
    targetColorId: v.targetColorId || null,
    targetQuantity: qty === "" ? null : Number(qty),
    plannedEndDate: plannedToIso(v.plannedEndDate),
  };
  if (v.executionKind === "SUBCONTRACTED" && v.subcontractorId) {
    body.stepPlanning = routeStepSequences.map((sequence) => ({ sequence, plannedSubcontractorId: v.subcontractorId }));
  }
  return body;
}

export interface PlanInput {
  clientToken: string;
  stages: readonly PlanStage[];
  notes: string;
  warping: WarpingValues;
  weaving: WeavingOrderFormValues;
  finishing: FinishingValues;
  routeStepSequences: readonly number[];
}

/** Ana iş emri gövdesi: yalnız seçili aşamalar; sipariş kalemleri bir kez (dokumadan). */
export function buildPlanBody(i: PlanInput): PlanBody {
  const body: PlanBody = { clientToken: i.clientToken };
  if (i.notes.trim()) body.notes = i.notes.trim();
  let lines: NonNullable<PlanBody["orderLines"]> = [];
  if (i.stages.includes("WARPING")) body.warping = warpingBody(i.warping);
  if (i.stages.includes("WEAVING")) {
    const w = weavingBody(i.weaving);
    body.weaving = w.weaving;
    lines = w.orderLines;
  }
  if (lines.length > 0) body.orderLines = lines;
  if (i.stages.includes("FINISHING")) body.finishing = finishingBody(i.finishing, i.routeStepSequences, lines.length > 0);
  return body;
}
