import type { ColumnDef } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import {
  ALLOCATION_STATE_CLASS,
  ALLOCATION_STATE_LABEL,
  allocationCellParts,
  allocationExportText,
  type AllocationCellParts,
} from "@/lib/allocation-state";
import { TERIM } from "@/lib/terim";
import type { WorkOrder } from "./types";
import { IMPLICIT_NOTE } from "./order-allocation";

/** "Planlanan pay" sütunu kimliği — 2026-12-07'den beri varsayılan AÇIK (önce kapalı doğuyordu). */
export const ALLOCATION_COLUMN_ID = "allocation";
/** Varsayılanı kapalıdan açığa çevrilen sütunlar — eski saklı `false` bir kez düşer (`lib/table-visibility`). */
export const WO_LEGACY_HIDDEN_COLUMNS: readonly string[] = [ALLOCATION_COLUMN_ID];
// Fonksiyon: TERIM.terbiyeIsEmri okuma anında rejimden çözülür (modül sabiti donar).
const woAllocationTitle = () =>
  `Siparişlere planlanan pay / ${TERIM.terbiyeIsEmri.tekilKucuk} metresi (giren, top yoksa hedef) (m). Plandır; sevk değildir.`;
const woAllocationDescription = () =>
  `${TERIM.terbiyeIsEmri.cumleBasi.ilgi} metresinin (giren; top yoksa hedef) kaç metresi bağlı siparişlere planlandı. ` +
  "Örnek: 970 / 1000 = 1000 metrenin 970 metresi siparişlere ayrıldı. Tek siparişe bağlıysa ve elle pay yazılmadıysa " +
  "pay kendiliğinden o siparişe sayılır (en çok sipariş miktarı kadar; fazlası stokta kalır). Plandır; karşılama sevkte olur.";

/**
 * "970 / 1000" — iki sayı ve durum SUNUCUDAN (liste `allocation` = detaydaki özet, `allocationState`).
 * Paylaştırması olmayan stok iş emri ve eski sunucu (alan yok) → null ("—").
 */
export function woAllocationParts(wo: Pick<WorkOrder, "type" | "allocation" | "allocationState">): AllocationCellParts | null {
  const a = wo.allocation;
  if (!a) return null;
  if (!(a.allocated > 0) && wo.type !== "ORDER_PRODUCTION") return null;
  return allocationCellParts(a.allocated, a.basis, wo.allocationState);
}

/** Dışa aktarım: örtük payda ek not taşır (ekranda baloncukta). */
function woAllocationExport(wo: WorkOrder): string {
  const text = allocationExportText(woAllocationParts(wo));
  return wo.allocation?.implicit ? `${text} (${IMPLICIT_NOTE})` : text;
}

export const woAllocationColumn: ColumnDef<WorkOrder> = {
  id: ALLOCATION_COLUMN_ID,
  header: "Planlanan pay",
  enableSorting: false,
  meta: { label: "Planlanan pay", description: woAllocationDescription, exportValue: woAllocationExport },
  cell: ({ row }) => {
    const p = woAllocationParts(row.original);
    if (!p) return <span className="text-muted-foreground">—</span>;
    const implicit = row.original.allocation?.implicit === true;
    const note = implicit ? ` (${IMPLICIT_NOTE})` : "";
    return (
      <span className={cn("whitespace-nowrap tabular-nums text-xs", ALLOCATION_STATE_CLASS[p.state])} title={`${woAllocationTitle()} —${ALLOCATION_STATE_LABEL[p.state]}${note}`}>
        {p.text}
        {implicit && <span className="ml-1 text-[10px] text-muted-foreground">kendiliğinden</span>}
      </span>
    );
  },
};
