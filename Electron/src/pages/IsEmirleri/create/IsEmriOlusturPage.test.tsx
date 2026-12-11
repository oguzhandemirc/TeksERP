// Oluştur sayfası: zincir ayarı kapalıyken "Nereye" tek aşamaya kilitli + ayar yolu ipucu; açıkken zincir seçilir.
// Negatif sonda (2026-12-11): `effectiveTo`da `chainEnabled` yok sayılınca stages.test "zincir kapalıyken" kırmızı.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { IsEmriOlusturPage } from "./IsEmriOlusturPage";

const flags: { data: Record<string, unknown> } = { data: {} };
vi.mock("@/hooks/usePricingEnabled", () => ({
  useFeatureFlags: () => ({ data: { data: flags.data } }),
  useDokumaOrderLineLinkRequired: () => false,
}));
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: unknown) => unknown) => sel({ navigateActive: vi.fn() }) }));
vi.mock("@/components/layout/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/pages/Operations/useOperationsVisibility", () => ({ useOperationsVisibilityContext: () => ({ devereEnabled: true, dokumaEnabled: true, productionEnabled: true }) }));
vi.mock("@/pages/Operations/WeavingOrders/WeavingOrderFormFields", () => ({ FabricFields: () => <div data-testid="weaving-fields" />, PartyFields: () => null, PlanFields: () => null }));
vi.mock("@/pages/Operations/WeavingOrders/WeavingOrderLinesSection", () => ({ WeavingOrderLinesSection: () => <div data-testid="order-lines" /> }));
vi.mock("./WarpingSection", () => ({ WarpingSection: () => <div data-testid="warping-section" /> }));
vi.mock("./FinishingSection", () => ({ FinishingSection: () => <div data-testid="finishing-section" />, useRouteSequences: () => [] }));

beforeEach(() => {
  flags.data = {};
});

describe("İş emri oluştur sayfası", () => {
  it("⭐ zincir KAPALI: Nereye kilitli (= Nereden), ipucu ayar yolunu söyler; tek aşama dokuma", async () => {
    renderWithProviders(<IsEmriOlusturPage />);
    expect(screen.getByTestId("stage-from-WEAVING")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stage-to-FINISHING")).toBeDisabled();
    expect(screen.getByTestId("chain-off-hint")).toHaveTextContent(/zincir kapalı — /);
    expect(screen.getByTestId("weaving-fields")).toBeInTheDocument();
    expect(screen.queryByTestId("finishing-section")).toBeNull();
    expect(screen.getByTestId("create-submit")).toHaveTextContent("Oluştur");
    // Yalnız devere ayar kapalıyken de serbest (sözleşme) → Ana iş emri yolu.
    await userEvent.click(screen.getByTestId("stage-from-WARPING"));
    expect(screen.getByTestId("warping-section")).toBeInTheDocument();
    expect(screen.queryByTestId("weaving-fields")).toBeNull();
    expect(screen.getByTestId("create-submit")).toHaveTextContent("Önizle ve oluştur");
    // Tek aşama devere kullanıcıya "Ana iş emri" demez.
    expect(screen.getByTestId("create-mode")).toHaveTextContent("Devere iş emri — önce özet gösterilir");
    expect(screen.queryByText(/Ana iş emri/i)).toBeNull();
    expect(screen.getByRole("textbox", { name: "Not" })).toBeInTheDocument();
  });

  it("tek aşama terbiye bugünkü forma 'Devam' der", async () => {
    renderWithProviders(<IsEmriOlusturPage />);
    await userEvent.click(screen.getByTestId("stage-from-FINISHING"));
    expect(screen.getByTestId("finishing-legacy-note")).toBeInTheDocument();
    expect(screen.queryByTestId("finishing-section")).toBeNull();
    expect(screen.getByTestId("create-submit")).toHaveTextContent("Devam");
  });

  it("⭐ zincir AÇIK: Dokuma → Terbiye seçilir; iki bölüm + tek sipariş bağı + önizleme yolu", async () => {
    flags.data = { workOrderChainEnabled: true };
    renderWithProviders(<IsEmriOlusturPage />);
    expect(screen.queryByTestId("chain-off-hint")).toBeNull();
    await userEvent.click(screen.getByTestId("stage-to-FINISHING"));
    expect(screen.getByTestId("weaving-fields")).toBeInTheDocument();
    expect(screen.getByTestId("finishing-section")).toBeInTheDocument();
    expect(screen.getAllByTestId("order-lines")).toHaveLength(1);
    expect(screen.getByTestId("create-mode")).toHaveTextContent("2 aşamalı Ana iş emri");
    expect(screen.getByTestId("stage-to-WARPING")).toBeDisabled();
  });
});
