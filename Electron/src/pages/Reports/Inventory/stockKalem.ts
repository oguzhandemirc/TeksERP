// Depo raporu "Kalem ve top" sekmesi: servis tipleri + dışa aktarım spec'i. Süzme SUNUCUDA (`filtre` · `bolum` · `kalem`);
// toplamlar sunucudan gelir (tüm küme, Stok kutularıyla aynı rakam). Ekran, Excel ve PDF aynı spec'i basar.
import apiClient from "@/services/apiClient";
import type { ReportExportSpec, ReportTableSpec } from "../_components/reportExport";
import type { ReportResponse } from "../_services/types";

export interface StockKalemHamRow {
  key: string;
  itemId: string;
  itemName: string;
  count: number;
  qty: number;
}

export interface StockKalemBitmisRow extends StockKalemHamRow {
  width: number | null;
  colorId: string | null;
  colorName: string | null;
  foldType: string | null;
  foldName: string | null;
}

export interface StockKalem {
  totals: { hamCount: number; hamQty: number; bitmisCount: number; bitmisQty: number };
  ham: StockKalemHamRow[];
  bitmis: StockKalemBitmisRow[];
}

/** Raftaki tek top — `kalemKey` kalem satırının `key`iyle aynı. */
export interface StockKalemRoll {
  rollId: string;
  barcode: string | null;
  kalemKey: string;
  qty: number;
  weightKg: number | null;
  batchNumber: string | null;
  warehouseName: string | null;
  days: number | null;
  shelfDay: string | null;
}

export type KalemBolum = "ham" | "bitmis";
export type KalemGorunum = "kalem" | "top";
export type StockKalemRow = StockKalemHamRow | StockKalemBitmisRow;
type Envelope<T> = ReportResponse<T> & { warnings?: string[] };

export const stockKalemKey = (filtre: string) => ["reports", "inventory", "scorecard", "kalem", filtre] as const;
export const stockKalemRollsKey = (bolum: KalemBolum, filtre: string, kalem: string | null) =>
  ["reports", "inventory", "scorecard", "kalem", "toplar", bolum, filtre, kalem ?? "*"] as const;

