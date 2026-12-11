// =============================================================================
// ANA İŞ EMRİ — detay (türetilmiş durum) + iptal önizleme/iptal (2026-12-11)
// =============================================================================
// İptal ana iş emrinin kendi yazılan TEK geçişidir. Alt belgeler KENDİ iptal boğazlarından geçer
// (levent taslağı `deleteWarpBeamDraft` — deftere hiç yazmamış taslak; dokuma `cancelWeavingOrder`;
// terbiye `softDelete` + `untouchedOnly`); başlamış alt belge iptal edilmez → 409 + liste. Ana iş emrinin
// `cancelledAt` damgası canlı alt belgesi kalmayınca atomik claim'le (`cancelledAt IS NULL`) yazılır.
// =============================================================================
import { IS_EMRI_UST } from "../constants/terim";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { ApiResponse } from "../types/api.types";
import { AuditService } from "./audit.service";
import { derivePlanStatus, type PlanDerivedStatus } from "./helpers/production-plan.helper";
import { isWorkOrderUntouched } from "./helpers/workorder-locks.helper";
import { PLAN_ROW_SELECT, planChildren, type PlanRowData, type UnifiedRow } from "./helpers/unified-work-order-rows.helper";
import { deleteWarpBeamDraft } from "./warp-beam.service";
import { cancelWeavingOrder } from "./weaving-order.service";
import { WorkOrderService } from "./workorder.service";
import { PLAN_TABLE, type PlanAccess } from "./production-plan.service";

const REQUIRED: Record<UnifiedRow["kind"], { key: keyof PlanAccess; code: string } | null> = {
  WARP_BEAM: { key: "writeWarpBeam", code: "warpbeam:write" }, WEAVING_ORDER: { key: "writeWeaving", code: "weavingorder:write" },
  WORK_ORDER: { key: "writeWorkOrder", code: "workorder:write" }, PLAN: null,
};

/** Aşama başına mevcut yazma izni — iptal edilecek her alt belgenin kendi izni (yeni izin kodu yok). */
function assertCancelAccess(rows: UnifiedRow[], access: PlanAccess): void {
  for (const r of rows) {
    const need = REQUIRED[r.kind];
    if (need && !access[need.key]) throw AppError.forbidden("Bu alt belgeyi iptal etme yetkiniz yok.", { code: "PERMISSION_DENIED", required: need.code });
  }
}

const workOrderService = new WorkOrderService();

async function loadPlan(id: string): Promise<PlanRowData> {
  const p = await prisma.productionPlan.findUnique({ where: { id }, select: PLAN_ROW_SELECT });
  if (!p) throw AppError.notFound(`${IS_EMRI_UST.ana.cumleBasi.yalin} bulunamadı`);
  return p;
}

export interface PlanDetail {
  id: string; planNumber: string; notes: string | null; createdAt: string; derivedStatus: PlanDerivedStatus;
  warpBeams: Array<{ id: string; beamNo: string; status: string; plannedLengthM: number }>;
  weavingOrders: Array<{ id: string; weavingOrderNumber: string; status: string; plannedM: number | null }>;
  workOrders: Array<{ id: string; workOrderNumber: string; status: string; targetQuantity: number | null }>;
}

export async function getProductionPlan(id: string): Promise<ApiResponse<PlanDetail>> {
  const p = await loadPlan(id);
  const n = (v: { toString(): string } | null) => (v === null ? null : Number(v));
  return {
    success: true,
    data: {
      id: p.id, planNumber: p.planNumber, notes: p.notes, createdAt: p.createdAt.toISOString(),
      derivedStatus: derivePlanStatus(p.cancelledAt, planChildren(p).map((c) => c.statusGroup)),
      warpBeams: p.warpBeams.map((b) => ({ id: b.id, beamNo: b.beamNo, status: b.status, plannedLengthM: Number(b.plannedLengthM) })),
      weavingOrders: p.weavingOrders.map((w) => ({ id: w.id, weavingOrderNumber: w.weavingOrderNumber, status: w.status, plannedM: n(w.plannedM) })),
      workOrders: p.workOrders.map((o) => ({ id: o.id, workOrderNumber: o.workOrderNumber, status: o.status, targetQuantity: n(o.targetQuantity) })),
    },
  };
}

/**
 * İptal edilebilir = durum grubu PLANNED (terbiyede ayrıca hiç işlem görmemiş — tablet iptal yüklemi
 * `isWorkOrderUntouched`); başlamış/bitmiş = engel; zaten iptal olan hiçbir kümeye girmez.
 */
