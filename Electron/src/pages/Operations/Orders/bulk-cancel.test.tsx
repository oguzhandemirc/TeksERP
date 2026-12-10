// Sipariş toplu iptali (2026-12-07 saha hatası: "hepsini seçip sağ tık → iptal desek bile yalnız
// tıkladığım iptal oluyor"). İddialar: sağ-tık hedefi seçimi kapsar; önizleme her siparişi
// "iptal edilecek / edilemeyecek" kovasına koyar; diyalog HER kaydı listeler, kayıt başına
// seçim kutusu işaretsiz kaydı dışarıda bırakır; tekil uç SIRAYLA çağrılır, hata durdurmaz.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { resolveMenuTargets, runSequential, bulkCancelSummaryOf } from "@/lib/bulk-run";
import type { Order } from "./types";

const h = vi.hoisted(() => ({
  preview: vi.fn(),
  cancel: vi.fn(),
  presets: vi.fn(async () => []),
}));
vi.mock("./service", () => ({ orderService: { getCancelPreview: h.preview, cancelWithActions: h.cancel } }));
vi.mock("@/pages/ReasonPresets/service", () => ({ reasonPresetService: { list: h.presets } }));

const { loadOrderCancelPlan } = await import("./bulk-cancel");
const { OrderBulkCancelDialog } = await import("./OrderBulkCancelDialog");

const ord = (id: string, status: Order["status"] = "APPROVED") =>
  ({ id, orderNumber: `S-${id}`, status, customer: { id: "c", code: "C", name: `Müşteri ${id}` } }) as unknown as Order;
const okPreview = (id: string) => ({
  data: { orderId: id, orderNumber: `S-${id}`, affectedWorkOrders: [], activeShipments: [], canCancel: true },
});

beforeEach(() => {
  h.preview.mockReset();
  h.cancel.mockReset();
});

describe("sağ-tık hedefi ve sıralı koşu", () => {
  it("seçimin içindeki satır → bütün seçim; dışındaki satır → yalnız kendisi", () => {
    const a = ord("a"), b = ord("b"), c = ord("c");
    expect(resolveMenuTargets(b, [a, b]).map((o) => o.id)).toEqual(["a", "b"]);
    expect(resolveMenuTargets(c, [a, b]).map((o) => o.id)).toEqual(["c"]);
    expect(resolveMenuTargets(a, [a]).map((o) => o.id)).toEqual(["a"]);
  });

  it("tekil uç SIRAYLA çağrılır (biri bitmeden öteki başlamaz); hata durdurmaz", async () => {
    const log: string[] = [];
    const out = await runSequential(["1", "2", "3"], async (x) => {
      log.push(`start-${x}`);
      await new Promise((r) => setTimeout(r, 1));
      log.push(`end-${x}`);
      if (x === "2") throw { response: { data: { message: "olmaz", details: { code: "ORDER_X" } } } };
    });
    expect(log).toEqual(["start-1", "end-1", "start-2", "end-2", "start-3", "end-3"]);
    expect(out.map((r) => r.ok)).toEqual([true, false, true]);
    expect(out[1]!.code).toBe("ORDER_X");
    expect(bulkCancelSummaryOf("sipariş", 2, 1)).toBe("2 iptal edildi, 1 iptal edilemedi.");
  });
});

describe("önizleme planı", () => {
  it("tamamlanmış/iptal yerelde, aktif sevkiyatlı ve hatalı önizleme engelli kovaya düşer", async () => {
    h.preview.mockImplementation(async (id: string) => {
      if (id === "s") return { data: { ...okPreview(id).data, canCancel: false, activeShipments: [{ shipmentNo: "SV-1", status: "PLANNED" }] } };
      if (id === "e") throw new Error("ağ");
      return okPreview(id);
    });
    const plan = await loadOrderCancelPlan([ord("a"), ord("t", "COMPLETED"), ord("x", "CANCELLED"), ord("s"), ord("e")]);
    expect(plan.planned.map((p) => p.order.id)).toEqual(["a"]);
    expect(plan.blocked.map((b) => b.order.id)).toEqual(["t", "x", "s", "e"]);
    expect(plan.blocked[2]!.reason).toContain("SV-1");
    // Önizleme yalnız yerelde engellenmeyenler için, sessiz (tost yağmuru yok).
    expect(h.preview).toHaveBeenCalledTimes(3);
    expect(h.preview).toHaveBeenCalledWith("a", { quiet: true });
  });
});

describe("toplu iptal diyaloğu", () => {
  it("her kaydı listeler; işareti kaldırılan kayıt iptal edilmez; kalanlar sırayla iptal edilir", async () => {
    h.preview.mockImplementation(async (id: string) => okPreview(id));
    h.cancel.mockResolvedValue({ data: {} });
    const onDone = vi.fn();
    renderWithProviders(
      <OrderBulkCancelDialog open onOpenChange={() => undefined} orders={[ord("a"), ord("b"), ord("c", "COMPLETED")]} onDone={onDone} />,
    );
    const planned = await screen.findByTestId("bulk-cancel-planned");
    expect(within(planned).getByText("S-a")).toBeInTheDocument();
    expect(within(planned).getByText("S-b")).toBeInTheDocument();
    expect(within(screen.getByTestId("bulk-cancel-blocked")).getByText("S-c")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "S-b iptal edilsin" }));
    fireEvent.click(screen.getByRole("button", { name: "1 sipariş iptal et" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(h.cancel).toHaveBeenCalledTimes(1);
    expect(h.cancel).toHaveBeenCalledWith("a", [], undefined, { quiet: true });
    expect(screen.getByTestId("bulk-cancel-result")).toHaveTextContent("1 iptal edildi, 1 iptal edilemedi.");
  });
});
