import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { CreateAllocationSection, useCreateAllocation } from "./CreateAllocationSection";
import type { PickedOrderLine } from "./OrderPickerDialog";

const line = (lineId: string, orderNumber: string, quantity: number, openQty: number | null): PickedOrderLine => ({
  lineId,
  orderId: `o-${lineId}`,
  orderNumber,
  orderDeadline: null,
  customerId: "c",
  customerName: `Firma ${orderNumber}`,
  branchName: null,
  branchCode: null,
  itemId: "i1",
  itemName: "Patos",
  colorId: null,
  itemColorHex: null,
  itemColorName: null,
  quantity,
  openQty,
  width: null,
  requiredProperties: [],
});

const LINES = [line("a", "SIP-1", 600, 600), line("b", "SIP-2", 800, 500), line("k", "SIP-3", 50, null)];
let last: ReturnType<typeof useCreateAllocation> | null = null;

function Harness({ target }: { target: number | null }) {
  const state = useCreateAllocation(LINES, target);
  last = state;
  return <CreateAllocationSection lines={LINES} state={state} />;
}

describe("CreateAllocationSection — yeni iş emrinde planlanan pay", () => {
  it("başlangıçta pay yok → allocations boş (gövdeye alan girmez); KG satırı metre almaz", () => {
    renderWithProviders(<Harness target={1000} />);
    expect(screen.getByText("Siparişlere planlanan pay")).toBeInTheDocument();
    expect(screen.getByLabelText("SIP-1 planlanan pay")).toBeInTheDocument();
    expect(screen.queryByLabelText("SIP-3 planlanan pay")).toBeNull();
    expect(screen.getByText("metre dışı")).toBeInTheDocument();
    expect(last?.allocations).toEqual([]);
    expect(last?.invalid).toBe(false);
  });

  it("yazılan metre ve 'Tamamı' (siparişin AÇIĞI) allocations'a girer; özet hedefe göre", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness target={1000} />);
    await user.type(screen.getByLabelText("SIP-1 planlanan pay"), "300");
    await user.click(screen.getByRole("button", { name: "SIP-2 planlanan pay: tamamı" }));
    expect(last?.allocations).toEqual([
      { orderLineId: "a", allocatedQty: 300 },
      { orderLineId: "b", allocatedQty: 500 },
    ]);
    expect(last?.preview.allocated).toBe(800);
    expect(last?.preview.over).toBe(false);
    expect(last?.preview.remaining).toBe(200);
  });

  it("NEGATİF: hedefi aşan pay önizlemede fazla görünür; geçersiz biçim invalid", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness target={500} />);
    await user.type(screen.getByLabelText("SIP-1 planlanan pay"), "600");
    expect(last?.preview.over).toBe(true);
    expect(last?.preview.remaining).toBe(-100);
    await user.type(screen.getByLabelText("SIP-2 planlanan pay"), "-5");
    expect(last?.invalid).toBe(true);
  });

  it("sunucu paylaştırma reddi (details.code) bölümün altında yazılır; başka hata yazılmaz", async () => {
    const { act } = await import("react");
    renderWithProviders(<Harness target={1000} />);
    act(() => last?.onSubmitError({ response: { data: { message: "x", details: { code: "OTHER" } } } }));
    expect(last?.error).toBeNull();
    act(() => last?.onSubmitError({ response: { data: { message: "Tavan aşıldı", details: { code: "ALLOCATION_OVER_BASIS", basis: 1000 } } } }));
    expect(last?.error).toBeTruthy();
  });
});
