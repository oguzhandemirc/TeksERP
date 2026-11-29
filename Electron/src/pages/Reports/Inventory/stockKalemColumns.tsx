import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { fmtInt, fmtNum } from "../_components/formatters";
import { ageDays, widthText, type StockKalemBitmisRow, type StockKalemHamRow, type StockKalemRoll } from "./stockKalem";

/** Sayısal hücre: sağa yaslı (toplam satırı da aynı hizayı kullanır). */
export const right = (text: string, strong = false): ReactNode => (
  <span className={`block text-right tabular-nums${strong ? " font-semibold" : ""}`}>{text}</span>
);

// Her kolon accessorFn taşır: dışa aktarım (lib/table-export.ts) JSX hücreyi okuyamaz.
const countCol = <T extends { count: number }>(): ColumnDef<T, unknown> => ({ id: "count", accessorFn: (r) => r.count, header: () => right("Top"), cell: ({ row }) => right(fmtInt(row.original.count)) });
const qtyCol = <T extends { qty: number }>(): ColumnDef<T, unknown> => ({ id: "qty", accessorFn: (r) => r.qty, header: () => right("Metre"), cell: ({ row }) => right(`${fmtNum(row.original.qty)} m`, true) });

export const hamColumns: ColumnDef<StockKalemHamRow, unknown>[] = [
  { id: "itemName", accessorFn: (r) => r.itemName, header: "Kumaş", cell: ({ row }) => row.original.itemName },
  countCol<StockKalemHamRow>(),
  qtyCol<StockKalemHamRow>(),
];

export const bitmisColumns: ColumnDef<StockKalemBitmisRow, unknown>[] = [
  { id: "itemName", accessorFn: (r) => r.itemName, header: "Kumaş", cell: ({ row }) => row.original.itemName },
  { id: "width", accessorFn: (r) => widthText(r.width), header: "En", cell: ({ row }) => widthText(row.original.width) },
  { id: "colorName", accessorFn: (r) => r.colorName ?? "", header: "Renk", cell: ({ row }) => row.original.colorName ?? "—" },
  { id: "foldName", accessorFn: (r) => r.foldName ?? "", header: "Kat", cell: ({ row }) => row.original.foldName ?? "—" },
  countCol<StockKalemBitmisRow>(),
  qtyCol<StockKalemBitmisRow>(),
];

export function rollColumns(labelOf: (key: string) => string, withKg: boolean): ColumnDef<StockKalemRoll, unknown>[] {
  return [
    { id: "barcode", accessorFn: (r) => r.barcode ?? "", header: "Top no", cell: ({ row }) => <span className="font-mono">{row.original.barcode ?? "—"}</span> },
    { id: "kalem", accessorFn: (r) => labelOf(r.kalemKey), header: "Kalem", cell: ({ row }) => labelOf(row.original.kalemKey) },
    { id: "qty", accessorFn: (r) => r.qty, header: () => right("Metre"), cell: ({ row }) => right(`${fmtNum(row.original.qty)} m`) },
    ...(withKg
      ? [{ id: "kg", accessorFn: (r: StockKalemRoll) => r.weightKg, header: () => right("Kg"), cell: ({ row }) => right(row.original.weightKg === null ? "—" : fmtNum(row.original.weightKg)) } as ColumnDef<StockKalemRoll, unknown>]
      : []),
    { id: "batch", accessorFn: (r) => r.batchNumber ?? "", header: "Parti", cell: ({ row }) => row.original.batchNumber ?? "—" },
    { id: "warehouse", accessorFn: (r) => r.warehouseName ?? "", header: "Depo", cell: ({ row }) => row.original.warehouseName ?? "—" },
    { id: "days", accessorFn: (r) => ageDays(r.days), header: () => right("Yaş (gün)"), cell: ({ row }) => right(ageDays(row.original.days)?.toString() ?? "—") },
  ];
}
