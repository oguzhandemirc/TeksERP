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
//
// ÖRTÜK TEK SİPARİŞ PAYI (2026-12-07): iş emrinin TAM BİR açık bağı var, o bağda elle pay
// yok (`allocatedQty` = 0), kalem aktif + MT, tavan > 0 → etkin pay = min(tavan, kalem
// miktarı) (fazla üretim stokta kalır). TÜRETİLİR, SAKLANMAZ (`loadImplicitAllocations`);
// okuma yüzleri etkin payı okur, tavan kapısı ve yazma yolu yalnız saklananı.
// =============================================================================

import { Prisma } from "@prisma/client";
import type prisma from "../../lib/prisma";
import { computeWoInput, type WoInput } from "./coverage.helper";
import { ACTIVE_ORDER_LINK, ORDER_LINK_FROZEN_STATUSES } from "./order-link.helper";
import { ACTIVE_LINE, isActiveLine, isMeasuredLine, MEASURED_LINE } from "./order-line-scope.helper";

type Db = Prisma.TransactionClient | typeof prisma;

/** INPUT = giren ham metre · TARGET = hedef metre (top yok) · NONE = tavan yok. */
export type AllocationBasisKind = "INPUT" | "TARGET" | "NONE";

export interface AllocationSummary {
  basis: number | null;
  basisKind: AllocationBasisKind;
  /** Σ açık bağ `allocatedQty` — örtük payda (`implicit`) türetilen etkin pay. */
  allocated: number;
  /** basis − allocated (tavan yoksa null). Tavan sonradan düştüyse negatif olabilir. */
  remaining: number | null;
  /** true = tek sipariş, elle pay yok → `allocated` TÜRETİLDİ (saklanmadı). */
  implicit: boolean;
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

export function toAllocationSummary(
  { basis, basisKind }: AllocationBasis,
  allocated: Prisma.Decimal,
  implicit = false,
): AllocationSummary {
  return {
    basis: basis ? Number(basis) : null,
    basisKind,
    allocated: Number(allocated),
    remaining: basis ? Number(basis.minus(allocated)) : null,
    implicit,
  };
}

/** Tek siparişe bağlı iş emrinin örtük payı: hangi bağ, kaç metre. */
export interface ImplicitAllocation {
  orderLineId: string;
  qty: Prisma.Decimal;
}

/**
 * ÖRTÜK TEK SİPARİŞ PAYI — tek tanım. Koşulu tutmayan iş emri haritada YOKTUR.
 * Pay sipariş miktarıyla sınırlıdır: tavan kalemi aşarsa fazlası stok, paya girmez.
 */
export async function loadImplicitAllocations(
  db: Db,
  workOrderIds: string[],
  bases?: Map<string, AllocationBasis>,
): Promise<Map<string, ImplicitAllocation>> {
  const out = new Map<string, ImplicitAllocation>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  // İptal/devredilmiş iş emrine pay türetilmez (sipariş tarafı da onu saymaz).
  const links = await db.workOrderToOrderLine.findMany({
    where: { workOrderId: { in: ids }, ...ACTIVE_ORDER_LINK, workOrder: { status: { notIn: [...ORDER_LINK_FROZEN_STATUSES] } } },
    select: {
      workOrderId: true,
      orderLineId: true,
      allocatedQty: true,
      orderLine: { select: { unit: true, cancelledAt: true, quantity: true } },
    },
  });
  const byWo = new Map<string, typeof links>();
  for (const l of links) byWo.set(l.workOrderId, [...(byWo.get(l.workOrderId) ?? []), l]);
  const candidates = new Map<string, (typeof links)[number]>();
  for (const [wo, ls] of byWo) {
    if (ls.length !== 1) continue;
    const l = ls[0]!;
    if (D(l.allocatedQty).gt(0) || !isMeasuredLine(l.orderLine) || !isActiveLine(l.orderLine)) continue;
    candidates.set(wo, l);
  }
  if (candidates.size === 0) return out;
  const known = bases ?? (await readAllocationBases(db, [...candidates.keys()]));
  for (const [wo, l] of candidates) {
    const b = known.get(wo);
    if (!b?.basis || !b.basis.gt(0)) continue;
    const qty = Prisma.Decimal.min(b.basis, D(l.orderLine.quantity));
    if (qty.gt(0)) out.set(wo, { orderLineId: l.orderLineId, qty });
  }
  return out;
}

/** Bağın ETKİN payı: örtük payın bağıysa türetilen, değilse saklanan `allocatedQty`. */
export function effectiveAllocatedQty(
  link: { orderLineId: string; allocatedQty: Prisma.Decimal.Value },
  implicit: ImplicitAllocation | undefined,
): Prisma.Decimal {
  return implicit && implicit.orderLineId === link.orderLineId ? implicit.qty : D(link.allocatedQty);
}

/** İş emri kümesinin özeti (liste: sayfa başına sabit sorgu); detay bunun tek elemanlısıdır. */
export async function summarizeAllocations(db: Db, workOrderIds: string[]): Promise<Map<string, AllocationSummary>> {
  const bases = await readAllocationBases(db, workOrderIds);
  const sums = await sumAllocatedByWorkOrder(db, workOrderIds);
  const implicit = await loadImplicitAllocations(db, workOrderIds, bases);
  const out = new Map<string, AllocationSummary>();
  for (const [id, b] of bases) {
    const imp = implicit.get(id);
    out.set(id, imp ? toAllocationSummary(b, imp.qty, true) : toAllocationSummary(b, sums.get(id) ?? D(0)));
  }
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
    select: {
      id: true,
      orderId: true,
      quantity: true,
      workOrderLinks: { where: COUNTED_ORDER_ALLOCATION_LINK, select: { workOrderId: true, allocatedQty: true } },
    },
  });
  // Örtük pay yalnız elle payı olmayan bağın iş emrinde aranır (tek tanım, saklanmaz).
  const zeroWos = lines.flatMap((l) => l.workOrderLinks.filter((k) => !D(k.allocatedQty).gt(0)).map((k) => k.workOrderId));
  const implicit = await loadImplicitAllocations(db, zeroWos);
  const acc = new Map<string, { allocated: Prisma.Decimal; measured: Prisma.Decimal }>();
  for (const l of lines) {
    const a = acc.get(l.orderId) ?? { allocated: D(0), measured: D(0) };
    a.measured = a.measured.plus(l.quantity);
    for (const k of l.workOrderLinks) {
      a.allocated = a.allocated.plus(effectiveAllocatedQty({ orderLineId: l.id, allocatedQty: k.allocatedQty }, implicit.get(k.workOrderId)));
    }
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
