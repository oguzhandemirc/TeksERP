// =============================================================================
// SİPARİŞ PAYLAŞTIRMASI — OKUMA YÜZÜ (tek kaynak: detay + liste sütunları)
// =============================================================================
// Paylaştırma yalnız PLANDIR ("planlanan pay"): açık bağın `allocatedQty`si. Burada
// karşılama/sevk YOKTUR — karşılama sevk anında `SackAllocation` ile doğar.
//   • İş emri yüzü: tavan (giren ham metre, top yoksa hedef) + Σ açık bağ payı.
//   • Sipariş yüzü: Σ sayılan bağ payı (İE CANCELLED/SUPERSEDED değil) / Σ aktif MT kalem.
//   • Durum (NONE/SHORT/FULL/OVER) teslim toleransıyla (`order.deliveryTolerancePct`)
//     yalnız GÖRÜNÜM içindir; pay tavanı (`assertAllocationWithinBasisTx`) bundan okumaz.
// Liste where/cursor/özetine GİRMEZ: sayfa satırlarına sayfa başına sabit sorguyla eklenir.
// =============================================================================

import { Prisma } from "@prisma/client";
import type prisma from "../../lib/prisma";
import { computeWoInput, type WoInput } from "./coverage.helper";
import { ACTIVE_ORDER_LINK, ORDER_LINK_FROZEN_STATUSES } from "./order-link.helper";
import { ACTIVE_LINE, MEASURED_LINE } from "./order-line-scope.helper";

type Db = Prisma.TransactionClient | typeof prisma;

/** INPUT = giren ham metre · TARGET = hedef metre (top yok) · NONE = tavan yok. */
export type AllocationBasisKind = "INPUT" | "TARGET" | "NONE";

export interface AllocationSummary {
  basis: number | null;
  basisKind: AllocationBasisKind;
  /** Σ açık bağ `allocatedQty`. */
  allocated: number;
  /** basis − allocated (tavan yoksa null). Tavan sonradan düştüyse negatif olabilir. */
  remaining: number | null;
}

export interface AllocationBasis {
  basis: Prisma.Decimal | null;
  basisKind: AllocationBasisKind;
}

/** Planlanan payın paydaya göre durumu — liste rozeti (sunucu hesaplar, istemci karşılaştırmaz). */
export type AllocationState = "NONE" | "SHORT" | "FULL" | "OVER" | "OPEN";

