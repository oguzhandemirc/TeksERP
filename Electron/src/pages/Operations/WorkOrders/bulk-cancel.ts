// =============================================================================
// İŞ EMRİ TOPLU İPTALİ — önizleme planı ve sınıflama
// =============================================================================
// Backend'de toplu uç YOK: her iş emri için tekil `GET /cancel-impact` ve `POST /cancel`
// SIRAYLA çağrılır (ortak koşucu `@/lib/bulk-run`). Toplu yolda TOP KARARI SORULMAZ:
// gövde yalnız `reason`dır — tekil diyalogda hiçbir topa dokunmadan "İptal et"e basmakla
// AYNI (karar verilebilir toplar varsayılan stoğa). Ek karar ZORUNLU olan iş emri (fasonda
// top, açıkta kalan fason kalemi) toplu yolda iptal EDİLMEZ; nedeniyle ayrı listelenir.
// =============================================================================
import { apiErrorMessage } from "@/services/apiClient";
import { TERIM } from "@/lib/terim";
import { workOrderService, type WorkOrderCancelImpact } from "./service";
import type { WorkOrder } from "./types";

/** Yerel durumdan bilinen engel — tekil menünün gizleme koşuluyla aynı küme. */
export function localWoCancelBlock(wo: Pick<WorkOrder, "status">): string | null {
  if (wo.status === "CANCELLED") return "Zaten iptal edilmiş";
  if (wo.status === "COMPLETED") return `Tamamlanmış ${TERIM.terbiyeIsEmri.tekilKucuk} iptal edilemez`;
  if (wo.status === "SUPERSEDED") return `Devredilmiş ${TERIM.terbiyeIsEmri.tekilKucuk} iptal edilemez`;
  return null;
}

/** Önizlemeye göre toplu yolda iptal edilemezlik nedeni; `null` = iptal edilebilir. */
export function impactBlockReason(impact: WorkOrderCancelImpact): string | null {
  if (!impact.canCancel) return impact.blockReason ?? "İptal edilemez";
  if (impact.fasonInFlightCount > 0) {
    return `${impact.fasonInFlightCount} top fasonda — karar gerekiyor, tek başına iptal edin`;
  }
  const remainder = impact.fasonRemainder?.count ?? 0;
  if (remainder > 0) return `${remainder} top kısmi kabullü fason sevkinde — karar gerekiyor, tek başına iptal edin`;
  return null;
}

export interface WoPlanned {
  wo: WorkOrder;
  rollCount: number;
  travelerCardCount: number;
}
export interface WoBlocked {
  wo: WorkOrder;
  reason: string;
}

/** Önizleme SIRAYLA alınır (N paralel istek sunucuyu boğmasın). */
export async function loadWoCancelPlan(wos: WorkOrder[]): Promise<{ planned: WoPlanned[]; blocked: WoBlocked[] }> {
  const planned: WoPlanned[] = [];
  const blocked: WoBlocked[] = [];
  for (const wo of wos) {
    const local = localWoCancelBlock(wo);
    if (local) {
      blocked.push({ wo, reason: local });
      continue;
    }
    try {
      const impact = (await workOrderService.getCancelImpact(wo.id, { quiet: true })).data;
      const reason = impact ? impactBlockReason(impact) : "Önizleme alınamadı";
      if (reason || !impact) blocked.push({ wo, reason: reason ?? "Önizleme alınamadı" });
      else planned.push({ wo, rollCount: impact.rollCount, travelerCardCount: impact.travelerCardCount });
    } catch (e) {
      blocked.push({ wo, reason: apiErrorMessage(e, "Önizleme alınamadı") });
    }
  }
  return { planned, blocked };
}
