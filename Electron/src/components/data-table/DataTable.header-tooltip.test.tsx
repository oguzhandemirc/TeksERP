// =============================================================================
// DataTable — sütun başlığı açıklaması (`meta.description`, 2026-12-07)
// =============================================================================
// Açıklama tek yerden çizilir (ortak başlık hücresi) ve form alanlarıyla aynı ⓘ dilini
// (InfoPopover) kullanır: üstüne gelince / klavye odağında açılır; açıklamasız sütunda ⓘ yok.
// =============================================================================
import { describe, it, expect } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { renderWithProviders } from "@/test/render";
import { DataTable } from "./DataTable";

interface Row {
  id: string;
  name: string;
  qty: number;
}

const DESC = "Gönderilen metre ile istenen metre. Örnek: 350 / 1000 = 1000 metre istendi, 350 metresi gönderildi.";
let dynamic = "ilk metin";
const COLUMNS: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Ad" },
  { accessorKey: "qty", header: "Metre", meta: { label: "Metre", description: DESC } },
  { id: "dyn", header: "Pay", meta: { label: "Pay", description: () => dynamic }, cell: () => null },
];

function Harness() {
  const table = useReactTable({
    data: [{ id: "1", name: "A", qty: 1 }],
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    enableRowSelection: false,
  });
  return <DataTable table={table} />;
}

describe("DataTable başlık açıklaması", () => {
  it("açıklamalı sütunda ⓘ var; üstüne gelince açıklama baloncukta açılır", async () => {
    renderWithProviders(<Harness />);
    const btn = screen.getByRole("button", { name: "Metre açıklaması" });
    fireEvent.mouseEnter(btn);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(DESC);
  });

  it("açıklaması olmayan sütunda ⓘ yok", () => {
    renderWithProviders(<Harness />);
    expect(screen.queryByRole("button", { name: "Ad açıklaması" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /açıklaması$/ })).toHaveLength(2);
  });

  it("fonksiyon açıklama çizim anında çözülür (TERIM gibi okuma anında değişen metin)", async () => {
    dynamic = "çizimde çözülen metin";
    renderWithProviders(<Harness />);
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Pay açıklaması" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("çizimde çözülen metin");
  });
});
