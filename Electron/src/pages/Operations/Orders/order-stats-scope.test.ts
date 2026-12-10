import { describe, expect, it } from "vitest";
import { orderHideFilters, orderStatsScopeLabel } from "./order-stats-scope";

const sp = (q = "") => new URLSearchParams(q);

describe("orderStatsScopeLabel", () => {
  it("varsayılan (tamamlananlar görünür) → TÜM SİPARİŞLER", () => {
    expect(orderStatsScopeLabel(sp(), { hideCompleted: false, showCancelled: false })).toBe("TÜM SİPARİŞLER");
  });
  it("tamamlananlar + iptaller gizli → AÇIK SİPARİŞLER", () => {
    expect(orderStatsScopeLabel(sp(), { hideCompleted: true, showCancelled: false })).toBe("AÇIK SİPARİŞLER");
  });
  it("iptaller görünürken ya da durum seçiliyken 'AÇIK' denmez", () => {
    expect(orderStatsScopeLabel(sp(), { hideCompleted: true, showCancelled: true })).toBe("TÜM SİPARİŞLER");
    expect(orderStatsScopeLabel(sp("filter[status]=COMPLETED"), { hideCompleted: true, showCancelled: false })).toBe("TÜM SİPARİŞLER");
  });
  it("tarih aralığı her şeyden önce gelir", () => {
    expect(orderStatsScopeLabel(sp("dateFrom=2026-12-01"), { hideCompleted: true, showCancelled: false })).toBe("SEÇİLİ TARİH ARALIĞI");
  });
});

describe("orderHideFilters", () => {
  it("bayrak kapalıyken taban aynen döner (bugünkü istek), açıkken hideCompleted eklenir", () => {
    const base = { hideCancelled: "true" };
    expect(orderHideFilters(base, false)).toBe(base);
    expect(orderHideFilters(base, true)).toEqual({ hideCancelled: "true", hideCompleted: "true" });
  });
});
