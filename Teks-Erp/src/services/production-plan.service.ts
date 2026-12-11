// =============================================================================
// ANA İŞ EMRİ — zincir oluşturma (önizleme + oluştur) ve detay (2026-12-11)
// =============================================================================
// Alt belgeler AYRI kalır ve YALNIZ mevcut çekirdeklerle doğar (levent `insertWarpBeamTx`, dokuma
// `insertWeavingOrderTx`, terbiye `insertPreparedTx` → `createWorkOrderTx`); ikinci yaratma yolu yazılmaz.
// Tek tx; kilit sırası istek token kilidi (İLK ifade) → ana iş emri no → dokuma no → levent no (uzaylar period-guard envanterinde).
// Alt token'lar istek token'ından uuidv5 (üretim önerisi emsali); replay ana iş emrinin token'ından dört durumlu.
// Durum SAKLANMAZ — `production-plan.helper` türetir. İptal: `production-plan-cancel.service`.
// =============================================================================
import { randomUUID } from "node:crypto";
import { v5 as uuidv5 } from "uuid";
import { Prisma, WarpBeamOrigin } from "@prisma/client";
import { IS_EMRI_UST, TERIM } from "../constants/terim";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { ApiResponse } from "../types/api.types";
import { withBarcodeRetry } from "../utils/barcode-retry";
import { p2002OnField } from "../utils/p2002";
import { AuditService } from "./audit.service";
import { tokenReplay } from "./helpers/token-replay.helper";
import { qtyText } from "./helpers/qty-text.helper";
import { nextPlanNumberTx } from "./helpers/production-plan.helper";
import { assertWeavingOrderLinkableTx } from "./helpers/production-chain-gates.helper";
import { auditWeavingOrderCreate, insertWeavingOrderTx, prepareWeavingOrderCreate, type WeavingOrderCreateInput } from "./weaving-order.service";
import { finishWarpBeamCreate, insertWarpBeamTx, prepareWarpBeamCreate, type PreparedWarpBeam, type WarpBeamCreateInput } from "./warp-beam.service";
import { WorkOrderService, type WorkOrderCreateInput } from "./workorder.service";
import { readDevereEnabled, readDokumaEnabled, readProductionEnabled, readWorkOrderChainEnabled, SETTING_KEYS } from "./system-setting.service";
import { licenseModuleError } from "../lib/license/module-ceiling";
import { settingRowPath } from "../constants/panel-ayar-yolu";

export const PLAN_TABLE = "PRODUCTION_PLAN";
const workOrderService = new WorkOrderService();
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 } as const;

export interface PlanWarpingInput {
  warpSpecId: string; beamCount: number; plannedLengthM: number | string; originKind: WarpBeamOrigin;
  subcontractorId?: string | null; supplierId?: string | null; notes?: string | null;
}
export type PlanWeavingInput = Omit<WeavingOrderCreateInput, "clientToken" | "orderLines" | "planId">;
export type PlanFinishingInput = Omit<WorkOrderCreateInput, "clientToken" | "orderLineAllocations" | "orderLineIds" | "planId" | "weavingOrderId">;

export interface PlanCreateInput {
  clientToken: string;
  notes?: string | null;
  orderLines?: Array<{ orderLineId: string; allocatedM?: number | null }>;
  warping?: PlanWarpingInput;
  weaving?: PlanWeavingInput;
  finishing?: PlanFinishingInput;
}

/** Route'un izin kataloğundan çözdüğü yazma erişimi (servis izin okumaz). */
export interface PlanAccess { writeWarpBeam: boolean; writeWeaving: boolean; writeWorkOrder: boolean }

export type PlanStage = "WARPING" | "WEAVING" | "FINISHING";
export interface PlanCreateResult {
  plan: { id: string; planNumber: string };
  warpBeams: Array<{ id: string; beamNo: string }>;
  weavingOrder: { id: string; weavingOrderNumber: string } | null;
  workOrder: { id: string; workOrderNumber: string } | null;
  warnings: string[];
}

export function planStages(input: Pick<PlanCreateInput, "warping" | "weaving" | "finishing">): PlanStage[] {
  return [input.warping && "WARPING", input.weaving && "WEAVING", input.finishing && "FINISHING"].filter(Boolean) as PlanStage[];
}

function moduleClosed(key: string, label: string, modul: string): AppError {
  return licenseModuleError(key, label) ?? AppError.forbidden(`${label} modülü bu kurulumda kapalı.`, { code: "MODULE_DISABLED", modul });
}

