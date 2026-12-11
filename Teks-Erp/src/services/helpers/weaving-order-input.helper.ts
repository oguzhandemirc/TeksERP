// =============================================================================
// DOKUMA İŞİ — girdi normalizasyonu, saf doğrulama, DTO (tx'siz parça)
// =============================================================================
// `weaving-order.service.ts`in tx'siz yarısı: burada DB YOK. Kilit ve numara
// üreteci `weaving-order.helper.ts`te (uzayın tek sahibi), referans doğrulama
// ve yazma serviste. Ayrıldı çünkü servis dosyası 300 satır tavanını aşıyordu.
// =============================================================================

import { Prisma, WeavingExecutionKind, WeavingOrderStatus } from "@prisma/client";
import { ORDER_LINE_LINK_SELECT, orderLineLinksAuditView, toOrderLineLinkDto, type OrderLineLinkInput, type WeavingOrderLineLinkDto } from "./weaving-order-links.helper";
import { AppError } from "../../utils/app-error";

/** Açık koşum yüklemi — `machine_runs` sedinin (`endedAt`+`revokedAt`) aynası. */
export const OPEN_RUN_WHERE = { endedAt: null, revokedAt: null } as const;

export const WEAVING_ORDER_SELECT = {
  id: true,
  weavingOrderNumber: true,
  itemId: true,
  colorId: true,
  warpSpecId: true,
  plannedM: true,
  executionKind: true,
  subcontractorId: true,
  status: true,
  plannedStartDate: true,
  plannedEndDate: true,
  notes: true,
  closedAt: true,
  closedById: true,
  cancelledAt: true,
  cancelledById: true,
  cancelReason: true,
  createdAt: true,
  updatedAt: true,
  item: { select: { id: true, code: true, name: true } },
  color: { select: { id: true, code: true, name: true } },
  warpSpec: { select: { id: true, code: true, name: true } },
  // SY-A4: iş emrinin kendi yapı seçimi (doğuşta etkin yapıdan dolar); null'sa DTO'da anahtar YOK.
  weftSpecId: true,
  weaveDesignId: true,
  recipeId: true,
  weftSpec: { select: { id: true, code: true, name: true } },
  weaveDesign: { select: { id: true, code: true, name: true } },
  recipe: { select: { id: true, code: true, name: true, variantCode: true } },
  subcontractor: { select: { id: true, code: true, name: true } },
  // Z1: sipariş satırı bağları (pivot) — liste + detay aynı projeksiyon; levent sayısı Y2 bağından.
  orderLineLinks: { select: ORDER_LINE_LINK_SELECT, orderBy: { createdAt: "asc" as const } },
  _count: { select: { machineRuns: { where: OPEN_RUN_WHERE }, warpBeams: true } },
} satisfies Prisma.WeavingOrderSelect;

export type WeavingOrderRow = Prisma.WeavingOrderGetPayload<{ select: typeof WEAVING_ORDER_SELECT }>;

export interface WeavingOrderDto {
  id: string;
  weavingOrderNumber: string;
  itemId: string;
  colorId: string | null;
  warpSpecId: string | null;
  plannedM: number | null;
  executionKind: WeavingExecutionKind;
  subcontractorId: string | null;
  status: WeavingOrderStatus;
  plannedStartDate: Date | null;
  plannedEndDate: Date | null;
  notes: string | null;
  closedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  item: { id: string; code: string; name: string };
  color: { id: string; code: string; name: string } | null;
  warpSpec: { id: string; code: string; name: string } | null;
  subcontractor: { id: string; code: string; name: string } | null;
  /** SY-A4: yalnız DOLUYSA çizilir — yapısız işte yanıt bayt-aynı (eski istemci görmez). */
  weftSpecId?: string;
  weftSpec?: { id: string; code: string; name: string };
  weaveDesignId?: string;
  weaveDesign?: { id: string; code: string; name: string };
  recipeId?: string;
  recipe?: { id: string; code: string; name: string; variantCode: string | null };
  /** Kapanışı engelleyen açık koşum sayısı (`endedAt IS NULL AND revokedAt IS NULL`). */
  openRunCount: number;
  /** Z1 (Y1): bağlı sipariş satırları — boş dizi = stoka dokuma (meşru). */
  orderLines: WeavingOrderLineLinkDto[];
  orderLineCount: number;
  /** Z1 (Y2): bu iş için sarılan/planlanan levent sayısı. */
  warpBeamCount: number;
  /** Z1 (Y3, TÜRETİLMİŞ): bu işten doğan (indirme bağlı, iptal edilmemiş) top sayısı — yalnız detayda. */
  producedRollCount?: number;
}

