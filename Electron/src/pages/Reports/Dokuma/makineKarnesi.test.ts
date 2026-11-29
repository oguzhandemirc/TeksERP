import { describe, expect, it } from "vitest";
import { KIRILIMLAR, MAKINE_COLUMNS, buildMakineKarnesiExport, kirilimColumns, pctText, scoreText, sourceNotes, sourceText, type KarneOlcu, type MakineKarnesiReport } from "./makineKarnesi";

const olcu: KarneOlcu = {
  top: 2, metre: 300, kusur: 8, toplamPuan: 18, yuzM2Puan: 4, birinciKalitePct: 33.3,
  kaynak: { muayeneliTop: 1, sahaTop: 1, tahminiKusur: 1, puansizKusur: 1, enBilinmeyenTop: 0 },
};
const report: MakineKarnesiReport = {
  satirlar: [{ machine: { id: "m1", code: "T01", name: "Tezgâh 1" }, ...olcu }],
  ozet: olcu,
  kirilimlar: { kumas: [{ key: "k1", ad: "Tül", ...olcu }], vardiya: [], dokumaci: [] },
  meta: { atanmamis: { top: 1, metre: 70 }, birinciKaliteRolu: true, vardiyaNotu: "not", secenekler: { machineId: [], itemId: [], vardiya: [], dokumaciId: [] } },
};

describe("makine karnesi kolonları", () => {
  it("skor ve oran sunucudan; ölçülemeyen değer sıfır değil beyandır", () => {
    expect(scoreText(4)).toContain("4");
    expect(scoreText(null)).toBe("Ölçülemedi");
    expect(pctText(null)).toBe("—");
  });
  it("puan tahmini açıkça 'kusur türü varsayılanı' yazar", () => {
    expect(sourceText(olcu.kaynak)).toContain("kusur türü varsayılanı");
    expect(sourceText({ ...olcu.kaynak, tahminiKusur: 0, puansizKusur: 0 })).not.toContain("tahmin");
    const notes = sourceNotes(report);
    expect(notes.some((n) => n.startsWith("Puan tahmini"))).toBe(true);
    expect(notes.some((n) => n.includes("tezgâha bağlanmamış"))).toBe(true);
  });
  it("dışa aktarım ekranla aynı kolon listesinden; kırılım tabloları da kâğıtta; uyarılar meta satırında", () => {
    const spec = buildMakineKarnesiExport({ report, range: { from: "2026-11-01", to: "2026-11-29" }, filterNotes: ["Tezgâh: T01"] });
    expect(spec.tables[0]!.columns.map((c) => c.key)).toEqual(MAKINE_COLUMNS.map((c) => c.key));
    expect(spec.tables[0]!.rows[0]!.tezgah).toBe("T01 · Tezgâh 1");
    expect(spec.tables).toHaveLength(1 + KIRILIMLAR.length);
    expect(spec.tables[1]!.columns.map((c) => c.key)).toEqual(kirilimColumns("Kumaş").map((c) => c.key));
    expect(spec.meta).toEqual(expect.arrayContaining(["Tezgâh: T01", ...sourceNotes(report)]));
  });
});