/** Şekil + ayar + modül + izin kapıları — önizleme ve oluştur AYNI sırayla koşar. */
async function assertPlanAllowed(input: PlanCreateInput, access: PlanAccess): Promise<PlanStage[]> {
  const stages = planStages(input);
  if (stages.length === 0) throw AppError.badRequest("En az bir aşama seçin (devere, dokuma ya da terbiye).", { code: "PLAN_NO_STAGE" });
  if (input.warping && input.finishing && !input.weaving) {
    throw AppError.badRequest("Aşamalar bitişik olmalı: devereden terbiyeye dokuma olmadan geçilemez.", { code: "PLAN_STAGES_NOT_CONTIGUOUS" });
  }
  if (stages.length > 1 && !(await readWorkOrderChainEnabled())) {
    throw AppError.badRequest(`Birden çok aşamalı ${IS_EMRI_UST.ana.tekilKucuk} bu kurulumda kapalı (${settingRowPath("workOrderChainEnabled")}).`, { code: "PLAN_CHAIN_DISABLED" });
  }
  if (input.warping && !(await readDevereEnabled())) throw moduleClosed(SETTING_KEYS.DEVERE_ENABLED, "Devere", "devere");
  if (input.weaving && !(await readDokumaEnabled())) throw moduleClosed(SETTING_KEYS.DOKUMA_ENABLED, "Dokuma", "dokuma");
  if (input.finishing && !(await readProductionEnabled())) throw moduleClosed(SETTING_KEYS.PRODUCTION_ENABLED, "Üretim", "production");
  const denied = (required: string) => AppError.forbidden("Bu aşamayı oluşturma yetkiniz yok.", { code: "PERMISSION_DENIED", required });
  if (input.warping && !access.writeWarpBeam) throw denied("warpbeam:write");
  if (input.weaving && !access.writeWeaving) throw denied("weavingorder:write");
  if (input.finishing && !access.writeWorkOrder) throw denied("workorder:write");
  return stages;
}

/** Devere + dokumada çözgü kartı TEK: dokumada boşsa devereninki yazılır, farklıysa 400. */
function resolveWeavingWarpSpec(input: PlanCreateInput): PlanWeavingInput | undefined {
  const { warping, weaving } = input;
  if (!weaving || !warping) return weaving;
  if (weaving.warpSpecId && weaving.warpSpecId !== warping.warpSpecId) {
    throw AppError.badRequest("Devere leventlerinin çözgü kartı dokuma iş emrininkiyle aynı olmalı.", { code: "PLAN_WARP_SPEC_MISMATCH" });
  }
  return { ...weaving, warpSpecId: warping.warpSpecId };
}

interface PreparedPlan {
  planId: string;
  stages: PlanStage[];
  weaving: { input: WeavingOrderCreateInput; prep: Awaited<ReturnType<typeof prepareWeavingOrderCreate>> } | null;
  beams: Array<{ input: WarpBeamCreateInput; prep: PreparedWarpBeam }>;
  workOrder: { prep: Awaited<ReturnType<WorkOrderService["prepareCreate"]>> } | null;
}

/** Tx ÖNCESİ: alt girdiler kurulur ve her çekirdeğin kendi `prepare*` doğrulaması koşar (yazmaz). */
async function preparePlan(input: PlanCreateInput, access: PlanAccess): Promise<PreparedPlan> {
  const stages = await assertPlanAllowed(input, access);
  const planId = randomUUID();
  const token = input.clientToken;
  const lines = input.orderLines ?? [];
  const weaving = resolveWeavingWarpSpec(input);
  const out: PreparedPlan = { planId, stages, weaving: null, beams: [], workOrder: null };
  if (weaving) {
    const w: WeavingOrderCreateInput = { ...weaving, orderLines: lines.map((l) => ({ orderLineId: l.orderLineId, allocatedM: l.allocatedM ?? null })), clientToken: uuidv5("PLAN|WEAVING", token), planId };
    out.weaving = { input: w, prep: await prepareWeavingOrderCreate(w) };
  }
  const wr = input.warping;
  for (let i = 0; wr && i < wr.beamCount; i++) {
    const b: WarpBeamCreateInput = {
      warpSpecId: wr.warpSpecId, plannedLengthM: wr.plannedLengthM, originKind: wr.originKind, subcontractorId: wr.subcontractorId ?? null,
      supplierId: wr.supplierId ?? null, notes: wr.notes ?? null, clientToken: uuidv5(`PLAN|WARPING|${i}`, token), planId,
    };
    // Dokuma işi aynı tx'te doğar; bağ kapısı (`assertWeavingOrderLinkableTx`) tx içinde koşar.
    out.beams.push({ input: b, prep: await prepareWarpBeamCreate(b, { linkChecked: true }) });
  }
  if (input.finishing) {
    const d: WorkOrderCreateInput = {
      ...input.finishing, planId, clientToken: uuidv5("PLAN|FINISHING", token),
      ...(lines.length > 0 ? { orderLineAllocations: lines.map((l) => ({ orderLineId: l.orderLineId, allocatedQty: l.allocatedM ?? 0 })) } : {}),
    };
    out.workOrder = { prep: await workOrderService.prepareCreate(d) };
  }
  return out;
}

