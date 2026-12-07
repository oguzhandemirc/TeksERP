// Liste sayfasına "planlanan pay" sütunlarını ekler (sipariş + iş emri). Sayılar ve durum
// SUNUCUDA, tek kaynaktan (`order-allocation-summary.helper`); liste where/cursor/özetine girmez.
import prisma from "../../lib/prisma";
import { readOrderDeliveryTolerancePct } from "../system-setting/order-settings";
import {
  allocationStateOf,
  summarizeAllocations,
  summarizeOrderAllocations,
  type AllocationState,
  type AllocationSummary,
  type OrderAllocationTotals,
} from "./order-allocation-summary.helper";

/** Sipariş satırlarına `allocatedMeters` · `measuredMeters` · `allocationState`. */
export async function attachOrderAllocationColumns<T extends { id: string }>(rows: T[]): Promise<Array<T & OrderAllocationTotals>> {
  if (rows.length === 0) return [];
  const tolerancePct = await readOrderDeliveryTolerancePct();
  const totals = await summarizeOrderAllocations(prisma, rows.map((r) => r.id), tolerancePct);
  const empty: OrderAllocationTotals = { allocatedMeters: 0, measuredMeters: null, allocationState: "NONE" };
  return rows.map((r) => ({ ...r, ...(totals.get(r.id) ?? empty) }));
}

/** İş emri satırlarına `allocation` (detayla aynı özet) + `allocationState` (pay ↔ tavan). */
export async function attachWorkOrderAllocationColumns<T extends { id: string }>(
  rows: T[],
): Promise<Array<T & { allocation?: AllocationSummary; allocationState: AllocationState }>> {
  if (rows.length === 0) return [];
  const tolerancePct = await readOrderDeliveryTolerancePct();
  const byWo = await summarizeAllocations(prisma, rows.map((r) => r.id));
  return rows.map((r) => {
    const a = byWo.get(r.id);
    // Örtük pay tanımı gereği tamdır: tavanın sipariş miktarını aşan kısmı stoktur, eksik pay değil.
    const state: AllocationState = !a ? "NONE" : a.implicit ? "FULL" : allocationStateOf(a.allocated, a.basis, tolerancePct);
    return { ...r, allocation: a, allocationState: state };
  });
}
