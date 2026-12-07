import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { CellContext } from "@tanstack/react-table";
import { ALLOCATION_COLUMN_ID, WO_LEGACY_HIDDEN_COLUMNS, woAllocationColumn } from "./allocation-column";
import { ALLOCATED_COLUMN_ID, ORDER_DEFAULT_VISIBILITY, ORDER_LEGACY_HIDDEN_COLUMNS, orderColumns } from "../Orders/columns";
import type { WorkOrder } from "./types";

const wo = (allocation: WorkOrder["allocation"]): WorkOrder =>
  ({ id: "w", type: "ORDER_PRODUCTION", allocation, allocationState: "FULL" }) as unknown as WorkOrder;

function renderCell(row: WorkOrder) {
  const cell = woAllocationColumn.cell as (ctx: CellContext<WorkOrder, unknown>) => ReactNode;
  return render(<>{cell({ row: { original: row } } as unknown as CellContext<WorkOrder, unknown>)}</>);
}

describe("Planlanan pay sütunları (2026-12-07)", () => {
  it("örtük tek sipariş payı hücrede ve dışa aktarımda işaretlenir", () => {
    const row = wo({ basis: 1000, basisKind: "INPUT", allocated: 800, remaining: 200, implicit: true });
    renderCell(row);
    expect(screen.getByText("kendiliğinden")).toBeInTheDocument();
    expect(woAllocationColumn.meta?.exportValue?.(row)).toBe("800 / 1000 (pay tam) (tek sipariş — kendiliğinden)");
  });

  it("elle pay: işaret yok", () => {
    const row = wo({ basis: 1000, basisKind: "INPUT", allocated: 800, remaining: 200, implicit: false });
    renderCell(row);
    expect(screen.queryByText("kendiliğinden")).not.toBeInTheDocument();
  });

  it("iki listede de başlık açıklaması (meta.description) var", () => {
    const desc = woAllocationColumn.meta?.description;
    expect(typeof desc === "function" ? desc() : desc).toMatch(/Örnek: 970 \/ 1000/);
    const orderCol = orderColumns.find((c) => c.id === ALLOCATED_COLUMN_ID);
    const od = orderCol?.meta?.description;
    expect(typeof od === "function" ? od() : od).toMatch(/Örnek: 352 \/ 1000/);
  });

  it("varsayılan görünür + eski saklı `false` geçiş listesinde", () => {
    expect(ORDER_DEFAULT_VISIBILITY).not.toHaveProperty(ALLOCATED_COLUMN_ID);
    expect(ORDER_LEGACY_HIDDEN_COLUMNS).toEqual([ALLOCATED_COLUMN_ID]);
    expect(WO_LEGACY_HIDDEN_COLUMNS).toEqual([ALLOCATION_COLUMN_ID]);
  });
});
