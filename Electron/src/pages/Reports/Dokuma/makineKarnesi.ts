// =============================================================================
// MAKİNE KARNESİ — HTTP istemcisi + TEK kolon kurucusu (ekran tablosu ve Excel/PDF aynı listeden)
// =============================================================================
// Uç `/api/reports/dokuma/makine-karnesi` (v2 katalog satırı; dokuma kapısı, `report:production`). İstemci HESAP
// YAPMAZ: puan, 100 m² skoru ve oranlar sunucudan; null = ölçülemedi ("—"), sıfır değil.
// =============================================================================
import apiClient from "@/services/apiClient";
import type { ApiResponse } from "@/types/api";
import { formatDisplay } from "@/lib/format";
import type { ReportColumn, ReportExportSpec } from "../_components/reportExport";
import type { Secenek } from "./leventReportTypes";

export interface KarneOlcu {
  top: number; metre: number; kusur: number; toplamPuan: number;
  yuzM2Puan: number | null; birinciKalitePct: number | null;
  kaynak: { muayeneliTop: number; sahaTop: number; tahminiKusur: number; puansizKusur: number; enBilinmeyenTop: number };
}
export interface MakineRow extends KarneOlcu { machine: { id: string; code: string; name: string } }
export interface KirilimRow extends KarneOlcu { key: string; ad: string }
export interface MakineKarnesiReport {
  satirlar: MakineRow[];
  ozet: KarneOlcu;
  kirilimlar: { kumas: KirilimRow[]; vardiya: KirilimRow[]; dokumaci: KirilimRow[] };
  meta: {
    atanmamis: { top: number; metre: number };
    birinciKaliteRolu: boolean;
    vardiyaNotu: string;
    secenekler: { machineId: Secenek[]; itemId: Secenek[]; vardiya: Array<{ code: string; ad: string }>; dokumaciId: Secenek[] };
  };
}
export interface MakineKarnesiQuery { from: string; to: string; machineId?: string; itemId?: string; vardiya?: string; dokumaciId?: string; lotNo?: string }

const qs = (p: MakineKarnesiQuery): string => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) sp.set(k, v);
  return `?${sp.toString()}`;
};

export const makineKarnesiApi = {
  // Hata sayfada kalıcı kutuda gösterilir — genel toast bastırılır.
  report: async (p: MakineKarnesiQuery) =>
    (await apiClient.get<ApiResponse<MakineKarnesiReport>>(`/api/reports/dokuma/makine-karnesi${qs(p)}`, { suppressErrorToast: true })).data,
};

export const scoreText = (v: number | null): string => (v === null ? "Ölçülemedi" : formatDisplay(v, 2));
export const pctText = (v: number | null): string => (v === null ? "—" : `%${formatDisplay(v, 1)}`);

/** Puanın nereden geldiği — tahmin varsa açıkça "kusur türü varsayılanı" yazılır. */
export function sourceText(k: KarneOlcu["kaynak"]): string {
  const parts = [`${k.muayeneliTop} muayeneli / ${k.sahaTop} saha kaydı`];
  if (k.tahminiKusur > 0) parts.push(`${k.tahminiKusur} kusur tahmini (kusur türü varsayılanı)`);
  if (k.puansizKusur > 0) parts.push(`${k.puansizKusur} kusur puansız`);
  if (k.enBilinmeyenTop > 0) parts.push(`${k.enBilinmeyenTop} top eni bilinmiyor`);
  return parts.join(" · ");
}

/** Sayfa ve kâğıt üstündeki puan kaynağı uyarıları (aynı cümleler). */
export function sourceNotes(r: MakineKarnesiReport): string[] {
  const k = r.ozet.kaynak;
  const out: string[] = [];
  if (k.tahminiKusur > 0) out.push(`Puan tahmini: ${k.tahminiKusur} kusurun boyu kaydedilmemiş; puanı kusur türü varsayılanından (Hata Türleri → Tahmini puan).`);
  if (k.puansizKusur > 0) out.push(`${k.puansizKusur} kusurun ne boyu ne tür varsayılanı var — kusur sayısına girer, puana girmez.`);
  if (k.enBilinmeyenTop > 0) out.push(`${k.enBilinmeyenTop} topun eni bilinmiyor — puanı toplama girer, 100 m² hesabına girmez.`);
  if (r.meta.atanmamis.top > 0) out.push(`Dönemde ${r.meta.atanmamis.top} dokuma topu (${formatDisplay(r.meta.atanmamis.metre, 0)} m) tezgâha bağlanmamış; karnede yok.`);
  if (!r.meta.birinciKaliteRolu) out.push("1. kalite rolü atanmamış — oran ölçülemedi.");
  return out;
}