const PLAN_REPLAY_SELECT = {
  id: true, planNumber: true, cancelledAt: true,
  warpBeams: { select: { id: true, beamNo: true, warpSpecId: true }, orderBy: { beamNo: "asc" } },
  weavingOrders: { select: { id: true, weavingOrderNumber: true, itemId: true } },
  workOrders: { select: { id: true, workOrderNumber: true } },
} satisfies Prisma.ProductionPlanSelect;
type PlanReplayRow = Prisma.ProductionPlanGetPayload<{ select: typeof PLAN_REPLAY_SELECT }>;

function toResult(p: PlanReplayRow, warnings: string[] = []): PlanCreateResult {
  const w = p.weavingOrders[0] ?? null;
  const wo = p.workOrders[0] ?? null;
  return {
    plan: { id: p.id, planNumber: p.planNumber },
    warpBeams: p.warpBeams.map((b) => ({ id: b.id, beamNo: b.beamNo })),
    weavingOrder: w ? { id: w.id, weavingOrderNumber: w.weavingOrderNumber } : null,
    workOrder: wo ? { id: wo.id, workOrderNumber: wo.workOrderNumber } : null,
    warnings,
  };
}

/** Replay kimliği: aşama kümesi + levent sayısı + kumaş + çözgü kartı. İptal edilmiş ana iş emri → 409. */
function planReplay(input: PlanCreateInput) {
  return tokenReplay<PlanReplayRow, ApiResponse<PlanCreateResult> & { idempotentReplay?: boolean }>({
    find: (db, clientToken) => db.productionPlan.findUnique({ where: { clientToken }, select: PLAN_REPLAY_SELECT }),
    alive: (p) => {
      if (p.cancelledAt) throw AppError.conflict(`${p.planNumber} oluşturulup iptal edilmiş — yeniden açmak için formu yeniden açın.`, { code: "PLAN_CANCELLED" });
    },
    identity: (p) => [
      { ad: "stages", mevcut: [p.warpBeams.length > 0 && "WARPING", p.weavingOrders.length > 0 && "WEAVING", p.workOrders.length > 0 && "FINISHING"].filter(Boolean).join(","), gelen: planStages(input).join(",") },
      { ad: "beamCount", mevcut: p.warpBeams.length, gelen: input.warping?.beamCount ?? 0 },
      { ad: "weavingItemId", mevcut: p.weavingOrders[0]?.itemId ?? null, gelen: input.weaving?.itemId ?? null },
    ],
    collision: `Bu istek anahtarı başka bir ${IS_EMRI_UST.ana.cekimKucuk.vasita} kullanılmış — formu yenileyip yeniden deneyin.`,
    collisionEk: (p) => ({ planNumber: p.planNumber }),
    respond: (p) => ({ success: true, data: toResult(p), message: `${p.planNumber} zaten oluşturulmuş`, idempotentReplay: true }),
  });
}

interface CreatedPlan {
  plan: { id: string; planNumber: string };
  weaving: Extract<Awaited<ReturnType<typeof insertWeavingOrderTx>>, { fresh: true }>["row"] | null;
  beams: Array<{ row: Awaited<ReturnType<typeof insertWarpBeamTx>>; prep: PreparedWarpBeam }>;
  workOrder: Awaited<ReturnType<WorkOrderService["insertPreparedTx"]>> | null;
}

async function insertPlanTx(tx: Prisma.TransactionClient, input: PlanCreateInput, pp: PreparedPlan, userId?: string): Promise<CreatedPlan> {
  const planNumber = await nextPlanNumberTx(tx, new Date());
  await tx.productionPlan.create({ data: { id: pp.planId, planNumber, clientToken: input.clientToken, notes: input.notes?.trim() || null, createdById: userId ?? null, updatedById: userId ?? null } });
  const out: CreatedPlan = { plan: { id: pp.planId, planNumber }, weaving: null, beams: [], workOrder: null };
  if (pp.weaving) {
    const w = await insertWeavingOrderTx(tx, pp.weaving.input, pp.weaving.prep, userId);
    // Alt token ana token'dan türer; ana token'ı taze bulan tx'te alt kayıt var olamaz — varsa çakışmadır.
    if (!w.fresh) throw AppError.conflict("Dokuma iş emri bu istek anahtarıyla zaten var — formu yenileyin.", { code: "CLIENT_TOKEN_COLLISION" });
    out.weaving = w.row;
  }
  const weavingOrderId = out.weaving?.id ?? null;
  // Levent → dokuma bağ kapısı (açık + İÇERİDE dokuma) — mevcut kural, tx içinde taze iş üzerinde.
  if (weavingOrderId && pp.beams.length > 0) await assertWeavingOrderLinkableTx(tx, weavingOrderId);
  for (const b of pp.beams) {
    const prep = { ...b.prep, weavingOrderId };
    out.beams.push({ row: await insertWarpBeamTx(tx, b.input, prep, userId), prep });
  }
  if (pp.workOrder) {
    pp.workOrder.prep.data.weavingOrderId = weavingOrderId;
    out.workOrder = await workOrderService.insertPreparedTx(tx, pp.workOrder.prep, userId, tx);
  }
  return out;
}