async function classify(p: PlanRowData): Promise<{ cancellable: UnifiedRow[]; blocking: UnifiedRow[] }> {
  const cancellable: UnifiedRow[] = [];
  const blocking: UnifiedRow[] = [];
  for (const row of planChildren(p)) {
    if (row.statusGroup === "CANCELLED") continue;
    const ok = row.statusGroup === "PLANNED" && (row.kind !== "WORK_ORDER" || (await isWorkOrderUntouched(prisma, row.id, row.status)));
    (ok ? cancellable : blocking).push(row);
  }
  return { cancellable, blocking };
}

export async function previewCancelProductionPlan(id: string): Promise<ApiResponse<{ cancellable: UnifiedRow[]; blocking: UnifiedRow[] }>> {
  return { success: true, data: await classify(await loadPlan(id)) };
}

/** Alt belgenin KENDİ iptal boğazı — ikinci iptal yolu yazılmaz. */
async function cancelChild(row: UnifiedRow, reason: string, userId?: string): Promise<void> {
  if (row.kind === "WARP_BEAM") await deleteWarpBeamDraft(row.id, userId);
  else if (row.kind === "WEAVING_ORDER") await cancelWeavingOrder(row.id, reason, userId);
  else if (row.kind === "WORK_ORDER") await workOrderService.softDelete(row.id, userId, { reason, untouchedOnly: true });
}

export interface PlanCancelInput { ids?: string[]; reason?: string | null }

export async function cancelProductionPlan(id: string, input: PlanCancelInput, access: PlanAccess, userId?: string): Promise<ApiResponse<{ cancelled: UnifiedRow[]; planCancelled: boolean }>> {
  const p = await loadPlan(id);
  if (p.cancelledAt) throw AppError.conflict(`${p.planNumber} zaten iptal edilmiş.`, { code: "PLAN_ALREADY_CANCELLED" });
  const { cancellable, blocking } = await classify(p);
  const wanted = input.ids ? new Set(input.ids) : null;
  const unknown = wanted ? [...wanted].filter((x) => ![...cancellable, ...blocking].some((r) => r.id === x)) : [];
  if (unknown.length > 0) throw AppError.badRequest(`Seçilen kayıtlardan bazıları bu ${IS_EMRI_UST.ana.cekimKucuk.yonelme} ait değil ya da zaten iptal.`, { code: "PLAN_CHILD_UNKNOWN", ids: unknown });
  const blocked = wanted ? blocking.filter((r) => wanted.has(r.id)) : blocking;
  if (blocked.length > 0) {
    throw AppError.conflict("Başlamış alt belgeler iptal edilemez — önce kendi ekranlarından kapatın ya da seçimden çıkarın.", { code: "PLAN_HAS_STARTED_CHILDREN", blocking: blocked.map((r) => ({ kind: r.kind, id: r.id, number: r.number, status: r.status })) });
  }
  assertCancelAccess(wanted ? cancellable.filter((r) => wanted.has(r.id)) : cancellable, access);
  const reason = input.reason?.trim() || `${p.planNumber} ${IS_EMRI_UST.ana.tekilKucuk} iptali`;
  const targets = wanted ? cancellable.filter((r) => wanted.has(r.id)) : cancellable;
  // Sıra: terbiye → dokuma → levent (bağ yönünün tersi; levent taslağı dokuma bağıyla silinebilir).
  const order = { WORK_ORDER: 0, WEAVING_ORDER: 1, WARP_BEAM: 2, PLAN: 3 } as const;
  for (const row of [...targets].sort((a, b) => order[a.kind] - order[b.kind])) await cancelChild(row, reason, userId);
  const planCancelled = await stampPlanCancelledIfEmpty(p.id, userId);
  await AuditService.log({ userId, action: "UPDATE", tableName: PLAN_TABLE, recordId: p.id, newData: { cancelledChildren: targets.map((r) => r.number), planCancelled, reason } });
  return { success: true, data: { cancelled: targets, planCancelled }, message: planCancelled ? `${p.planNumber} iptal edildi` : `${targets.length} alt belge iptal edildi` };
}

/** Canlı (iptal dışı) alt belge kalmadıysa damga — atomik claim; eşzamanlı iki iptalden biri yazar. */
async function stampPlanCancelledIfEmpty(id: string, userId?: string): Promise<boolean> {
  const fresh = await loadPlan(id);
  const live = planChildren(fresh).some((r) => r.statusGroup !== "CANCELLED");
  if (live) return false;
  const r = await prisma.productionPlan.updateMany({ where: { id, cancelledAt: null }, data: { cancelledAt: new Date(), cancelledById: userId ?? null, updatedById: userId ?? null } });
  return r.count > 0;
}
