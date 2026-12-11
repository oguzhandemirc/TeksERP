// Tek iş emri uçları: birleşik liste (`/api/is-emirleri`) + Ana iş emri (`/api/production-plans`). Hata toast'ı
// `apiClient` interceptor'ında; burada ikinci toast yok.
import apiClient from "@/services/apiClient";
import type { ApiResponse } from "@/types/api";
import type {
  IsEmriListQuery,
  IsEmriListResponse,
  PlanBody,
  PlanCancelPreview,
  PlanCancelResult,
  PlanCreated,
  PlanDetail,
  PlanPreview,
} from "./types";

const PLANS = "/api/production-plans";

/** Boş süzgeç sorguya yazılmaz (sunucu varsayılanı geçerli). */
export function listParams(q: IsEmriListQuery): Record<string, string> {
  const out: Record<string, string> = { tur: q.tur };
  if (q.q?.trim()) out.q = q.q.trim();
  if (q.durum) out.durum = q.durum;
  if (q.from) out.from = q.from;
  if (q.to) out.to = q.to;
  if (q.cursor) out.cursor = q.cursor;
  if (q.limit) out.limit = String(q.limit);
  return out;
}

export const isEmriService = {
  list: (q: IsEmriListQuery) =>
    apiClient.get<ApiResponse<IsEmriListResponse>>("/api/is-emirleri", { params: listParams(q) }).then((r) => r.data.data),
  /** Yazmaz; aynı doğrulamadan geçer. */
  previewPlan: (body: PlanBody) => apiClient.post<ApiResponse<PlanPreview>>(`${PLANS}/preview`, body).then((r) => r.data.data),
  createPlan: (body: PlanBody) => apiClient.post<ApiResponse<PlanCreated>>(PLANS, body).then((r) => r.data),
  getPlan: (id: string) => apiClient.get<ApiResponse<PlanDetail>>(`${PLANS}/${id}`).then((r) => r.data.data),
  cancelPreview: (id: string) =>
    apiClient.post<ApiResponse<PlanCancelPreview>>(`${PLANS}/${id}/cancel/preview`, {}).then((r) => r.data.data),
  /** `ids` verilmezse hepsi (sözleşme); panel her zaman seçilenleri açıkça gönderir. Sebep zorunlu (alt iptaller ister). */
  cancelPlan: (id: string, ids: string[], reason: string) =>
    apiClient.post<ApiResponse<PlanCancelResult>>(`${PLANS}/${id}/cancel`, { ids, reason }).then((r) => r.data),
};

export const IS_EMIRLERI_QUERY_KEY = "is-emirleri";
export const PLAN_DETAIL_QUERY_KEY = "production-plan";
