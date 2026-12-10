// =============================================================================
// SİPARİŞ TOPLU İPTALİ — sebep gövdesi, yerel engel, önizleme planı
// =============================================================================
// Backend'de toplu uç YOK: her sipariş için tekil `GET /cancel-preview` ve
// `POST /cancel` SIRAYLA çağrılır (ortak koşucu `@/lib/bulk-run`). Bağlı iş emirleri
// önizlemenin varsayılan işlemiyle gider; farklı işlem isteyen siparişi tek başına iptal eder.
// =============================================================================
import type { ReasonPreset } from "@/pages/ReasonPresets/service";
import { apiErrorMessage } from "@/services/apiClient";
import { shipmentStatusLabels, type ShipmentStatus } from "@/pages/Operations/Shipments/types";
import { orderService, type OrderCancelPreviewWO } from "./service";
import type { Order } from "./types";

/**
 * İptal sebebi gövdesi — tekil ve toplu iptalin TEK kaynağı. Serbest metin yazıldıysa
 * KOD GÖNDERİLMEZ: uydurulmuş kod raporun en çok güvendiği alanı kirletirdi.
 */
export function buildOrderCancelReason(
  chosen: ReasonPreset | undefined,
  freeText: string,
): { reasonCode?: string; reasonText: string } | undefined {
  if (!chosen) return undefined;
  if (chosen.requiresText) return { reasonText: freeText.trim() };
  return { reasonCode: chosen.code, reasonText: chosen.fullText ?? chosen.label };
}

/** Yerel durumdan bilinen engel (backend de aynı kuralla 409 verir). */
export function localCancelBlock(order: Pick<Order, "status">): string | null {
  if (order.status === "CANCELLED") return "Zaten iptal edilmiş";
  if (order.status === "COMPLETED") return "Tamamlanmış sipariş iptal edilemez";
  return null;
}

export interface OrderPlanned {
  order: Order;
  workOrders: OrderCancelPreviewWO[];
}
export interface OrderBlocked {
  order: Order;
  reason: string;
}

/** Önizleme SIRAYLA alınır (N paralel istek sunucuyu boğmasın). */
export async function loadOrderCancelPlan(orders: Order[]): Promise<{ planned: OrderPlanned[]; blocked: OrderBlocked[] }> {
  const planned: OrderPlanned[] = [];
  const blocked: OrderBlocked[] = [];
  for (const order of orders) {
    const local = localCancelBlock(order);
    if (local) {
      blocked.push({ order, reason: local });
      continue;
    }
    try {
      const p = (await orderService.getCancelPreview(order.id, { quiet: true })).data;
      if (!p) {
        blocked.push({ order, reason: "Önizleme alınamadı" });
      } else if (p.canCancel === false) {
        const list = p.activeShipments
          .map((s) => `${s.shipmentNo} (${shipmentStatusLabels[s.status as ShipmentStatus] ?? s.status})`)
          .join(", ");
        blocked.push({ order, reason: `Aktif sevkiyata bağlı: ${list}` });
      } else {
        planned.push({ order, workOrders: p.affectedWorkOrders });
      }
    } catch (e) {
      blocked.push({ order, reason: apiErrorMessage(e, "Önizleme alınamadı") });
    }
  }
  return { planned, blocked };
}