const D = (v: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(v);
/** Decimal(12,3) gürültüsü: yarım milimetreden küçük fark eşit sayılır. */
const EPS = 0.0005;

/** Paylaştırma tavanı — iş emri KÜMESİ için tek tanım; `input` verilirse yeniden hesaplanmaz. */
export async function readAllocationBases(
  db: Db,
  workOrderIds: string[],
  input?: Map<string, WoInput>,
): Promise<Map<string, AllocationBasis>> {
  const out = new Map<string, AllocationBasis>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const inputByWo = input ?? (await computeWoInput(db, ids));
  const needTarget = ids.filter((id) => !((inputByWo.get(id)?.count ?? 0) > 0));
  const targets = needTarget.length
    ? await db.workOrder.findMany({ where: { id: { in: needTarget } }, select: { id: true, targetQuantity: true } })
    : [];
  const targetById = new Map(targets.map((w) => [w.id, w.targetQuantity]));
  for (const id of ids) {
    const inp = inputByWo.get(id);
    const t = targetById.get(id);
    if (inp && inp.count > 0) out.set(id, { basis: D(inp.meters), basisKind: "INPUT" });
    else if (t != null && D(t).gt(0)) out.set(id, { basis: D(t), basisKind: "TARGET" });
    else out.set(id, { basis: null, basisKind: "NONE" });
  }
  return out;
}

/** Σ açık bağ `allocatedQty`, iş emri başına (tek groupBy). */
export async function sumAllocatedByWorkOrder(db: Db, workOrderIds: string[]): Promise<Map<string, Prisma.Decimal>> {
  const out = new Map<string, Prisma.Decimal>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const rows = await db.workOrderToOrderLine.groupBy({
    by: ["workOrderId"],
    where: { workOrderId: { in: ids }, ...ACTIVE_ORDER_LINK },
    _sum: { allocatedQty: true },
  });
  for (const r of rows) out.set(r.workOrderId, D(r._sum.allocatedQty ?? 0));
  return out;
}

export function toAllocationSummary({ basis, basisKind }: AllocationBasis, allocated: Prisma.Decimal): AllocationSummary {
  return {
    basis: basis ? Number(basis) : null,
    basisKind,
    allocated: Number(allocated),
    remaining: basis ? Number(basis.minus(allocated)) : null,
  };
}

/** İş emri kümesinin özeti (liste: sayfa başına iki sorgu); detay bunun tek elemanlısıdır. */
export async function summarizeAllocations(db: Db, workOrderIds: string[]): Promise<Map<string, AllocationSummary>> {
  const bases = await readAllocationBases(db, workOrderIds);
  const sums = await sumAllocatedByWorkOrder(db, workOrderIds);
  const out = new Map<string, AllocationSummary>();
  for (const [id, b] of bases) out.set(id, toAllocationSummary(b, sums.get(id) ?? D(0)));
  return out;
}

/**
 * Planlanan pay ↔ payda durumu. Tolerans bandı (±%) içinde FULL; altı SHORT, üstü OVER.
 * Payda yoksa OPEN (pay varsa) / NONE. Tolerans 0 → yalnız tam eşitlik FULL (bugünkü katı okuma).
 */
export function allocationStateOf(allocated: number, total: number | null, tolerancePct: number): AllocationState {
  if (total == null || !(total > 0)) return allocated > EPS ? "OPEN" : "NONE";
  if (allocated <= EPS) return "NONE";
  const band = (total * Math.max(0, tolerancePct)) / 100;
  if (allocated > total + band + EPS) return "OVER";
  if (allocated < total - band - EPS) return "SHORT";
  return "FULL";
}

/**
 * Sipariş tarafında SAYILAN bağ: açık bağ ∧ iş emri iptal/devredilmiş değil — iptal İE'nin
 * donmuş payı artık üretilmeyecek metredir.
 */
export const COUNTED_ORDER_ALLOCATION_LINK = {
  ...ACTIVE_ORDER_LINK,
  workOrder: { status: { notIn: [...ORDER_LINK_FROZEN_STATUSES] } },
} satisfies Prisma.WorkOrderToOrderLineWhereInput;

export interface OrderAllocationTotals {
  /** Σ sayılan bağ payı (aktif MT kalemlerde). */
  allocatedMeters: number;
  /** Σ aktif MT kalem miktarı; MT kalem yoksa null. */
  measuredMeters: number | null;
  allocationState: AllocationState;
}

/** Sipariş başına "planlanan pay / sipariş metresi" + durum — tek sorgu. */
export async function summarizeOrderAllocations(
  db: Db,
  orderIds: string[],
  tolerancePct: number,
): Promise<Map<string, OrderAllocationTotals>> {
  const out = new Map<string, OrderAllocationTotals>();
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return out;
  const lines = await db.orderLine.findMany({
    where: { orderId: { in: ids }, ...ACTIVE_LINE, ...MEASURED_LINE },
    select: { orderId: true, quantity: true, workOrderLinks: { where: COUNTED_ORDER_ALLOCATION_LINK, select: { allocatedQty: true } } },
  });
  const acc = new Map<string, { allocated: Prisma.Decimal; measured: Prisma.Decimal }>();
  for (const l of lines) {
    const a = acc.get(l.orderId) ?? { allocated: D(0), measured: D(0) };
    a.measured = a.measured.plus(l.quantity);
    for (const k of l.workOrderLinks) a.allocated = a.allocated.plus(k.allocatedQty);
    acc.set(l.orderId, a);
  }
  for (const id of ids) {
    const a = acc.get(id);
    const allocated = a ? Number(a.allocated) : 0;
    const measured = a ? Number(a.measured) : null;
    out.set(id, { allocatedMeters: allocated, measuredMeters: measured, allocationState: allocationStateOf(allocated, measured, tolerancePct) });
  }
  return out;
}
