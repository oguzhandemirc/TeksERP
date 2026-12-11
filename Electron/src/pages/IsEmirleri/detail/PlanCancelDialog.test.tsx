// Ana iş emri iptali: önizleme HER alt belgeyi listeler, kayıt kayıt seçilir; yalnız seçilenler gider; başlamış varsa kilitli.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { PlanCancelPreview } from "../types";
import { PlanCancelDialog } from "./PlanCancelDialog";

const preview: { v: PlanCancelPreview } = { v: { cancellable: [], blocking: [] } };
const cancelPlan = vi.fn();
vi.mock("../service", () => ({
  IS_EMIRLERI_QUERY_KEY: "is-emirleri",
  PLAN_DETAIL_QUERY_KEY: "production-plan",
  isEmriService: { cancelPreview: () => Promise.resolve(preview.v), cancelPlan: (id: string, ids: string[], reason: string) => cancelPlan(id, ids, reason) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

beforeEach(() => {
  cancelPlan.mockReset();
  cancelPlan.mockResolvedValue({ success: true, data: { cancelled: [], planCancelled: false } });
  preview.v = {
    cancellable: [
      { kind: "WEAVING_ORDER", id: "w1", number: "DK1", status: "PLANNED" },
      { kind: "WORK_ORDER", id: "t1", number: "IE1", status: "PLANNED" },
    ],
    blocking: [],
  };
});

describe("Ana iş emri iptali", () => {
  it("⭐ her alt belge listelenir; birinin seçimi kaldırılınca yalnız diğeri gönderilir", async () => {
    const onClose = vi.fn();
    renderWithProviders(<PlanCancelDialog planId="p1" planNumber="AE1" onClose={onClose} />);
    expect(await screen.findAllByTestId("cancel-row")).toHaveLength(2);
    await userEvent.click(screen.getByRole("checkbox", { name: "IE1 seç" }));
    const confirm = screen.getByRole("button", { name: /Seçilen 1 iş emrini iptal et/ });
    expect(confirm).toBeDisabled(); // sebep zorunlu
    await userEvent.type(screen.getByTestId("cancel-reason"), "müşteri vazgeçti");
    await userEvent.click(confirm);
    await waitFor(() => expect(cancelPlan).toHaveBeenCalledWith("p1", ["w1"], "müşteri vazgeçti"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("⭐ başlamış alt belge varsa listede görünür ve iptal kilitli", async () => {
    preview.v = { cancellable: [{ kind: "WORK_ORDER", id: "t1", number: "IE1", status: "PLANNED" }], blocking: [{ kind: "WEAVING_ORDER", id: "w1", number: "DK1", status: "IN_PROGRESS" }] };
    renderWithProviders(<PlanCancelDialog planId="p1" planNumber="AE1" onClose={vi.fn()} />);
    expect(await screen.findByTestId("cancel-row-blocked")).toHaveTextContent("DK1");
    expect(screen.getByTestId("cancel-blocking-note")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /iptal et/ })).toBeDisabled();
  });
});
