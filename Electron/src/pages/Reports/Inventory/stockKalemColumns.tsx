import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { fmtInt, fmtNum } from "../_components/formatters";
import { ageDays, widthText, type StockKalemBitmisRow, type StockKalemHamRow, type StockKalemRoll } from "./stockKalem";

/** Sayısal hücre: sağa yaslı (toplam satırı da aynı hizayı kullanır). */
export const right = (text: string, strong = false): ReactNode => (
  <span className={`block text-right tabular-nums${strong ? " font-semibold" : ""}`}>{text}</span>
);

const countCol = <T extends { count: number }>(): ColumnDef<T, unknown> => ({ id: "count", header: () => right("Top"), cell: ({ row }) => right(fmtInt(row.original.count)) });
const qtyCol = <T extends { qty: number }>(): ColumnDef<T, unknown> => ({ id: "qty", header: () => right("Metre"), cell: ({ row }) => right(`${fmtNum(row.original.qty)} m`, true) });

export const hamColumns: ColumnDef<StockKalemHamRow, unknown>[] = [
  { id: "itemName", header: "Kumaş", cell: ({ row }) => row.original.itemName },
  countCol<StockKalemHamRow>(),
  qtyCol<StockKalemHamRow>(),
];

export const bitmisColumns: ColumnDef<StockKalemBitmisRow, unknown>[] = [
  { id: "itemName", header: "Kumaş", cell: ({ row }) => row.original.itemName },
  { id: "width", header: "En", cell: ({ row }) => widthText(row.original.width) },
  { id: "colorName", header: "Renk", cell: ({ row }) => row.original.colorName ?? "—" },
  { id: "foldName", header: "Kat", cell: ({ row }) => row.original.foldName ?? "—" },
  countCol<StockKalemBitmisRow>(),
  qtyCol<StockKalemBitmisRow>(),
];

export function rollColumns(labelOf: (key: string) => string, withKg: boolean): ColumnDef<StockKalemRoll, unknown>[] {
  return [
    { id: "barcode", header: "Top no", cell: ({ row }) => <span className="font-mono">{row.original.barcode ?? "—"}</span> },
    { id: "kalem", header: "Kalem", cell: ({ row }) => labelOf(row.original.kalemKey) },
    { id: "qty", header: () => right("Metre"), cell: ({ row }) => right(`${fmtNum(row.original.qty)} m`) },
    ...(withKg
      ? [{ id: "kg", header: () => right("Kg"), cell: ({ row }) => right(row.original.weightKg === null ? "—" : fmtNum(row.original.weightKg)) } as ColumnDef<StockKalemRoll, unknown>]
      : []),
    { id: "batch", header: "Parti", cell: ({ row }) => row.original.batchNumber ?? "—" },
    { id: "warehouse", header: "Depo", cell: ({ row }) => row.original.warehouseName ?? "—" },
    { id: "days", header: () => right("Yaş (gün)"), cell: ({ row }) => right(ageDays(row.original.days)?.toString() ?? "—") },
  ];
}
