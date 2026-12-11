// Birleşik liste: sekme modüle göre, sekme seçimi sunucu `tur`u; Ana iş emri katlanır; satır doğru detaya gider.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { IsEmriListQuery, IsEmriRow } from "../types";
import { IsEmirleriPage, listTabs, summaryItems } from "./IsEmirleriPage";
import { rowQuantityText } from "../labels";

const navigateActive = vi.fn();
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: unknown) => unknown) => sel({ navigateActive }) }));
vi.mock("@/components/layout/PageHeader", () => ({ PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => <div><h1>{title}</h1>{actions}</div> }));
vi.mock("@/pages/Operations/Kartela/KartelaDispatchDialog", () => ({ KartelaDispatchDialog: () => <div data-testid="kartela-dialog" /> }));
vi.mock("@/pages/Operations/useOperationsVisibility", () => ({ useOperationsVisibilityContext: () => ({ devereEnabled: false, dokumaEnabled: true, productionEnabled: true }) }));
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: () => true, hasAnyPermission: () => true }) }));

const child = (kind: IsEmriRow["kind"], id: string, number: string): IsEmriRow => ({
  kind, id, number, title: "Tül 280", status: "PLANNED", statusGroup: "PLANNED", customerName: null, quantityLabel: "1.000 m",
  plannedEndDate: null, createdAt: "2026-12-11T08:00:00Z", planId: "p1", planNumber: "AE1",
});
const plan: IsEmriRow = { ...child("PLAN", "p1", "AE1"), planId: null, planNumber: null, children: [child("WEAVING_ORDER", "w1", "DK1"), child("WORK_ORDER", "t1", "IE1")] };
const list = vi.fn();
vi.mock("../service", () => ({
  IS_EMIRLERI_QUERY_KEY: "is-emirleri",
  isEmriService: { list: (q: IsEmriListQuery) => list(q) },
}));

beforeEach(() => {
  navigateActive.mockReset();
  list.mockReset();
  list.mockResolvedValue({ items: [plan], nextCursor: null, summary: { toplam: 1, planlandi: 1, uretimde: 0, bitti: 0, iptal: 0 } });
});

describe("İş Emirleri listesi", () => {
  it("⭐ sekmeler: Tümü + modülü açık VE okuma izni olan türler (izinsiz tür sunucuda 403)", () => {
    const all = () => true;
    expect(listTabs({ devereEnabled: false, dokumaEnabled: true }, all).map((t) => t.label)).toEqual(["Tümü", "Dokuma", "Terbiye"]);
    expect(listTabs({ devereEnabled: true, dokumaEnabled: true }, all).map((t) => t.key)).toEqual(["TUMU", "DEVERE", "DOKUMA", "TERBIYE"]);
    const onlyWeaving = (p: string) => p === "weavingorder:read";
    expect(listTabs({ devereEnabled: true, dokumaEnabled: true }, onlyWeaving).map((t) => t.key)).toEqual(["TUMU", "DOKUMA"]);
  });

  it("⭐ Tümü'de Ana iş emri tek satır; ok aşamaları açar/kapar; tıklama doğru detaya", async () => {
    renderWithProviders(<IsEmirleriPage />);
    expect(await screen.findByText("AE1")).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ tur: "TUMU", durum: "ACIK", cursor: null }));
    expect(screen.queryAllByTestId("is-emri-child-row")).toHaveLength(0);
    await userEvent.click(screen.getByTestId("is-emri-toggle"));
    expect(screen.getAllByTestId("is-emri-child-row")).toHaveLength(2);
    expect(navigateActive).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText("IE1"));
    expect(navigateActive).toHaveBeenLastCalledWith("/operations/work-orders/t1");
    await userEvent.click(screen.getByText("AE1"));
    expect(navigateActive).toHaveBeenLastCalledWith("/is-emirleri/p1");
    await userEvent.click(screen.getByTestId("is-emri-toggle"));
    expect(screen.queryAllByTestId("is-emri-child-row")).toHaveLength(0);
    expect(within(screen.getByTestId("is-emri-summary")).getByText("Planlandı")).toBeInTheDocument();
  });

  it("⭐ sekme seçimi sunucuya `tur` olarak gider (süzme sunucuda)", async () => {
    renderWithProviders(<IsEmirleriPage />);
    await screen.findByText("AE1");
    await userEvent.click(screen.getByRole("tab", { name: "Dokuma" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ tur: "DOKUMA" })));
  });

  it("özet şeridi süzgece uyar: Açık olanlarda Bitti/İptal yok, Biten/iptal'de Planlandı/Üretimde yok", () => {
    const s = { toplam: 3, planlandi: 1, uretimde: 2, bitti: 0, iptal: 0 };
    expect(summaryItems(s, "ACIK").map((i) => i.key)).toEqual(["toplam", "planlandi", "uretimde"]);
    expect(summaryItems(s, "KAPALI").map((i) => i.key)).toEqual(["toplam", "bitti", "iptal"]);
    expect(summaryItems(s, "TUMU")).toHaveLength(5);
  });

  it("miktar Operasyon Merkezi biçiminde; Ne sütunu türü tekrarlamaz; ana iş emri yoksa ok sütunu yok", async () => {
    expect(rowQuantityText({ quantityM: 510.204, beamCount: null, quantityLabel: "510,204 m" })).toBe("510,2 m");
    expect(rowQuantityText({ quantityM: 1000, beamCount: 2, quantityLabel: null })).toBe("2 levent · 1000 m");
    expect(rowQuantityText({ quantityLabel: "eski sunucu" })).toBe("eski sunucu");
    const dk: IsEmriRow = { ...child("WEAVING_ORDER", "w9", "DK9"), title: "Dokuma · Tül 280", subject: "Tül 280", quantityM: 510.204, beamCount: null, planId: null, planNumber: null };
    list.mockResolvedValue({ items: [dk], nextCursor: null, summary: { toplam: 1, planlandi: 1, uretimde: 0, bitti: 0, iptal: 0 } });
    renderWithProviders(<IsEmirleriPage />);
    const row = await screen.findByTestId("is-emri-row");
    expect(within(row).getByText("Tül 280")).toBeInTheDocument();
    expect(within(row).getByText("510,2 m")).toBeInTheDocument();
    expect(row.querySelectorAll("td")).toHaveLength(7);
    expect(screen.queryByLabelText("Aç / kapa")).toBeNull();
  });

  it("kartela kısayolu mevcut diyaloğu açar; 'İş emri oluştur' yeni sayfaya gider", async () => {
    renderWithProviders(<IsEmirleriPage />);
    await userEvent.click(screen.getByTestId("is-emri-kartela"));
    expect(screen.getByTestId("kartela-dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("is-emri-new"));
    expect(navigateActive).toHaveBeenCalledWith("/is-emirleri/yeni");
  });
});