function query(params: Record<string, string | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const stockKalemApi = {
  // Hata sekmenin içinde yazılır (eski sunucuda uç/parametre yok); genel toast çift mesaj olurdu.
  kalemler: async (filtre: string): Promise<Envelope<StockKalem>> =>
    (await apiClient.get<Envelope<StockKalem>>(`/api/reports/inventory/scorecard/kalem${query({ filtre })}`, { suppressErrorToast: true })).data,
  toplar: async (bolum: KalemBolum, filtre: string, kalem: string | null): Promise<Envelope<Record<KalemBolum, StockKalemRoll[]>>> =>
    (
      await apiClient.get<Envelope<Record<KalemBolum, StockKalemRoll[]>>>(
        `/api/reports/inventory/scorecard/kalem/toplar${query({ bolum, filtre, kalem })}`,
        { suppressErrorToast: true },
      )
    ).data,
};

export const KALEM_SERVER_OUTDATED = "Bu sekme için sunucunun güncellenmesi gerekiyor.";

/** Sekmede gösterilecek hata cümlesi: 404 / 400 (eski sunucu ucu ya da `filtre`yi tanımıyor) = güncelleme gerekir. */
export function kalemErrorText(error: unknown): string {
  const res = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
  if (!res) return "Sunucuya ulaşılamıyor.";
  if (res.status === 404) return KALEM_SERVER_OUTDATED;
  return typeof res.data?.message === "string" && res.data.message ? res.data.message : "Kalem ve top listesi yüklenemedi.";
}

export const widthText = (w: number | null): string => (w === null ? "—" : `${w} cm`);
const isBitmis = (r: StockKalemRow): r is StockKalemBitmisRow => "width" in r;

/** Kalemin tek satırlık adı: ürün · en · renk · kat (sunucunun `kalemLabel`iyle aynı biçim). */
export function kalemLabel(r: StockKalemRow): string {
  if (!isBitmis(r)) return r.itemName;
  return [r.itemName, r.width === null ? null : widthText(r.width), r.colorName, r.foldName].filter((p): p is string => Boolean(p)).join(" · ");
}

/** Raf yaşı tam gün (aşağı yuvarlanır); damgasız → null. */
export const ageDays = (d: number | null | undefined): number | null => (d === null || d === undefined || Number.isNaN(d) ? null : Math.floor(d));
export const anyKg = (vals: Array<number | null | undefined>): boolean => vals.some((v) => typeof v === "number");
const round1 = (n: number) => Math.round(n * 10) / 10;

export interface KalemExportCtx {
  bolum: KalemBolum;
  gorunum: KalemGorunum;
  filtre: string;
  /** Seçili kalemin adı (top görünümünde kalem süzgeci varsa). */
  kalemAdi: string | null;
  warnings?: string[];
}

const BOLUM_ADI: Record<KalemBolum, string> = { ham: "Ham", bitmis: "Bitmiş" };

function filtreMeta(c: KalemExportCtx): string[] {
  const parts = [c.kalemAdi ? `Kalem: ${c.kalemAdi}` : null, c.filtre ? `Metin: "${c.filtre}"` : null].filter((p): p is string => Boolean(p));
  return parts.length ? [`FİLTRE — ${parts.join(" · ")}`] : [];
}

function kalemTable(k: StockKalem, bolum: KalemBolum, filtered: boolean): ReportTableSpec {
  const rows = bolum === "ham" ? k.ham : k.bitmis;
  // Filtre varken alt satır görünen satırların toplamı; yokken sunucunun tam küme toplamı (ekranla aynı).
  const count = filtered ? rows.reduce((s, r) => s + r.count, 0) : bolum === "ham" ? k.totals.hamCount : k.totals.bitmisCount;
  const qty = filtered ? round1(rows.reduce((s, r) => s + r.qty, 0)) : bolum === "ham" ? k.totals.hamQty : k.totals.bitmisQty;
  const lead =
    bolum === "ham"
      ? [{ header: "Kumaş", key: "itemName", width: 32 }]
      : [
          { header: "Kumaş", key: "itemName", width: 28 },
          { header: "En", key: "width", width: 10 },
          { header: "Renk", key: "colorName", width: 18 },
          { header: "Kat", key: "foldName", width: 12 },
        ];
  return {
    name: BOLUM_ADI[bolum],
    columns: [
      ...lead,
      { header: "Top", key: "count", width: 9, numFmt: "#,##0", align: "right" },
      { header: "Metre", key: "qty", width: 14, numFmt: "#,##0.0", align: "right" },
    ],
    rows: rows.map((r) =>
      isBitmis(r)
        ? { itemName: r.itemName, width: widthText(r.width), colorName: r.colorName ?? "—", foldName: r.foldName ?? "—", count: r.count, qty: r.qty }
        : { itemName: r.itemName, count: r.count, qty: r.qty },
    ),
    totalRow: { itemName: "TOPLAM", count, qty },
  };
}

function rollTable(rolls: StockKalemRoll[], bolum: KalemBolum, labelOf: (key: string) => string): ReportTableSpec {
  const withKg = anyKg(rolls.map((r) => r.weightKg));
  return {
    name: `${BOLUM_ADI[bolum]} toplar`,
    columns: [
      { header: "Top no", key: "barcode", width: 16 },
      { header: "Kalem", key: "kalem", width: 40 },
      { header: "Metre", key: "qty", width: 12, numFmt: "#,##0.0", align: "right" },
      ...(withKg ? [{ header: "Kg", key: "kg", width: 11, numFmt: "#,##0.0", align: "right" as const }] : []),
      { header: "Parti", key: "batch", width: 12 },
      { header: "Depo", key: "warehouse", width: 18 },
      { header: "Yaş (gün)", key: "days", width: 10, numFmt: "#,##0", align: "right" },
    ],
    rows: rolls.map((r) => ({
      barcode: r.barcode ?? "—",
      kalem: labelOf(r.kalemKey),
      qty: r.qty,
      kg: r.weightKg,
      batch: r.batchNumber ?? "—",
      warehouse: r.warehouseName ?? "—",
      days: ageDays(r.days),
    })),
    totalRow: { barcode: "TOPLAM", kalem: `${rolls.length} top`, qty: round1(rolls.reduce((s, r) => s + r.qty, 0)) },
  };
}

/** Açık görünümün (bölüm · kalem/top · filtre) TEK spec'i — Excel, PDF ve Yazdır aynı tabloyu basar. */
export function buildStockKalemExport(c: KalemExportCtx, k: StockKalem | undefined, rolls: StockKalemRoll[] | undefined): ReportExportSpec | null {
  if (c.gorunum === "kalem" ? !k : !rolls) return null;
  const labels = new Map<string, string>();
  for (const r of [...(k?.ham ?? []), ...(k?.bitmis ?? [])]) labels.set(r.key, kalemLabel(r));
  const table = c.gorunum === "kalem" && k ? kalemTable(k, c.bolum, Boolean(c.filtre)) : rollTable(rolls ?? [], c.bolum, (key) => labels.get(key) ?? "—");
  return {
    title: c.gorunum === "kalem" ? "Depoda ne yatıyor? — Kalem bazında" : "Depoda ne yatıyor? — Top bazında",
    subtitle: "Anlık durum",
    meta: [
      c.bolum === "ham"
        ? "Ham: kumaş başına; dışarıdan alınan yarı mamul dahil değil."
        : "Bitmiş: kumaş + en + renk + kat başına (depo + A1 stok).",
      "Sevkiyata okutulmuş / çuvala girmiş toplar raf sayılmaz.",
      ...filtreMeta(c),
      ...(c.warnings ?? []),
    ],
    tables: [table],
  };
}
