import { formatQty } from "@/lib/format";

/**
 * Liste "Planlanan pay" hücreleri — saf gösterim. Sayılar VE durum SUNUCUDAN gelir
 * (backend `order-allocation-summary.helper`, teslim toleransı dahil); istemci karşılaştırmaz.
 * Paylaştırma PLANDIR: "karşılandı" denmez, karşılama sevkte doğar.
 */
export type AllocationState = "NONE" | "SHORT" | "FULL" | "OVER" | "OPEN";

export const ALLOCATION_STATE_LABEL: Record<AllocationState, string> = {
  NONE: "pay yok",
  SHORT: "pay eksik",
  FULL: "pay tam",
  OVER: "pay fazla",
  OPEN: "tavan yok",
};

export const ALLOCATION_STATE_CLASS: Record<AllocationState, string> = {
  NONE: "text-muted-foreground",
  SHORT: "",
  OPEN: "",
  FULL: "text-success",
  OVER: "text-warning",
};

export interface AllocationCellParts {
  text: string;
  state: AllocationState;
}

/** "970 / 1000" (payda yoksa "970 / —"); eski sunucuda durum yoksa NONE. */
export function allocationCellParts(
  allocated: number | null | undefined,
  total: number | null | undefined,
  state: AllocationState | null | undefined,
): AllocationCellParts {
  const a = allocated ?? 0;
  return { text: `${formatQty(a, 1)} / ${total == null ? "—" : formatQty(total, 1)}`, state: state ?? "NONE" };
}

/** Excel/hücre metni: "970 / 1000 (pay eksik)". */
export function allocationExportText(p: AllocationCellParts | null): string {
  return p ? `${p.text} (${ALLOCATION_STATE_LABEL[p.state]})` : "—";
}
