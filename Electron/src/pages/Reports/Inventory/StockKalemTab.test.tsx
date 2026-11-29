import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { REPORT_BY_KEY } from "@/lib/report-catalog";
import type { ReportExportSpec } from "../_components/reportExport";
import { REPORT_EXTRA_TABS } from "../_v2/ReportV2Page";
import { StockKalemTab } from "./StockKalemTab";
import { buildStockKalemExport, kalemErrorText, KALEM_SERVER_OUTDATED, type StockKalem, type StockKalemRoll } from "./stockKalem";

const get = vi.fn();
vi.mock("@/services/apiClient", () => ({ default: { get: (...a: unknown[]) => get(...a) } }));

const kalem: StockKalem = {
  totals: { hamCount: 3, hamQty: 180, bitmisCount: 3, bitmisQty: 140 },
  ham: [{ key: "i1", itemId: "i1", itemName: "TÜL A", count: 3, qty: 180 }],
  bitmis: [
    { key: "i1|280|c1|2K", itemId: "i1", itemName: "TÜL A", width: 280, colorId: "c1", colorName: "Kırmızı", foldType: "2K", foldName: "2 Kat", count: 2, qty: 100 },
    { key: "i1|300|c2|", itemId: "i1", itemName: "TÜL A", width: 300, colorId: "c2", colorName: "Mavi", foldType: null, foldName: null, count: 1, qty: 40 },
  ],
};
const roll = (o: Partial<StockKalemRoll>): StockKalemRoll => ({
  rollId: "r", barcode: "T-1", kalemKey: "i1|280|c1|2K", qty: 50, weightKg: null, batchNumber: "P01", warehouseName: "Ana depo", days: 12.7, shelfDay: null, ...o,
});
const rolls = [roll({ rollId: "r1", barcode: "T-1" }), roll({ rollId: "r2", barcode: "T-2", qty: 50 })];

function serve(url: string) {
  if (url.startsWith("/api/reports/inventory/scorecard/kalem/toplar")) {
    return Promise.resolve({ data: { success: true, data: { ham: [], bitmis: rolls }, ...(url.includes("kalem=") ? { suzgec: { kalem: "x", dusenSatir: 4 } } : {}) } });
  }
  const filtered = url.includes("filtre=");
  const data = filtered ? { ...kalem, bitmis: kalem.bitmis.slice(1) } : kalem;
  return Promise.resolve({ data: { success: true, data, ...(filtered ? { suzgec: { filtre: "mavi", dusenSatir: 2 } } : {}) } });
}

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let builder: () => ReportExportSpec | null = () => null;
  render(
    <QueryClientProvider client={qc}>
      <StockKalemTab onExportBuilder={(b) => (builder = b)} />
    </QueryClientProvider>,
  );
  return () => builder();
}

describe("Depo raporu — Kalem ve top sekmesi", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation((url: string) => serve(url));
  });

  it("Depo raporu ek sekmeyi taşır; katalog kalem/toplar ucunu beyan eder", () => {
    expect(REPORT_EXTRA_TABS["inventory/depo"]?.label).toBe("Kalem ve top");
    expect(REPORT_BY_KEY.get("inventory/scorecard")?.uc).toContain("/api/reports/inventory/scorecard/kalem/toplar");
  });

  it("filtre SUNUCUYA gider (istemci süzmez) ve kesilen satır sayısı yazılır", async () => {
    mount();
    await screen.findByText("Kırmızı");
    fireEvent.change(screen.getByLabelText("Filtre"), { target: { value: "mavi" } });
    await waitFor(() => expect(get).toHaveBeenCalledWith("/api/reports/inventory/scorecard/kalem?filtre=mavi", expect.anything()));
    await screen.findByText("Filtre 2 satırı gizledi.");
    expect(screen.queryByText("Kırmızı")).toBeNull();
  });

  it("kalem satırına tıklayınca o kalemin topları sunucu filtresiyle açılır; Excel/PDF top tablosunu basar", async () => {
    const spec = mount();
    fireEvent.click(await screen.findByText("Kırmızı"));
    await screen.findByText("T-2");
    const call = get.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/toplar"));
    expect(call).toContain("bolum=bitmis");
    expect(call).toContain(`kalem=${encodeURIComponent("i1|280|c1|2K")}`);
    expect(screen.getByText("Kalem: TÜL A · 280 cm · Kırmızı · 2 Kat")).toBeTruthy();
    await waitFor(() => expect(spec()?.tables[0]?.name).toBe("Bitmiş toplar"));
    const s = spec()!;
    expect(s.meta).toContain("FİLTRE — Kalem: TÜL A · 280 cm · Kırmızı · 2 Kat");
    expect(s.tables[0]!.rows.map((r) => r.barcode)).toEqual(["T-1", "T-2"]);
    expect(s.tables[0]!.rows[0]).toMatchObject({ kalem: "TÜL A · 280 cm · Kırmızı · 2 Kat", days: 12 });
    expect(s.tables[0]!.totalRow).toEqual({ barcode: "TOPLAM", kalem: "2 top", qty: 100 });
  });

  it("kalem görünümü spec'i: filtresizde sunucu toplamı, filtreli görünen satırların toplamı", () => {
    const ctx = { bolum: "bitmis" as const, gorunum: "kalem" as const, filtre: "", kalemAdi: null };
    expect(buildStockKalemExport(ctx, kalem, undefined)!.tables[0]!.totalRow).toEqual({ itemName: "TOPLAM", count: 3, qty: 140 });
    const f = buildStockKalemExport({ ...ctx, filtre: "mavi" }, { ...kalem, bitmis: kalem.bitmis.slice(1) }, undefined)!;
    expect(f.tables[0]!.totalRow).toEqual({ itemName: "TOPLAM", count: 1, qty: 40 });
    expect(f.meta).toContain('FİLTRE — Metin: "mavi"');
    expect(buildStockKalemExport(ctx, undefined, undefined)).toBeNull();
  });

  it("404 eski sunucu cümlesine döner", () => {
    expect(kalemErrorText({ response: { status: 404 } })).toBe(KALEM_SERVER_OUTDATED);
    expect(kalemErrorText(null)).toBe("Sunucuya ulaşılamıyor.");
  });
});
