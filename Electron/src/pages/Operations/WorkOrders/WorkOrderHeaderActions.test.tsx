// İE başlığı gruplu eylemler: menü klavyeyle açılır ve seçim onAction'a gider; tek öğeli grup düz düğme; boş grup yok.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkOrderHeaderActions } from "./WorkOrderHeaderActions";
import type { HeaderActionId, HeaderActionVisibility } from "./header-actions";

const ALL: HeaderActionId[] = [
  "addBatch", "fasonReceive", "linkOrder", "unlinkOrder", "changeColor",
  "changeWidth", "documents", "events", "finish",
];
const vis = (on: HeaderActionId[]): HeaderActionVisibility =>
  Object.fromEntries(ALL.map((a) => [a, on.includes(a)])) as HeaderActionVisibility;

describe("WorkOrderHeaderActions", () => {
  it("§1 Kayıtlar menüsü klavyeyle açılır; Hareketler seçilince onAction('events')", async () => {
    const onAction = vi.fn();
    render(<WorkOrderHeaderActions visible={vis(ALL)} onAction={onAction} />);
    const trigger = screen.getByTestId("wo-actions-kayitlar");
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent?.trim())).toEqual(["Belgeler", "Hareketler"]);
    await userEvent.click(screen.getByTestId("wo-action-events"));
    expect(onAction).toHaveBeenCalledWith("events");
  });

  it("§2 Durum tek düğme: Bitir (yıkıcı ton) → onAction('finish'); eski Kapat/İptal Et yok", async () => {
    const onAction = vi.fn();
    render(<WorkOrderHeaderActions visible={vis(["documents", "events", "finish"])} onAction={onAction} />);
    expect(screen.queryByTestId("wo-actions-durum")).toBeNull();
    expect(screen.queryByTestId("wo-actions-uretim")).toBeNull();
    expect(screen.queryByText("Kapat")).toBeNull();
    expect(screen.queryByText("İptal Et")).toBeNull();
    const bitir = screen.getByTestId("wo-action-finish");
    expect(bitir.textContent).toContain("Bitir");
    expect(bitir.className).toContain("bg-destructive");
    await userEvent.click(bitir);
    expect(onAction).toHaveBeenCalledWith("finish");
    expect(screen.getByTestId("wo-actions-kayitlar")).toBeTruthy();
  });
});
