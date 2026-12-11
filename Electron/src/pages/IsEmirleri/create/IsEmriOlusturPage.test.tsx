// Oluştur sayfası: "Hangi iş?" tek satır; zincir kapalıyken tek seçim, açıkken bitişik aralık çoklu seçilir.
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
  it("⭐ zincir KAPALI: tek satır tek seçim (radyo), ayar ipucu yok; tek aşama dokuma", async () => {
    renderWithProviders(<IsEmriOlusturPage />);
    expect(screen.getByTestId("stage-WEAVING")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stage-WEAVING")).toHaveAttribute("role", "radio");
    expect(screen.queryByTestId("chain-off-hint")).toBeNull();
    expect(screen.getByTestId("weaving-fields")).toBeInTheDocument();
    expect(screen.queryByTestId("finishing-section")).toBeNull();
    expect(screen.getByTestId("create-mode")).toHaveTextContent("Dokuma iş emri");
    expect(screen.getByTestId("create-submit")).toHaveTextContent("Oluştur");
    // Kapalıyken Terbiye'ye basmak aralık değil, yer değiştirme.
    await userEvent.click(screen.getByTestId("stage-FINISHING"));
    expect(screen.getByTestId("stage-WEAVING")).toHaveAttribute("aria-checked", "false");
    await userEvent.click(screen.getByTestId("stage-WARPING"));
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
    await userEvent.click(screen.getByTestId("stage-FINISHING"));
    expect(screen.getByTestId("finishing-legacy-note")).toBeInTheDocument();
    expect(screen.queryByTestId("finishing-section")).toBeNull();
    expect(screen.getByTestId("create-submit")).toHaveTextContent("Devam");
  });

  it("⭐ zincir AÇIK: Dokuma + Terbiye çoklu seçilir; ok vurgulanır, özet satırı, iki bölüm + tek sipariş bağı", async () => {
    flags.data = { workOrderChainEnabled: true };
    renderWithProviders(<IsEmriOlusturPage />);
    await userEvent.click(screen.getByTestId("stage-FINISHING"));
    expect(screen.getByTestId("stage-WEAVING")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stage-arrow-FINISHING")).toHaveAttribute("data-active", "true");
    expect(screen.getByTestId("stage-arrow-WEAVING")).toHaveAttribute("data-active", "false");
    expect(screen.getByTestId("stage-range-summary")).toHaveTextContent("Dokuma → Terbiye: 2 iş emri tek seferde açılır");
    expect(screen.getByTestId("weaving-fields")).toBeInTheDocument();
    expect(screen.getByTestId("finishing-section")).toBeInTheDocument();
    expect(screen.getAllByTestId("order-lines")).toHaveLength(1);
    expect(screen.getByTestId("create-mode")).toHaveTextContent("Dokuma → Terbiye — önce özet gösterilir");
  });

  it("zincir AÇIK: uçlar seçilince orta otomatik eklenir; ortadaki kalkınca uçtaki de düşer", async () => {
    flags.data = { workOrderChainEnabled: true };
    renderWithProviders(<IsEmriOlusturPage />);
    await userEvent.click(screen.getByTestId("stage-WARPING"));
    await userEvent.click(screen.getByTestId("stage-FINISHING"));
    for (const s of ["WARPING", "WEAVING", "FINISHING"]) expect(screen.getByTestId(`stage-${s}`)).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByTestId("stage-WEAVING"));
    expect(screen.getByTestId("stage-WARPING")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stage-WEAVING")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("stage-FINISHING")).toHaveAttribute("aria-checked", "false");
  });
});
