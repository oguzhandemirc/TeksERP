// Tek iş emri ekranlarının adresleri + liste satırından detaya gidiş (saf).
import type { IsEmriRow } from "./types";

export const IS_EMIRLERI_PATH = "/is-emirleri";
export const IS_EMRI_YENI_PATH = "/is-emirleri/yeni";

export const anaIsEmriPath = (id: string): string => `${IS_EMIRLERI_PATH}/${id}`;

/** PLAN → yeni Ana iş emri detayı; diğerleri bugünkü sayfalar (dokuma/levent listesi numarayla aranmış açılır). */
export function rowTarget(row: Pick<IsEmriRow, "kind" | "id" | "number">): string {
  const q = `?search=${encodeURIComponent(row.number)}`;
  switch (row.kind) {
    case "PLAN":
      return anaIsEmriPath(row.id);
    case "WORK_ORDER":
      return `/operations/work-orders/${row.id}`;
    case "WEAVING_ORDER":
      return `/operations/weaving-orders${q}`;
    case "WARP_BEAM":
      return `/operations/warp-beams${q}`;
  }
}