export async function previewProductionPlan(input: PlanCreateInput, access: PlanAccess): Promise<ApiResponse<{ stages: Array<{ stage: PlanStage; summary: string }>; warnings: string[] }>> {
  const pp = await preparePlan(input, access);
  const stages: Array<{ stage: PlanStage; summary: string }> = [];
  const warnings: string[] = pp.beams[0]?.prep.warnings ?? [];
  if (input.warping) stages.push({ stage: "WARPING", summary: `${input.warping.beamCount} levent × ${qtyText(input.warping.plannedLengthM)} m planlanır${pp.weaving ? " (dokuma iş emrine ayrılır)" : " (stoğa)"}` });
  if (pp.weaving) {
    const item = await prisma.item.findUnique({ where: { id: pp.weaving.input.itemId }, select: { name: true } });
    const m = pp.weaving.prep.fields.plannedM;
    stages.push({ stage: "WEAVING", summary: `Dokuma iş emri: ${item?.name ?? "—"}${m ? `, ${qtyText(m)} m` : ""}${pp.weaving.input.executionKind === "SUBCONTRACTED" ? " (fasonda)" : ""}` });
  }
  if (pp.workOrder) {
    const p = pp.workOrder.prep;
    stages.push({ stage: "FINISHING", summary: `${TERIM.terbiyeIsEmri.cumleBasi.yalin}: ${p.finalSteps.length} adımlı rota${pp.weaving ? ", girdi bu dokumanın ham kumaşı" : ""}` });
    warnings.push(...p.routeWarnings);
  }
  return { success: true, data: { stages, warnings } };
}

export async function createProductionPlan(input: PlanCreateInput, access: PlanAccess, userId?: string): Promise<ApiResponse<PlanCreateResult> & { idempotentReplay?: boolean }> {
  const replay = planReplay(input);
  return replay.run(input.clientToken, async () => {
    const pp = await preparePlan(input, access);
    const outcome = await withBarcodeRetry(
      () => prisma.$transaction(async (tx) => {
        const prior = await replay.inTx(tx, input.clientToken);
        if (prior) return { prior };
        return { created: await insertPlanTx(tx, input, pp, userId) };
      }, TX_OPTIONS),
      undefined,
      (err) => ["planNumber", "weavingOrderNumber", "beamNo", "workOrderNumber"].some((f) => p2002OnField(err, f)),
    );
    if ("prior" in outcome && outcome.prior) return outcome.prior;
    return finishPlanCreate(outcome.created as CreatedPlan, pp, userId);
  });
}

/** Audit tx DIŞINDA: ana iş emri + her alt belgenin kendi çekirdek audit'i. */
async function finishPlanCreate(c: CreatedPlan, pp: PreparedPlan, userId?: string): Promise<ApiResponse<PlanCreateResult>> {
  await AuditService.log({ userId, action: "CREATE", tableName: PLAN_TABLE, recordId: c.plan.id, newData: { planNumber: c.plan.planNumber, stages: pp.stages, beamCount: c.beams.length, weavingOrderId: c.weaving?.id ?? null, workOrderId: c.workOrder?.id ?? null } });
  const warnings: string[] = [];
  if (c.weaving) await auditWeavingOrderCreate(c.weaving, userId);
  for (const b of c.beams) warnings.push(...((await finishWarpBeamCreate(b.row, b.prep, userId)).warnings ?? []));
  if (c.workOrder && pp.workOrder) warnings.push(...((await workOrderService.finishCreate(c.workOrder, pp.workOrder.prep, userId)).warnings ?? []));
  const data: PlanCreateResult = {
    plan: c.plan,
    warpBeams: c.beams.map((b) => ({ id: b.row.id, beamNo: b.row.beamNo })),
    weavingOrder: c.weaving ? { id: c.weaving.id, weavingOrderNumber: c.weaving.weavingOrderNumber } : null,
    workOrder: c.workOrder ? { id: c.workOrder.id, workOrderNumber: c.workOrder.workOrderNumber } : null,
    warnings: [...new Set(warnings)],
  };
  return { success: true, data, message: `${c.plan.planNumber} oluşturuldu`, ...(data.warnings.length > 0 ? { warnings: data.warnings } : {}) };
}
