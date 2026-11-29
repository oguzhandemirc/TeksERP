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

/** "Planlanan pay" sütunu kimliği — sütun seçicide varsayılan KAPALI doğar. */
export const ALLOCATION_COLUMN_ID = "allocation";
// Fonksiyon: TERIM.terbiyeIsEmri okuma anında rejimden çözülür (modül sabiti donar).
const woAllocationTitle = () =>
  `Siparişlere planlanan pay / ${TERIM.terbiyeIsEmri.tekilKucuk} metresi (giren, top yoksa hedef) (m). Plandır; sevk değildir.`;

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

export const woAllocationColumn: ColumnDef<WorkOrder> = {
  id: ALLOCATION_COLUMN_ID,
  header: () => <span title={woAllocationTitle()}>Planlanan pay</span>,
  enableSorting: false,
  meta: { label: "Planlanan pay", exportValue: (wo: WorkOrder) => allocationExportText(woAllocationParts(wo)) },
  cell: ({ row }) => {
    const p = woAllocationParts(row.original);
    if (!p) return <span className="text-muted-foreground">—</span>;
    return (
      <span className={cn("whitespace-nowrap tabular-nums text-xs", ALLOCATION_STATE_CLASS[p.state])} title={`${woAllocationTitle()} —${ALLOCATION_STATE_LABEL[p.state]}`}>
        {p.text}
      </span>
    );
  },
};
