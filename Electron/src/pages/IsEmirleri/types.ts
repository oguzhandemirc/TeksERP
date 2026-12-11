// Tek iş emri — tel tipleri (sözleşme `~/.tekserp/plan/TEK-IS-EMRI-SOZLESME.md`; yanıtlar `ApiResponse.data` içinde).

export type IsEmriTur = "TUMU" | "ANA" | "DEVERE" | "DOKUMA" | "TERBIYE";
export type IsEmriStatusFilter = "ACIK" | "KAPALI" | "TUMU";
export type RowKind = "PLAN" | "WARP_BEAM" | "WEAVING_ORDER" | "WORK_ORDER";
export type StatusGroup = "PLANNED" | "IN_PROGRESS" | "DONE" | "CANCELLED";

export interface IsEmriRow {
  kind: RowKind;
  id: string;
  number: string;
  title: string;
  /** Türsüz konu ("Tür" sütunu türü zaten söyler); eski sunucu göndermez → `title`. */
  subject?: string;
  status: string;
  statusGroup: StatusGroup;
  customerName: string | null;
  quantityLabel: string | null;
  /** Ham metre — Operasyon Merkezi ile aynı biçimleyiciden yazılır. Eski sunucu göndermez → `quantityLabel`. */
  quantityM?: number | null;
  /** Yalnız ana iş emri: levent adedi. */
  beamCount?: number | null;
  plannedEndDate: string | null;
  createdAt: string;
  planId: string | null;
  planNumber: string | null;
  children?: IsEmriRow[];
}

export interface IsEmriSummary {
  toplam: number;
  planlandi: number;
  uretimde: number;
  bitti: number;
  iptal: number;
}

export interface IsEmriListResponse {
  items: IsEmriRow[];
  nextCursor: string | null;
  summary: IsEmriSummary;
}

export interface IsEmriListQuery {
  tur: IsEmriTur;
  q?: string;
  durum?: IsEmriStatusFilter;
  from?: string;
  to?: string;
  cursor?: string | null;
  limit?: number;
}

export type PlanStage = "WARPING" | "WEAVING" | "FINISHING";

export interface WarpingStageBody {
  warpSpecId: string;
  beamCount: number;
  plannedLengthM: number;
  originKind: "IN_HOUSE" | "SUBCONTRACT";
  subcontractorId?: string | null;
  notes?: string | null;
}

/** `createWeavingOrderSchema` eksi `clientToken`, `orderLines` (sipariş bağı plan gövdesinde bir kez). */
export type WeavingStageBody = Record<string, unknown> & { itemId: string; executionKind: "IN_HOUSE" | "SUBCONTRACTED" };
/** İş emri create şeması eksi `clientToken`, `orderLineAllocations`, `orderLineIds`. */
export type FinishingStageBody = Record<string, unknown>;

export interface PlanOrderLine {
  orderLineId: string;
  allocatedM?: number | null;
}

export interface PlanBody {
  clientToken: string;
  notes?: string | null;
  orderLines?: PlanOrderLine[];
  warping?: WarpingStageBody;
  weaving?: WeavingStageBody;
  finishing?: FinishingStageBody;
}

export interface PlanPreview {
  stages: { stage: PlanStage; summary: string }[];
  warnings: string[];
}

export interface PlanCreated {
  plan: { id: string; planNumber: string };
  warpBeams: { id: string; beamNo: string }[];
  weavingOrder: { id: string; weavingOrderNumber: string } | null;
  workOrder: { id: string; workOrderNumber: string } | null;
  warnings: string[];
}

export type DerivedStatus = "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export interface PlanDetail {
  id: string;
  planNumber: string;
  notes: string | null;
  createdAt: string;
  derivedStatus: DerivedStatus;
  warpBeams: { id: string; beamNo: string; status: string; plannedLengthM: number | string | null }[];
  weavingOrders: { id: string; weavingOrderNumber: string; status: string; plannedM: number | string | null }[];
  workOrders: { id: string; workOrderNumber: string; status: string; targetQuantity: number | string | null }[];
}

/** İptal önizlemesinin satırı — backend tam liste satırı (`UnifiedRow`) döner; panel yalnız bu alanları okur. */
export type PlanCancelRow = Pick<IsEmriRow, "kind" | "id" | "number" | "status"> & Partial<Pick<IsEmriRow, "title">>;

/** İptal yanıtı (backend sapması 2026-12-11): başlamamış levent iptalde silinir, plan altında artık görünmez. */
export interface PlanCancelResult {
  cancelled: IsEmriRow[];
  planCancelled: boolean;
}

export interface PlanCancelPreview {
  cancellable: PlanCancelRow[];
  blocking: PlanCancelRow[];
}
