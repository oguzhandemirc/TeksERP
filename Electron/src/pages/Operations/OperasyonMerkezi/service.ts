// Operasyon Merkezi servisi — ortak liste altlığının (`useDataTable` → CursorParams) URL'ini ucun `.strict()`
// sözleşmesine çevirir: yalnız tanınan anahtarlar gider (tanınmayan param sunucuda 400). Termin fabrika GÜNÜDÜR.
import apiClient from "@/services/apiClient";
import type { CursorPaginatedResponse, CursorParams } from "@/types/api";
import { factoryDayKey } from "@/lib/factory-time";
import type { OpsColumns, OpsDetail, OpsListResponse, OpsSummary, OpsTableRow } from "./types";

export const OPS_PATH = "/operations/operasyon-merkezi";
export const OPS_QUERY_KEY = "operasyon-merkezi";
export const OPS_API = "/api/operasyon-merkezi";
/** Uç tavanı (`limit≤100`). */
export const OPS_MAX_LIMIT = 100;
/** Termin süzgecinin URL alanı (DatePresetFilter `dateField`). */
export const OPS_DATE_FIELD = "deadline";

/** Süzgeç anahtarı (`filter[x]`) → uç parametresi. Sıra = sorgu dizgesindeki sıra. */
const FILTER_PARAMS: ReadonlyArray<[filterKey: string, param: string]> = [
  ["customerId", "customerId"],
  ["risk", "risk"],
  ["asama", "asama"],
  ["istasyon", "istasyon"],
];

function csv(v: string | string[] | undefined): string {
  if (v === undefined) return "";
  const list = (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean);
  return list.join(",");
}

/** CursorParams → `GET /api/operasyon-merkezi` sorgu dizgesi (saf; testte ölçülür). */
export function opsQueryString(p: Pick<CursorParams, "cursor" | "limit" | "filters" | "search" | "dateField" | "dateFrom" | "dateTo">): string {
  const q = new URLSearchParams();
  for (const [key, param] of FILTER_PARAMS) {
    const v = csv(p.filters[key]);
    if (v) q.set(param, v);
  }
  // Termin uçları mutlak an olarak URL'de durur; uç fabrika günü ister (YYYY-AA-GG).
  if (!p.dateField || p.dateField === OPS_DATE_FIELD) {
    if (p.dateFrom) q.set("terminFrom", factoryDayKey(p.dateFrom));
    if (p.dateTo) q.set("terminTo", factoryDayKey(p.dateTo));
  }
  const search = p.search?.trim();
  if (search) q.set("q", search);
  if (p.cursor) q.set("cursor", p.cursor);
  q.set("limit", String(Math.min(Math.max(1, p.limit), OPS_MAX_LIMIT)));
  return q.toString();
}

/** Liste sayfası — ortak altlığın beklediği biçim + özet/uyarı/damga (ilk sayfadan okunur). */
export interface OpsPage extends CursorPaginatedResponse<OpsTableRow> {
  summary: OpsSummary;
  warnings: string[];
  guncellendi: string;
  /** Sütun varlığı yanıttan; eski sunucuda `null`. */
  columns: OpsColumns | null;
}

export function toOpsPage(r: OpsListResponse, limit: number): OpsPage {
  return {
    success: true,
    data: r.items.map((it) => ({ ...it, id: it.lineId })),
    pagination: { nextCursor: r.nextCursor, hasMore: r.nextCursor !== null, limit },
    summary: r.summary,
    warnings: r.warnings ?? [],
    guncellendi: r.guncellendi,
    columns: r.columns ?? null,
  };
}

export async function fetchOpsList(p: CursorParams): Promise<OpsPage> {
  const res = await apiClient.get<{ success: boolean; data: OpsListResponse }>(`${OPS_API}?${opsQueryString(p)}`);
  return toOpsPage(res.data.data, Math.min(p.limit, OPS_MAX_LIMIT));
}

export async function fetchOpsDetail(lineId: string): Promise<OpsDetail> {
  const res = await apiClient.get<{ success: boolean; data: OpsDetail }>(`${OPS_API}/${encodeURIComponent(lineId)}`);
  return res.data.data;
}
