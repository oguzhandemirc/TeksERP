// Sayfa: yanıtta zincir anahtarı yoksa sütun başlığı yok, varsa var; satır tıkı detay panelini açar ve bağlı belge
// kendi ekranında açılır; monitör modu düğmeyle girer, Esc ile çıkar (panel açıkken Esc önce paneli kapatır).
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { OperasyonMerkeziPage } from "../OperasyonMerkeziPage";
import { toOpsPage } from "../service";
import type { OpsDetail, OpsRow } from "../types";
import { CHAIN, opsList, opsRow } from "./fixtures";

vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: ({ title, actions }: { title: string; actions?: ReactNode }) => <div><h1>{title}</h1>{actions}</div>,
}));
vi.mock("@/providers/PreferencesProvider", () => ({
  usePreferences: () => ({ prefs: { density: "comfortable" }, setPreference: vi.fn(), ready: true }),
}));
vi.mock("@/components/RefreshButton",() => ({ RefreshButton: () => null }));
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: () => true, isAdmin: false }) }));
const openSpy = vi.fn();
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useOpenTarget: () => openSpy, useOpenTopLevel: () => openSpy }));

const fetchOpsList = vi.fn();
const fetchOpsDetail = vi.fn();
vi.mock("../service", async (orig) => {
  const real = await orig<typeof import("../service")>();
  return { ...real, fetchOpsList: (...a: unknown[]) => fetchOpsList(...a), fetchOpsDetail: (...a: unknown[]) => fetchOpsDetail(...a) };
});

const listOf = (rows: OpsRow[]) => fetchOpsList.mockResolvedValue(toOpsPage(opsList(rows), 100));
const DETAIL: OpsDetail = { line: opsRow(), belgeler: { terbiye: [{ id: "t1", no: "TE-0003", status: "PLANNED" }] }, sevkiyatlar: [] };
const headers = () => Array.from(document.querySelectorAll("th")).map((h) => h.textContent ?? "");

beforeEach(() => {
  fetchOpsList.mockReset();
  fetchOpsDetail.mockReset().mockResolvedValue(DETAIL);
  openSpy.mockReset();
});

describe("Operasyon Merkezi sayfası", () => {
  it("⭐ zincir anahtarı yoksa sütun başlığı çizilmez", async () => {
    listOf([opsRow()]);
    renderWithProviders(<OperasyonMerkeziPage />);
    await screen.findByText("SP-0001");
    expect(headers().some((h) => h.includes("Kalan"))).toBe(true);
    expect(headers().some((h) => /Devere|Dokuma|Terbiye/.test(h))).toBe(false);
  });

  it("⭐ zincir anahtarları varsa sütunlar görünür; son güncelleme fabrika saatinde", async () => {
    listOf([opsRow({ ...CHAIN })]);
    renderWithProviders(<OperasyonMerkeziPage />);
    await waitFor(() => expect(headers().some((h) => h.includes("Terbiye"))).toBe(true));
    expect(headers().some((h) => h.includes("Devere"))).toBe(true);
    expect(screen.getByTestId("ops-updated").textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it("⭐ sütun varlığı yanıtın `columns`ından: boş sonuçta da zincir sütunları durur", async () => {
    fetchOpsList.mockResolvedValue(toOpsPage({ ...opsList([]), columns: { devere: true, dokuma: true, terbiye: false } }, 100));
    renderWithProviders(<OperasyonMerkeziPage />);
    await waitFor(() => expect(headers().some((h) => h.includes("Dokuma"))).toBe(true));
    expect(headers().some((h) => h.includes("Devere"))).toBe(true);
    expect(headers().some((h) => h.includes("Terbiye"))).toBe(false);
  });

  it("⭐ satır tıkı detay panelini açar; bağlı belge kendi ekranında açılır", async () => {
    listOf([opsRow()]);
    renderWithProviders(<OperasyonMerkeziPage />);
    fireEvent.click(await screen.findByText("SP-0001"));
    const group = await screen.findByTestId("ops-group-terbiye");
    fireEvent.click(within(group).getByText("TE-0003"));
    expect(openSpy).toHaveBeenCalledWith("/operations/work-orders/t1", expect.anything());
  });

  it("liste hatasında sunucunun cümlesi basılır (ör. OPS_FILTER_FORBIDDEN)", async () => {
    fetchOpsList.mockRejectedValue({
      response: { status: 403, data: { success: false, message: "İstasyon süzgeci için iş emri okuma izni gerekir", details: { code: "OPS_FILTER_FORBIDDEN" } } },
    });
    renderWithProviders(<OperasyonMerkeziPage />);
    expect(await screen.findByText("İstasyon süzgeci için iş emri okuma izni gerekir")).toBeTruthy();
  });

  it("⭐ monitör modu: düğme girer, Esc çıkar", async () => {
    listOf([opsRow()]);
    renderWithProviders(<OperasyonMerkeziPage />);
    await screen.findByText("SP-0001");
    const root = screen.getByTestId("ops-root");
    expect(root.dataset.monitor).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: /Monitör modu/ }));
    expect(root.dataset.monitor).toBe("1");
    expect(screen.getByRole("button", { name: /Monitör modundan çık/ })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(root.dataset.monitor).toBe("0"));
  });
});
