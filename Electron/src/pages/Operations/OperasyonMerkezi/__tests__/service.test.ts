// Süzgeç → uç parametresi çevirisi (`.strict()` uç: yalnız tanınan anahtar gider), termin fabrika günü, cursor,
// limit tavanı; sayfa uyarlaması; risk çipi aç/kapa.
import { describe, expect, it } from "vitest";
import { factoryDayEndIso, factoryDayStartIso } from "@/lib/factory-time";
import { opsQueryString, toOpsPage, OPS_MAX_LIMIT } from "../service";
import { toggleRisk } from "../OpsSummaryBand";
import { opsList, opsRow } from "./fixtures";

const parse = (s: string) => Object.fromEntries(new URLSearchParams(s));

describe("opsQueryString", () => {
  it("⭐ süzgeçler uç parametresine çevrilir; tanınmayan süzgeç GİTMEZ", () => {
    const q = parse(
      opsQueryString({
        limit: 50,
        filters: { customerId: "a,b", risk: ["GECIKTI", "RISKLI"], asama: "DOKUMA", istasyon: "s1", status: "OPEN" },
        search: "  SP-1 ",
      }),
    );
    expect(q).toEqual({ customerId: "a,b", risk: "GECIKTI,RISKLI", asama: "DOKUMA", istasyon: "s1", q: "SP-1", limit: "50" });
  });

  it("⭐ termin aralığı fabrika GÜNÜ olarak gider (YYYY-AA-GG)", () => {
    const q = parse(opsQueryString({ limit: 50, filters: {}, dateField: "deadline", dateFrom: factoryDayStartIso("2026-12-01"), dateTo: factoryDayEndIso("2026-12-31") }));
    expect(q.terminFrom).toBe("2026-12-01");
    expect(q.terminTo).toBe("2026-12-31");
  });

  it("başka tarih alanı termin sayılmaz", () => {
    const q = parse(opsQueryString({ limit: 50, filters: {}, dateField: "createdAt", dateFrom: factoryDayStartIso("2026-12-01") }));
    expect(q.terminFrom).toBeUndefined();
  });

  it("⭐ cursor taşınır; limit uç tavanına kırpılır; boş süzgeç yazılmaz", () => {
    const q = parse(opsQueryString({ limit: 500, filters: { risk: "", customerId: [] }, cursor: "abc" }));
    expect(q).toEqual({ cursor: "abc", limit: String(OPS_MAX_LIMIT) });
  });
});

describe("toOpsPage", () => {
  it("satır kimliği lineId; nextCursor → hasMore; özet/damga taşınır", () => {
    const r = { ...opsList([opsRow({ lineId: "x9" })]), nextCursor: "n2" };
    const p = toOpsPage(r, 100);
    expect(p.data[0]!.id).toBe("x9");
    expect(p.pagination).toEqual({ nextCursor: "n2", hasMore: true, limit: 100 });
    expect(p.summary.toplam).toBe(1);
    expect(p.guncellendi).toBe(r.guncellendi);
    expect(toOpsPage({ ...r, nextCursor: null, warnings: undefined }, 100).pagination.hasMore).toBe(false);
  });
});

describe("toggleRisk", () => {
  it("ekler, çıkarır, boşta anahtarı siler", () => {
    expect(toggleRisk(null, "GECIKTI")).toBe("GECIKTI");
    expect(toggleRisk("GECIKTI", "RISKLI")).toBe("GECIKTI,RISKLI");
    expect(toggleRisk("GECIKTI,RISKLI", "GECIKTI")).toBe("RISKLI");
    expect(toggleRisk("RISKLI", "RISKLI")).toBeNull();
  });
});
