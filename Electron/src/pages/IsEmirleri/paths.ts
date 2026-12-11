// Tek iş emri ekranlarının adresleri + liste satırından detaya gidiş (saf).
import type { IsEmriRow } from "./types";

export const IS_EMIRLERI_PATH = "/is-emirleri";
export const IS_EMRI_YENI_PATH = "/is-emirleri/yeni";

export const anaIsEmriPath = (id: string): string => `${IS_EMIRLERI_PATH}/${id}`;
/** Dokuma iş emri ayrı sayfaya gitmez: İş Emirleri listesinde sağ panelde açılır (`?dokuma=<id>`). */
export const DOKUMA_DETAY_PARAM = "dokuma";
export const dokumaDetayPath = (id: string): string => `${IS_EMIRLERI_PATH}?${DOKUMA_DETAY_PARAM}=${encodeURIComponent(id)}`;

/** Doğrudan detay: PLAN → Ana iş emri sayfası · terbiye → iş emri detayı · dokuma → İş Emirleri sağ paneli.
 *  Levent ayrı detay yüzeyi olmadığından Leventler listesinde numarayla aranmış açılır. */
export function rowTarget(row: Pick<IsEmriRow, "kind" | "id" | "number">): string {
  const q = `?search=${encodeURIComponent(row.number)}`;
  switch (row.kind) {
    case "PLAN":
      return anaIsEmriPath(row.id);
    case "WORK_ORDER":
      return `/operations/work-orders/${row.id}`;
    case "WEAVING_ORDER":
      return dokumaDetayPath(row.id);
    case "WARP_BEAM":
      return `/operations/warp-beams${q}`;
  }
}
