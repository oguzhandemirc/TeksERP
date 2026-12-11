// =============================================================================
// SİPARİŞ SATIRI ÜRETİM DURUMU — TEK KAYNAK (SY-K2; tasarım §12.5 madde 2, karar K13)
// =============================================================================
// "Sipariş satırı hangi renkte?" sorusunun TEK cevabı. Renk SAKLANMAZ, her okumada türetilir:
//   BEYAZ  (WHITE)  bağlı iş emri / dokuma işi yok
//   SARI   (YELLOW) bağlı iş var ∧ sevke hazır değil
//   YEŞİL  (GREEN)  sevke hazır — `ship-readiness.helper` cevabı (bağlı her canlı iş emri READY);
//                   satırın tamamı sevk edilmiş ya da sipariş kapanmışsa da YEŞİL (sevk edilen hazırdır)
//   KIRMIZI (RED)   termin fabrika takvim gününe göre geçti ∧ YEŞİL değil (`deadlineDayPassed`)
// Hazırlık yüklemi BURADA YAZILMAZ (top statüsü okunmaz); `test_order_line_production_state` §AST korur.
// Toplu: satır sayısından bağımsız sabit sorgu sayısı. Hazır sonucunu ayrıca isteyen yüzey (Operasyon
// Merkezi) `readyWorkOrdersOf` + `deriveProductionState` ile AYNI türevi hazırlığı iki kez çağırmadan kurar.
// =============================================================================
import { OrderStatus, Prisma, WeavingOrderStatus, WorkOrderStatus } from "@prisma/client";
import prisma from "../../lib/prisma";
import { ACTIVE_ORDER_LINK } from "./order-link.helper";
import { deadlineDayPassed } from "./order-deadline.helper";
import { effectiveShipReadyPolicy } from "./ship-readiness.helper";
import { computeReadyWorks, type ReadyWorkRow } from "../ready-works.service";

export type OrderLineProductionState = "WHITE" | "YELLOW" | "GREEN" | "RED";
export const ORDER_LINE_PRODUCTION_STATES: readonly OrderLineProductionState[] = ["WHITE", "YELLOW", "GREEN", "RED"];

/** Renge sayılan iş emri bağı (iptal hariç) — renk okuyan her yüzey bu where'i seçer. */
export const STATE_WORK_ORDER_LINK_WHERE = {
  ...ACTIVE_ORDER_LINK,
  workOrder: { status: { not: WorkOrderStatus.CANCELLED } },
} satisfies Prisma.WorkOrderToOrderLineWhereInput;

/** Renge sayılan dokuma işi bağı (iptal hariç). */
export const STATE_WEAVING_LINK_WHERE = {
  weavingOrder: { status: { not: WeavingOrderStatus.CANCELLED } },
} satisfies Prisma.WeavingOrderToOrderLineWhereInput;

export interface ProductionStateInput {
  quantity: Prisma.Decimal;
  shippedQty: Prisma.Decimal;
  order: { status: OrderStatus; deadline: Date | null };
  /** `STATE_WORK_ORDER_LINK_WHERE` ile seçilmiş bağlar. */
  workOrderLinks: ReadonlyArray<{ workOrderId: string }>;
  /** `STATE_WEAVING_LINK_WHERE` ile seçilmiş bağlar. */
  weavingOrderLinks: ReadonlyArray<unknown>;
}

/** Bağlı iş emirlerinin hazırlık satırları (iş emri birimi; TEK toplu çağrı) — kimlik → satır. */
export async function readyWorkOrdersOf(woIds: readonly string[]): Promise<Map<string, ReadyWorkRow>> {
  const out = new Map<string, ReadyWorkRow>();
  if (woIds.length === 0) return out;
  const policy = await effectiveShipReadyPolicy();
  for (const r of await computeReadyWorks("workOrder", policy, [...new Set(woIds)])) out.set(r.id, r);
  return out;
}

/** Saf türev: satır + hazırlık haritası → renk. `orderLineProductionState` ile aynı kural (tek gövde). */
export function deriveProductionState(l: ProductionStateInput, ready: ReadonlyMap<string, Pick<ReadyWorkRow, "state">>, now: Date): OrderLineProductionState {
  const fullyShipped = l.order.status === OrderStatus.COMPLETED || (l.quantity.gt(0) && l.shippedQty.gte(l.quantity));
  const wos = l.workOrderLinks.map((w) => w.workOrderId);
  const isReady = fullyShipped || (wos.length > 0 && wos.every((id) => ready.get(id)?.state === "READY"));
  if (isReady) return "GREEN";
  if (deadlineDayPassed(l.order.deadline, now)) return "RED";
  return wos.length + l.weavingOrderLinks.length > 0 ? "YELLOW" : "WHITE";
}

/**
 * Satırların üretim durumu. Bilinmeyen / iptal edilmiş satır haritada YOKTUR (çağıran listeden düşürür).
 * `now` yalnız bekçi içindir; üretimde verilmez.
 */
export async function orderLineProductionState(
  lineIds: readonly string[],
  now: Date = new Date(),
): Promise<Map<string, OrderLineProductionState>> {
  const out = new Map<string, OrderLineProductionState>();
  if (lineIds.length === 0) return out;
  const lines = await prisma.orderLine.findMany({
    where: { id: { in: [...lineIds] }, cancelledAt: null, order: { status: { not: OrderStatus.CANCELLED } } },
    select: {
      id: true,
      quantity: true,
      shippedQty: true,
      order: { select: { status: true, deadline: true } },
      workOrderLinks: { where: STATE_WORK_ORDER_LINK_WHERE, select: { workOrderId: true } },
      weavingOrderLinks: { where: STATE_WEAVING_LINK_WHERE, select: { weavingOrderId: true } },
    },
  });
  // Hazırlık tek kaynaktan: iş emri birimi, yalnız bağlı iş emirleri (tek toplu sorgu).
  const ready = await readyWorkOrdersOf(lines.flatMap((l) => l.workOrderLinks.map((w) => w.workOrderId)));
  for (const l of lines) out.set(l.id, deriveProductionState(l, ready, now));
  return out;
}
