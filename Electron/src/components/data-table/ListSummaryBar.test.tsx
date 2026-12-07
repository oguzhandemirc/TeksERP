import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ListSummaryBar, listSummaryFooter } from "./ListSummaryBar";
import {
  movementSummaryItems,
  sackSummaryItems,
  shipmentSummaryItems,
  workOrderSummaryHint,
  workOrderSummaryItems,
} from "./list-summary-items";

describe("ListSummaryBar", () => {
  it("sayıları ayırıcısız basar, birim ve uyarı rengini taşır", () => {
    render(<ListSummaryBar items={[{ key: "m", value: 62990.25, unit: "m" }, { key: "u", label: "Tartılmamış", value: 2, unit: "çuval", warn: true }]} />);
    expect(screen.getByText(/Filtreye göre toplam/)).toBeTruthy();
    expect(screen.getByTestId("list-summary-m").textContent).toBe("62990,3 m");
    expect(screen.getByTestId("list-summary-u").textContent).toBe("Tartılmamış 2 çuval");
  });

  it("hepsi sıfırsa ya da öğe yoksa çizilmez", () => {
    const { container } = render(<ListSummaryBar items={[{ key: "a", value: 0, unit: "m" }]} />);
    expect(container.innerHTML).toBe("");
  });

  it("ikinci ölçü (cont) ' · ' ile bağlanır", () => {
    render(<ListSummaryBar items={[{ key: "a", label: "Çıkan", value: 10, unit: "m" }, { key: "b", value: 2, unit: "top", cont: true }]} />);
    expect(screen.getByTestId("list-summary-b").textContent).toBe("· 2 top");
  });
});

describe("listSummaryFooter", () => {
  const sack = { sackCount: 3, rollCount: 3, totalQty: 29.5, totalKg: 29.5, unweighedCount: 1, matchRollCount: null, matchQty: null };
  it("eski backend (summary yok) → undefined; alt çubukta boş ayraç kalmaz", () => {
    expect(listSummaryFooter({ pages: [{ data: [] }] }, sackSummaryItems, "x")).toBeUndefined();
    expect(listSummaryFooter(undefined, sackSummaryItems, "x")).toBeUndefined();
  });
  it("hepsi sıfır → undefined; dolu → şerit", () => {
    const zero = { ...sack, sackCount: 0, rollCount: 0, totalQty: 0, totalKg: 0, unweighedCount: 0 };
    expect(listSummaryFooter({ pages: [{ summary: zero }] }, sackSummaryItems, "x")).toBeUndefined();
    expect(listSummaryFooter({ pages: [{ summary: sack }] }, sackSummaryItems, "x")).toBeTruthy();
  });
});

describe("list-summary-items", () => {
  it("iş emri: hedefi hiç girilmemişse Hedef öğesi yok; açıklama hedefsiz sayıyı söyler", () => {
    const keys = (s: Parameters<typeof workOrderSummaryItems>[0]) => workOrderSummaryItems(s).map((i) => i.key);
    expect(keys({ count: 2, targetMeters: 0, withoutTarget: 2, producedMeters: 5, producedRolls: 1 })).not.toContain("target");
    expect(keys({ count: 2, targetMeters: 100, withoutTarget: 1, producedMeters: 5, producedRolls: 1 })).toContain("target");
    expect(workOrderSummaryHint({ count: 2, targetMeters: 100, withoutTarget: 1, producedMeters: 5, producedRolls: 1 })).toMatch(/1 kayıtta hedef yok/);
  });
  it("çuval: tartılmamış yalnız >0 iken, eşleşen yalnız içerik süzgecinde", () => {
    const base = { sackCount: 1, rollCount: 1, totalQty: 1, totalKg: 1, unweighedCount: 0, matchRollCount: null, matchQty: null };
    expect(sackSummaryItems(base).map((i) => i.key)).toEqual(["sacks", "rolls", "meters", "kg"]);
    expect(sackSummaryItems({ ...base, unweighedCount: 1, matchRollCount: 1, matchQty: 2 }).map((i) => i.key)).toContain("matchRolls");
  });
  it("depo hareketi: depo yoksa yön kovası yerine toplam", () => {
    expect(movementSummaryItems({ count: 5, totalQty: 10, in: null, out: null }).map((i) => i.key)).toEqual(["count", "meters"]);
    expect(movementSummaryItems({ count: 5, totalQty: 10, in: { count: 2, qty: 6 }, out: { count: 3, qty: 4 } }).map((i) => i.key)).toEqual(["in", "inMeters", "out", "outMeters"]);
  });
  it("sevkiyat: eski backend top/yük birimi göndermezse öğe düşer", () => {
    expect(shipmentSummaryItems({ shipmentCount: 1, totalMeters: 5, totalKg: 1 }).map((i) => i.key)).toEqual(["shipments", "meters", "kg"]);
    expect(shipmentSummaryItems({ shipmentCount: 1, totalMeters: 5, totalKg: 1, rollCount: 2, sackCount: 1 }).map((i) => i.key)).toEqual(["shipments", "sacks", "rolls", "meters", "kg"]);
  });
});