export interface KarneColumn<R> extends ReportColumn {
  value: (r: R) => string | number | null;
  display: (r: R) => string;
}
const INT = "0";
const DEC1 = "0.0";
const DEC2 = "#,##0.00";

function olcuColumns<R extends KarneOlcu>(): KarneColumn<R>[] {
  return [
    { header: "Metre", key: "metre", width: 11, numFmt: DEC1, align: "right", value: (r) => r.metre, display: (r) => formatDisplay(r.metre, 1) },
    { header: "Top", key: "top", width: 7, numFmt: INT, align: "right", value: (r) => r.top, display: (r) => formatDisplay(r.top, 0) },
    { header: "Kusur", key: "kusur", width: 8, numFmt: INT, align: "right", value: (r) => r.kusur, display: (r) => formatDisplay(r.kusur, 0) },
    { header: "Toplam puan", key: "puan", width: 10, numFmt: INT, align: "right", value: (r) => r.toplamPuan, display: (r) => formatDisplay(r.toplamPuan, 0) },
    { header: "Puan / 100 m²", key: "skor", width: 11, numFmt: DEC2, align: "right", value: (r) => r.yuzM2Puan, display: (r) => scoreText(r.yuzM2Puan) },
    { header: "1. kalite", key: "birinci", width: 9, numFmt: DEC1, align: "right", value: (r) => r.birinciKalitePct, display: (r) => pctText(r.birinciKalitePct) },
    { header: "Puan kaynağı", key: "kaynak", width: 40, value: (r) => sourceText(r.kaynak), display: (r) => sourceText(r.kaynak) },
  ];
}

/** TEK kolon kurucusu: ekran tablosu `display`, Excel/PDF `value` okur. */
export const MAKINE_COLUMNS: KarneColumn<MakineRow>[] = [
  { header: "Tezgâh", key: "tezgah", width: 22, value: (r) => `${r.machine.code} · ${r.machine.name}`, display: (r) => `${r.machine.code} · ${r.machine.name}` },
  ...olcuColumns<MakineRow>(),
];
export function kirilimColumns(baslik: string): KarneColumn<KirilimRow>[] {
  return [{ header: baslik, key: "ad", width: 24, value: (r) => r.ad, display: (r) => r.ad }, ...olcuColumns<KirilimRow>()];
}
export const KIRILIMLAR = [
  { key: "kumas", baslik: "Kumaş" },
  { key: "vardiya", baslik: "Vardiya" },
  { key: "dokumaci", baslik: "Dokumacı" },
] as const;

const table = <R>(name: string, cols: KarneColumn<R>[], rows: readonly R[], notes?: string[]) => ({
  name,
  columns: cols.map(({ header, key, width, numFmt, align }) => ({ header, key, width, numFmt, align })),
  rows: rows.map((r) => Object.fromEntries(cols.map((c) => [c.key, c.value(r) ?? "—"]))),
  ...(notes ? { notes } : {}),
});

export function buildMakineKarnesiExport(opts: { report: MakineKarnesiReport; range: { from: string; to: string }; filterNotes: string[] }): ReportExportSpec {
  const { report, range, filterNotes } = opts;
  return {
    title: "Makine Karnesi",
    subtitle: `Dönem ${range.from} – ${range.to} · 4 puan sistemi (ASTM D5430, 100 m²)`,
    orientation: "landscape",
    meta: [...filterNotes, ...sourceNotes(report)],
    tables: [
      table("Tezgâh başına", MAKINE_COLUMNS, report.satirlar, [
        "Puan / 100 m² = toplam puan × 10 000 ÷ (en cm × metre); yalnız eni bilinen toplardan.",
        "Muayeneli topta puan 4 puan muayenesinden (ölçülen); muayenesiz topta saha hata kaydından.",
        "Tezgâh bağı KK1'de topun doğduğu indirmeden (doff); dönem indirme gününe göre.",
      ]),
      ...KIRILIMLAR.map((k) => table(`${k.baslik} kırılımı`, kirilimColumns(k.baslik), report.kirilimlar[k.key])),
    ],
  };
}