export interface WeavingOrderCreateInput {
  itemId: string;
  colorId?: string | null;
  warpSpecId?: string | null;
  /** SY-A4: verilmezse atkı/desen kartı ürünün etkin yapısından dolar; varyant türetilmez. */
  weftSpecId?: string | null;
  weaveDesignId?: string | null;
  recipeId?: string | null;
  plannedM?: number | string | null;
  executionKind: WeavingExecutionKind;
  subcontractorId?: string | null;
  plannedStartDate?: string | Date | null;
  plannedEndDate?: string | Date | null;
  notes?: string | null;
  /** Z1 (Y1): sipariş satırı bağları — verilirse küme REPLACE (③b), `[]` temizler; yoksa dokunulmaz. */
  orderLines?: OrderLineLinkInput[];
  clientToken?: string | null;
  /** Ana iş emri (DOĞUM niteliği) — yalnız zincir ucu verir; HTTP gövdesinde yok, düzenlenmez. */
  planId?: string | null;
}

export type WeavingOrderUpdateInput = Partial<Omit<WeavingOrderCreateInput, "clientToken" | "planId">>;

export interface NormalizedWeavingOrderFields {
  itemId?: string;
  colorId?: string | null;
  warpSpecId?: string | null;
  plannedM?: Prisma.Decimal | null;
  executionKind?: WeavingExecutionKind;
  subcontractorId?: string | null;
  plannedStartDate?: Date | null;
  plannedEndDate?: Date | null;
  notes?: string | null;
}

export const WEAVING_ORDER_STATUS_LABEL: Record<WeavingOrderStatus, string> = {
  PLANNED: "planlandı",
  IN_PROGRESS: "devam ediyor",
  COMPLETED: "kapatıldı",
  CANCELLED: "iptal edildi",
};

/** Yapı seçimi yalnız DOLU alanlarıyla — DTO ve audit görünümü bunu yayar (yapısız işte boş nesne). */
export function weavingConstructionView(row: WeavingOrderRow): Partial<Pick<WeavingOrderDto, "weftSpecId" | "weftSpec" | "weaveDesignId" | "weaveDesign" | "recipeId" | "recipe">> {
  return {
    ...(row.weftSpecId && row.weftSpec ? { weftSpecId: row.weftSpecId, weftSpec: row.weftSpec } : {}),
    ...(row.weaveDesignId && row.weaveDesign ? { weaveDesignId: row.weaveDesignId, weaveDesign: row.weaveDesign } : {}),
    ...(row.recipeId && row.recipe ? { recipeId: row.recipeId, recipe: row.recipe } : {}),
  };
}

export function toWeavingOrderDto(row: WeavingOrderRow): WeavingOrderDto {
  const { _count, closedById: _c, cancelledById: _x, weftSpecId: _w, weftSpec: _ws, weaveDesignId: _d, weaveDesign: _wd, recipeId: _r, recipe: _rc, ...rest } = row;
  void [_c, _x, _w, _ws, _d, _wd, _r, _rc];
  const { orderLineLinks, ...scalar } = rest;
  return {
    ...scalar,
    ...weavingConstructionView(row),
    plannedM: row.plannedM === null ? null : Number(row.plannedM),
    openRunCount: _count.machineRuns,
    orderLines: orderLineLinks.map(toOrderLineLinkDto),
    orderLineCount: orderLineLinks.length,
    warpBeamCount: _count.warpBeams,
  };
}

