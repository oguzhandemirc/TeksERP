// Tür ve durum etiketleri — kod değil ad (kullanıcı ilkesi). Durum grubu sunucudan gelir; panel türetmez.
import { IS_EMRI_UST, TERIM } from "@/lib/terim";
import { workOrderStatusLabels } from "@/types/enums";
import { WARP_BEAM_STATUS_META } from "@/pages/Operations/WarpBeams/types";
import { WEAVING_STATUS_META } from "@/pages/Operations/WeavingOrders/types";
import { formatQty } from "@/lib/format";
import type { DerivedStatus, IsEmriRow, PlanStage, RowKind, StatusGroup } from "./types";

type BadgeTone = "info" | "warning" | "success" | "muted";

export const STATUS_GROUP_META: Record<StatusGroup, { label: string; tone: BadgeTone }> = {
  PLANNED: { label: "Planlandı", tone: "info" },
  IN_PROGRESS: { label: "Üretimde", tone: "warning" },
  DONE: { label: "Bitti", tone: "success" },
  CANCELLED: { label: "İptal", tone: "muted" },
};

export const DERIVED_STATUS_META: Record<DerivedStatus, { label: string; tone: BadgeTone }> = {
  PLANNED: STATUS_GROUP_META.PLANNED,
  IN_PROGRESS: STATUS_GROUP_META.IN_PROGRESS,
  COMPLETED: STATUS_GROUP_META.DONE,
  CANCELLED: STATUS_GROUP_META.CANCELLED,
};

export function kindLabel(kind: RowKind): string {
  switch (kind) {
    case "PLAN":
      return IS_EMRI_UST.ana.cumleBasi.yalin;
    case "WARP_BEAM":
      return "Devere (levent)";
    case "WEAVING_ORDER":
      return TERIM.dokumaIsEmri.tekil;
    case "WORK_ORDER":
      return TERIM.terbiyeIsEmri.tekil;
  }
}

/** Alt belgenin kendi durum kodunu adına çevirir (bugünkü ekranların etiketleri); tanınmayan kod olduğu gibi. */
export function childStatusLabel(kind: RowKind, status: string): string {
  const pick = (m: Record<string, { label: string } | string>): string | undefined => {
    const x = m[status];
    return typeof x === "string" ? x : x?.label;
  };
  if (kind === "WARP_BEAM") return pick(WARP_BEAM_STATUS_META) ?? status;
  if (kind === "WEAVING_ORDER") return pick(WEAVING_STATUS_META) ?? status;
  if (kind === "WORK_ORDER") return pick(workOrderStatusLabels) ?? status;
  return status;
}

export const STAGE_LABEL: Record<PlanStage, string> = {
  WARPING: "Devere",
  WEAVING: "Dokuma",
  FINISHING: "Terbiye",
};

/** Miktar: Operasyon Merkezi ile aynı biçim (`formatQty(v, 1)` → "510,2 m"); ana iş emrinde "2 levent · 510,2 m". */
export function rowQuantityText(r: Pick<IsEmriRow, "quantityM" | "beamCount" | "quantityLabel">): string {
  if (r.quantityM === undefined && r.beamCount === undefined) return r.quantityLabel ?? "—";
  const parts = [r.beamCount ? `${r.beamCount} levent` : null, r.quantityM != null ? `${formatQty(r.quantityM, 1)} m` : null].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "—";
}
