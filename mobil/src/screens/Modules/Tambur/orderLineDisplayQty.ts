import type { TamburContextOrderLine } from '../../../types/models';

/**
 * Tambur sipariş modalında satırın "planlanan pay"ı — tek kaynak. Pay PLANDIR (bu iş emrinin
 * metresinden o satıra ayrılan); karşılama sevkte doğar, "karşılandı" denmez.
 * `plannedQty` null / 0 / bozuk / alan yok (eski backend) → pay yok, yalnız sipariş metresi görünür.
 */
export const PLANNED_QTY_LABEL = 'Planlanan pay';

export function plannedQtyOf(line: Pick<TamburContextOrderLine, 'plannedQty'>): number | null {
  const p = line.plannedQty;
  return typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : null;
}

/** Başlık alt satırı için bütün siparişlerdeki planlanan pay toplamı; hiç pay yoksa null. */
export function totalPlannedQty(
  orders: readonly { lines: readonly Pick<TamburContextOrderLine, 'plannedQty'>[] }[],
): number | null {
  let sum = 0;
  let any = false;
  for (const o of orders) {
    for (const l of o.lines) {
      const p = plannedQtyOf(l);
      if (p != null) {
        sum += p;
        any = true;
      }
    }
  }
  return any ? Math.round(sum * 1000) / 1000 : null;
}
