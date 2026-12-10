// İş emri toplu iptali: önizleme her kaydı sınıflar (yerel durum · backend engeli · top kararı
// gerektiren fason), diyalog gerekçe ≥3 karakter olmadan çalışmaz, gövde yalnız gerekçedir.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { WorkOrder } from "./types";

const h = vi.hoisted(() => ({ impact: vi.fn(), cancel: vi.fn() }));
vi.mock("./service", () => ({ workOrderService: { getCancelImpact: h.impact, cancelWithDecisions: h.cancel } }));

const { loadWoCancelPlan } = await import("./bulk-cancel");
const { WorkOrderBulkCancelDialog } = await import("./WorkOrderBulkCancelDialog");

const wo = (id: string, status = "PLANNED") => ({ id, workOrderNumber: `IE-${id}`, status, targetItem: null }) as unknown as WorkOrder;
const impact = (o: Record<string, unknown> = {}) => ({
  data: { canCancel: true, blockReason: null, rollCount: 2, travelerCardCount: 1, fasonInFlightCount: 0, fasonRemainder: undefined, ...o },
});

beforeEach(() => {
  h.impact.mockReset();
  h.cancel.mockReset();
});

describe("iş emri önizleme planı", () => {
  it("tamamlanmış/devredilmiş yerelde; backend engeli, fasonda top ve açık fason kalemi engelli", async () => {
    h.impact.mockImplementation(async (id: string) => {
      if (id === "b") return impact({ canCancel: false, blockReason: "Kapatılmış" });
      if (id === "f") return impact({ fasonInFlightCount: 3 });
      if (id === "r") return impact({ fasonRemainder: { count: 1, totalQty: 10 } });
      return impact();
    });
    const plan = await loadWoCancelPlan([wo("a"), wo("c", "COMPLETED"), wo("s", "SUPERSEDED"), wo("b"), wo("f"), wo("r")]);
    expect(plan.planned.map((p) => p.wo.id)).toEqual(["a"]);
    expect(plan.blocked.map((b) => [b.wo.id, b.reason.slice(0, 12)])).toEqual([
      ["c", "Tamamlanmış "],
      ["s", "Devredilmiş "],
      ["b", "Kapatılmış"],
      ["f", "3 top fasond"],
      ["r", "1 top kısmi "],
    ]);
  });
});

describe("iş emri toplu iptal diyaloğu", () => {
  it("gerekçe ≥3 karakter olmadan düğme kapalı; gövde yalnız gerekçe, sessiz ve sırayla", async () => {
    h.impact.mockImplementation(async () => impact());
    h.cancel.mockResolvedValue({ data: {} });
    const onDone = vi.fn();
    renderWithProviders(<WorkOrderBulkCancelDialog open onOpenChange={() => undefined} workOrders={[wo("a"), wo("b")]} onDone={onDone} />);
    await screen.findByTestId("bulk-cancel-planned");
    const go = screen.getByRole("button", { name: /2 .* iptal et/ });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Gerekçe" }), { target: { value: "Müşteri vazgeçti" } });
    expect(go).toBeEnabled();
    fireEvent.click(go);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(h.cancel.mock.calls).toEqual([
      ["a", { reason: "Müşteri vazgeçti" }, { quiet: true }],
      ["b", { reason: "Müşteri vazgeçti" }, { quiet: true }],
    ]);
  });
});