export function weavingOrderAuditView(row: WeavingOrderRow): Record<string, unknown> {
  return {
    weavingOrderNumber: row.weavingOrderNumber,
    status: row.status,
    itemId: row.itemId,
    colorId: row.colorId,
    warpSpecId: row.warpSpecId,
    plannedM: row.plannedM === null ? null : Number(row.plannedM),
    executionKind: row.executionKind,
    subcontractorId: row.subcontractorId,
    plannedStartDate: row.plannedStartDate,
    plannedEndDate: row.plannedEndDate,
    notes: row.notes,
    cancelReason: row.cancelReason,
    orderLines: orderLineLinksAuditView(row.orderLineLinks),
    ...(row.weftSpecId ? { weftSpecId: row.weftSpecId } : {}),
    ...(row.weaveDesignId ? { weaveDesignId: row.weaveDesignId } : {}),
    ...(row.recipeId ? { recipeId: row.recipeId } : {}),
  };
}

function normalizeDecimal(raw: number | string | null | undefined, label: string): Prisma.Decimal | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const d = new Prisma.Decimal(raw);
  if (!d.isFinite() || d.lessThanOrEqualTo(0)) throw AppError.badRequest(`${label} sıfırdan büyük olmalı`);
  return d;
}

function normalizeDate(raw: string | Date | null | undefined, label: string): Date | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) throw AppError.badRequest(`${label} geçerli bir tarih değil`);
  return d;
}

/** Yalnız GÖNDERİLEN alanları normalize eder (`undefined` = dokunma). */
export function normalizeWeavingOrderFields(input: WeavingOrderUpdateInput): NormalizedWeavingOrderFields {
  const out: NormalizedWeavingOrderFields = {};
  if (input.itemId !== undefined) out.itemId = input.itemId;
  if (input.colorId !== undefined) out.colorId = input.colorId || null;
  if (input.warpSpecId !== undefined) out.warpSpecId = input.warpSpecId || null;
  if (input.plannedM !== undefined) out.plannedM = normalizeDecimal(input.plannedM, "Planlanan metre");
  if (input.executionKind !== undefined) out.executionKind = input.executionKind;
  if (input.subcontractorId !== undefined) out.subcontractorId = input.subcontractorId || null;
  if (input.plannedStartDate !== undefined) {
    out.plannedStartDate = normalizeDate(input.plannedStartDate, "Planlanan başlangıç");
  }
  if (input.plannedEndDate !== undefined) out.plannedEndDate = normalizeDate(input.plannedEndDate, "Planlanan bitiş");
  if (input.notes !== undefined) out.notes = input.notes?.trim().slice(0, 500) || null;
  return out;
}

/**
 * XOR: SUBCONTRACTED ⇒ fasoncu DOLU, IN_HOUSE ⇒ BOŞ. Uygulama katmanının
 * 400'ü; DB CHECK seddi migration notu gereği bu yüzeyle iner (borç: 01'in
 * P2b-1 inişinden sonra ham SQL migration + `test_db_invariants` envanteri).
 */
export function assertWeavingParty(kind: WeavingExecutionKind, subcontractorId: string | null): void {
  if (kind === WeavingExecutionKind.SUBCONTRACTED && !subcontractorId) {
    throw AppError.badRequest("Fasona verilen dokuma iş emrinde fasoncu seçilmeli");
  }
  if (kind === WeavingExecutionKind.IN_HOUSE && subcontractorId) {
    throw AppError.badRequest("İç dokuma iş emrinde fasoncu seçilemez");
  }
}

export function assertWeavingDateOrder(start: Date | null, end: Date | null): void {
  if (start && end && end.getTime() < start.getTime()) {
    throw AppError.badRequest("Planlanan bitiş, başlangıçtan önce olamaz");
  }
}
