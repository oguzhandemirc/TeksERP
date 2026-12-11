import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChainWaitingBanner } from "./ChainWaitingBanner";
import type { WorkOrder } from "./types";

const wo = (chainWaiting: WorkOrder["chainWaiting"]): WorkOrder => ({ id: "w", chainWaiting }) as unknown as WorkOrder;

describe("Zincir önerisi (Y3, D6)", () => {
  it("bekleyen top varsa sayı ve dokuma no yazılır, Parti Ekle tetiklenir", () => {
    const onAdd = vi.fn();
    render(<ChainWaitingBanner wo={wo({ weavingOrderId: "d", weavingOrderNumber: "DK-7", count: 3 })} onAddBatch={onAdd} />);
    expect(screen.getByRole("status")).toHaveTextContent("Bu dokumadan (DK-7) 3 top stokta bekliyor.");
    fireEvent.click(screen.getByRole("button", { name: /Parti Ekle/ }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("sayı 0, alan null ya da eski backend (alan yok) → çizilmez", () => {
    const { container: a } = render(<ChainWaitingBanner wo={wo({ weavingOrderId: "d", weavingOrderNumber: "DK-7", count: 0 })} />);
    const { container: b } = render(<ChainWaitingBanner wo={wo(null)} />);
    const { container: c } = render(<ChainWaitingBanner wo={wo(undefined)} />);
    expect(a.innerHTML + b.innerHTML + c.innerHTML).toBe("");
  });

  it("Parti Ekle izni yoksa düğme çizilmez, bilgi kalır", () => {
    render(<ChainWaitingBanner wo={wo({ weavingOrderId: "d", weavingOrderNumber: "DK-7", count: 2 })} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("2 top");
  });
});
