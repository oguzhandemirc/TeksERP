// =============================================================================
// LİSTE ALTI TOPLAMI — sunucu `summary` → şerit öğeleri (saf; ListSummaryBar basar)
// =============================================================================
// Tipler backend sözleşmesinin AYNASIDIR (Teks-Erp `WorkOrderListSummary` · `SackListSummary` ·
// `SackStoreBoardSummary` · `WarehouseMovementSummary` · `ShipmentListSummary`). Alan opsiyonel:
// eski backend göndermez → kurucu çağrılmaz, şerit çizilmez.
// =============================================================================
import { TERIM } from "@/lib/terim";
import type { ListSummaryItem } from "./ListSummaryBar";

/** Sayfalı yanıtın ilk sayfasından `summary`yi okur (useInfiniteQuery verisi). */
export function firstPageSummary<S>(data: { pages?: unknown[] } | undefined): S | undefined {
  const first = data?.pages?.[0] as { summary?: S } | undefined;
  return first?.summary;
}

export const LIST_SUMMARY_BASE_HINT =
  "Sayılar filtre ve aramaya uyan kayıtların TAMAMINDAN sunucuda hesaplanır; yalnız ekranda yüklü satırlardan değil.";

// ── İş emirleri ─────────────────────────────────────────────────────────────
export interface WorkOrderListSummary {
  count: number;
  targetMeters: number;
  withoutTarget: number;
  producedMeters: number;
  producedRolls: number;
}

export function workOrderSummaryItems(s: WorkOrderListSummary): ListSummaryItem[] {
  const showTarget = s.withoutTarget < s.count;
  return [
    { key: "count", value: s.count, unit: TERIM.terbiyeIsEmri.tekilKucuk },
    ...(showTarget ? [{ key: "target", label: "Hedef", value: s.targetMeters, unit: "m" }] : []),
    { key: "produced", label: "Çıkan", value: s.producedMeters, unit: "m" },
    { key: "producedRolls", value: s.producedRolls, unit: "top", cont: true },
  ];
}

export function workOrderSummaryHint(s: WorkOrderListSummary): string {
  const parts = [
    LIST_SUMMARY_BASE_HINT,
    "Çıkan: çıkan nihai topların metresi ve adedi, fire hariç (İlerleme sütunundaki çıkanla aynı).",
  ];
  if (s.withoutTarget < s.count) {
    parts.push(
      s.withoutTarget > 0
        ? `Hedef: girilmiş hedef metrelerin toplamı; ${s.withoutTarget} kayıtta hedef yok, onlar hedefe katılmaz.`
        : "Hedef: girilen hedef metrelerin toplamı.",
    );
  }
  return parts.join(" ");
}

// ── Çuvallar ────────────────────────────────────────────────────────────────
export interface SackListSummary {
  sackCount: number;
  rollCount: number;
  totalQty: number;
  totalKg: number;
  unweighedCount: number;
  matchRollCount: number | null;
  matchQty: number | null;
}

export function sackSummaryItems(s: SackListSummary): ListSummaryItem[] {
  return [
    { key: "sacks", value: s.sackCount, unit: "çuval" },
    { key: "rolls", value: s.rollCount, unit: "top" },
    { key: "meters", value: s.totalQty, unit: "m" },
    { key: "kg", value: s.totalKg, unit: "kg" },
    ...(s.unweighedCount > 0 ? [{ key: "unweighed", label: "Tartılmamış", value: s.unweighedCount, unit: "çuval", warn: true }] : []),
    ...(s.matchRollCount != null
      ? [
          { key: "matchRolls", label: "Aranan içerik", value: s.matchRollCount, unit: "top" },
          { key: "matchMeters", value: s.matchQty ?? 0, unit: "m", cont: true },
        ]
      : []),
  ];
}

export const SACK_SUMMARY_HINT = `${LIST_SUMMARY_BASE_HINT} Top ve metre çuvalda ŞU AN duran toplardır (kartelaya, tambura ya da fasona gitmiş top sayılmaz). Kg yalnız tartılmış çuvallardan; "Aranan içerik" kumaş/renk/en/kalite filtresine uyan kısımdır.`;

// ── Sevk Kapısı (çuval deposu) ──────────────────────────────────────────────
export interface SackStoreBoardSummary {
  shipmentCount: number;
  sackCount: number;
  rollCount: number;
  totalQty: number;
  totalKg: number;
}

export function sackStoreSummaryItems(s: SackStoreBoardSummary): ListSummaryItem[] {
  return [
    { key: "shipments", value: s.shipmentCount, unit: "sevkiyat" },
    { key: "sacks", value: s.sackCount, unit: "yük birimi" },
    { key: "rolls", value: s.rollCount, unit: "top" },
    { key: "meters", value: s.totalQty, unit: "m" },
    { key: "kg", value: s.totalKg, unit: "kg" },
  ];
}

export const SACK_STORE_SUMMARY_HINT = `${LIST_SUMMARY_BASE_HINT} Çıkış bekleyen (planlı) sevkiyatların toplamıdır; kartlardaki sayıların toplamına eşittir.`;

// ── Depo hareketleri ────────────────────────────────────────────────────────
export interface WarehouseMovementSummary {
  count: number;
  totalQty: number;
  in: { count: number; qty: number } | null;
  out: { count: number; qty: number } | null;
}

export function movementSummaryItems(s: WarehouseMovementSummary): ListSummaryItem[] {
  if (!s.in || !s.out) {
    return [
      { key: "count", value: s.count, unit: "hareket" },
      { key: "meters", value: s.totalQty, unit: "m" },
    ];
  }
  return [
    { key: "in", label: "Giren", value: s.in.count, unit: "hareket" },
    { key: "inMeters", value: s.in.qty, unit: "m", cont: true },
    { key: "out", label: "Çıkan", value: s.out.count, unit: "hareket" },
    { key: "outMeters", value: s.out.qty, unit: "m", cont: true },
  ];
}

export const MOVEMENT_SUMMARY_HINT = `${LIST_SUMMARY_BASE_HINT} Her hareket satırı ayrı sayılır: aynı top iki kez girdiyse iki kez sayılır. Yön bu depoya göredir (transfer kaynak depoda çıkan, hedef depoda girendir); stornolar ters yönde sayılır.`;

// ── Sevkiyatlar (BRÜT) ──────────────────────────────────────────────────────
export interface ShipmentListSummary {
  shipmentCount: number;
  totalMeters: number;
  totalKg: number;
  /** Eski backend göndermez → öğe düşer. */
  rollCount?: number;
  sackCount?: number;
}

export function shipmentSummaryItems(s: ShipmentListSummary): ListSummaryItem[] {
  return [
    { key: "shipments", value: s.shipmentCount, unit: "sevkiyat" },
    ...(s.sackCount != null ? [{ key: "sacks", value: s.sackCount, unit: "yük birimi" }] : []),
    ...(s.rollCount != null ? [{ key: "rolls", value: s.rollCount, unit: "top" }] : []),
    { key: "meters", value: s.totalMeters, unit: "m" },
    { key: "kg", value: s.totalKg, unit: "kg" },
  ];
}

export const SHIPMENT_SUMMARY_HINT = `${LIST_SUMMARY_BASE_HINT} Sevk rakamları BRÜTTÜR: sonradan iade edilen toplar da sayılır (iade ayrı belgedir).`;
