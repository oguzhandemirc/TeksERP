// =============================================================================
// ROUTE → MODÜL anahtarı (`SCREEN_CATALOG` masaüstü satırlarının AYNASI)
// =============================================================================
// Panelde modül kapısı 2026-09-14'e dek yalnız KARO ve PALETTEYDİ (`visibleWhen`);
// `ProtectedRoute` yalnız izne bakıyordu ⇒ bayrak KAPALI + izin VAR + adres
// çubuğundan URL → sayfa çiziliyor, backend 403 `MODULE_DISABLED` basıyordu.
// Bu tablo kataloğun `modul` beyanının panel ikizidir (tablet `SCREEN_MODULE`
// emsali); `ProtectedRoute` buradan okur ve kapalı modülün route'unu
// `/forbidden`a düşürür — tüm modüller tek mekanizma.
//
// ⚠️ AYNA MEKANİK BEKÇİYLE KİLİTLİ: `Teks-Erp/scripts/test_screen_catalog §4b`
// bu dosyayı METİN olarak okur ve kataloğun `ModulKey` taşıyan masaüstü
// satırlarıyla İKİ YÖNLÜ birebirler. Çekirdek (`cekirdek:*`) ve planlanan
// (`planlanan:*`) ekranlar buraya GİRMEZ — kapatılabilir anahtarları yok.
//
// ⚠️ Manifesto uçtan OKUNMAZ: `GET /api/admin/screens` `admin:users ∨ admin:settings`
// ister, operatör hesabı alamaz; kapı her kullanıcıda çalışmak zorunda.
//
// ⚠️ ETKİN değer bağlamdan gelir (`useOperationsVisibilityContext`): zincir
// (iplik = ticaret && iplik · devere · dokuma) ve varsayılan yön (production
// belirsizken AÇIK, diğerleri KAPALI) TEK yerde çözülür; burada yalnız okunur.
// =============================================================================
import type { OperationsVisibilityContext } from "@/pages/Operations/tile-config";

/** Bağlamda karşılığı olan modül anahtarları (kumasTeknik ekransız — tabloya giremez). */
export type RouteModuleFlag = Extract<
  keyof OperationsVisibilityContext,
  | "productionEnabled"
  | "financeEnabled"
  | "ticaretEnabled"
  | "iplikEnabled"
  | "depoMultiEnabled"
  | "devereEnabled"
  | "dokumaEnabled"
  | "tezgahEnabled"
  | "kaliteGuvenceEnabled"
  | "maliyetEnabled"
  | "gelenBelgeEnabled"
  | "emanetEnabled"
>;

/** Ekran anahtarı (route yolunun ilk iki segmenti; hub tek segment) → modül. */
export const ROUTE_MODULE: Readonly<Record<string, RouteModuleFlag>> = {
  // ── ÜRETİM ──────────────────────────────────────────────────────────────
  "definitions/routes": "productionEnabled",
  "definitions/product-recipes": "productionEnabled",
  "definitions/station-capabilities": "productionEnabled",
  "definitions/traveler-card": "productionEnabled",
  "operations/work-orders": "productionEnabled",
  "operations/work-order-events": "productionEnabled",
  // Tek iş emri (D4/D5): birleşik liste + oluştur + Ana iş emri; dokuma/devere üretime bağımlı.
  "is-emirleri": "productionEnabled",
  "is-emirleri/yeni": "productionEnabled",
  "operations/kursun-dagitim": "productionEnabled",
  "operations/kursun-sapmalar": "productionEnabled",
  "operations/product-balance": "productionEnabled",
  "reports/production": "productionEnabled",
  "reports/quality": "productionEnabled",
  // ── ÖN MUHASEBE ─────────────────────────────────────────────────────────
  finance: "financeEnabled",
  "finance/cari": "financeEnabled",
  "finance/invoices": "financeEnabled",
  "finance/payments": "financeEnabled",
  "finance/accounts": "financeEnabled",
  "finance/cash-transactions": "financeEnabled",
  "finance/rates": "financeEnabled",
  "finance/cheques": "financeEnabled",
  "finance/allocations": "financeEnabled",
  "finance/period-close": "financeEnabled",
  "reports/finance": "financeEnabled",
  // ── TİCARET · İPLİK · ÇOKLU DEPO ────────────────────────────────────────
  "operations/goods-receipts": "ticaretEnabled",
  "operations/sarf-stogu": "ticaretEnabled",
  "operations/purchase-orders": "ticaretEnabled",
  "operations/stock-counts": "ticaretEnabled",
  "definitions/item-prices": "ticaretEnabled",
  "definitions/service-prices": "financeEnabled",
  "operations/yarn-stock": "iplikEnabled",
  "operations/warehouse-transfers": "depoMultiEnabled",
  // ── DEVERE · DOKUMA ─────────────────────────────────────────────────────
  "definitions/warp-specs": "devereEnabled",
  "definitions/beam-bodies": "devereEnabled",
  "operations/fasondaki-iplik": "devereEnabled",
  "definitions/weave-designs": "dokumaEnabled",
  "definitions/drawing-in-plans": "dokumaEnabled",
  "definitions/weft-specs": "dokumaEnabled",
  "operations/weaving-orders": "dokumaEnabled",
  "operations/loom-load": "dokumaEnabled",
  "operations/machine-stops": "dokumaEnabled",
  "definitions/shift-definitions": "dokumaEnabled",
  "reports/dokuma": "dokumaEnabled",
  "operations/warp-beams": "devereEnabled",
  "operations/cozgu-hesabi": "devereEnabled",
  "operations/fason-devere": "devereEnabled",
  "operations/devere-donus": "devereEnabled",
  // ── TEZGAH İZLEME ───────────────────────────────────────────────────────
  "operations/weaving-floor": "tezgahEnabled",
  "operations/loom-alarms": "tezgahEnabled",
  "definitions/loom-alarm-duty": "tezgahEnabled",
  "definitions/machine-collectors": "tezgahEnabled",
  "definitions/machine-stop-codes": "tezgahEnabled",
  // ── KALİTE GÜVENCE (K4P) — sayfalar PANEL/LAB/SERT dilimlerinde; kapı manifestoyla önden ──
  // Hub rota anahtarı tırnaklı: komşu "quality/…" yollarıyla aynı biçim (kalite KODU değil, yol).
  "quality": "kaliteGuvenceEnabled",
  "quality/inspections": "kaliteGuvenceEnabled",
  "quality/inspection-rules": "kaliteGuvenceEnabled",
  "quality/lab-tests": "kaliteGuvenceEnabled",
  "quality/certificates": "kaliteGuvenceEnabled",
  // ── MALİYET & TEKLİF (MAL-3) ────────────────────────────────────────────
  cost: "maliyetEnabled",
  "cost/parameters": "maliyetEnabled",
  "cost/input-prices": "maliyetEnabled",
  "cost/machine-rates": "maliyetEnabled",
  "cost/items": "maliyetEnabled",
  "cost/calculator": "maliyetEnabled",
  "cost/quotes": "maliyetEnabled",
  "cost/price-lists": "maliyetEnabled",
  "cost/yarn-need": "maliyetEnabled",
  "reports/maliyet": "maliyetEnabled",
  // ── GELEN BELGE (Gülkesim OCR D5; etkin = emanet && gelenBelge) ─────────
  "operations/gelen-belgeler": "gelenBelgeEnabled",
  // ── EMANET (P1a, ister 3.2) ───────────────────────────────────────────────
  "operations/icerideki-isler": "emanetEnabled",
  "operations/emanet-cikis": "emanetEnabled",
};

/**
 * REJİM GENİŞLETMESİ (D4-A3): ekran manifestoda modülüne bağlı kalır (`ROUTE_MODULE` aynası bayt-aynı), ama
 * route kapısı modül yerine bağlamın REJİM alanını okur. `machineStopEnabled` = dokuma ∨ (üretim ∧
 * `uretim.makineDurusTakibi`) — karo yüklemiyle (`isMachineStopsVisible` / `isShiftDefinitionsVisible`) aynı alan.
 */
export const ROUTE_REGIME: Readonly<Record<string, Extract<keyof OperationsVisibilityContext, "machineStopEnabled" | "warpSpecEnabled">>> = {
  // D4/K1: çözgü kartı = devere ∨ dokuma (backend `requireWarpSpecRegime`); manifestoda devere modülünde kalır.
  "definitions/warp-specs": "warpSpecEnabled",
  "operations/machine-stops": "machineStopEnabled",
  "definitions/shift-definitions": "machineStopEnabled",
  // D4-A4: rapor YAPRAĞI (üç segment) — üretim raporları kategorisi açık kalır, yalnız bu rapor rejime bağlı.
  "reports/production/makine-duruslari": "machineStopEnabled",
};

/**
 * BAĞLI MODÜL (K19, ölçülerek): yaprak kendi modülüne EK OLARAK bu modüllerin HEPSİNİ ister (VE). Kaynak backend
 * kapısı: `routes/reports/maliyet.report.routes.ts` `/karlilik` → `requireFinanceEnabled` (finans kapalıyken 403).
 * Karo · palet · route aynı yüklemden (`isRouteModuleOpen`) okur. Ölçülüp EKLENMEYENLER: `cost/input-prices` (iplik sekmesi) ve
 * `cost/yarn-need` iplik modülü kapalıyken de çalışır (iplik ihtiyacı köprüden null okur; iplik maliyeti elle yapıda).
 */
export const ROUTE_ALSO_REQUIRES: Readonly<Record<string, readonly RouteModuleFlag[]>> = {
  "reports/maliyet/karlilik": ["financeEnabled"],
  // Devere F2: uç `dokuma.report.routes` `/denye-sapma` satırında `requireDevereEnabled` taşır.
  "reports/dokuma/denye-sapma": ["devereEnabled"],
  // Devere-levent S2: `/devereci-karnesi` satırı da `requireDevereEnabled` taşır.
  "reports/dokuma/devereci-karnesi": ["devereEnabled"],
};

/** `:id` · `new` · `edit` segmentleri ebeveyne katlanır (manifesto EKRAN seviyesinde). */
function screenKeyCandidates(pathname: string): string[] {
  const segs = pathname
    .split("/")
    .filter((x) => x && !x.startsWith(":") && x !== "new" && x !== "edit");
  // En uzun eşleşme önce: `finance/cari` → `finance`.
  return [segs.slice(0, 2).join("/"), segs[0] ?? ""].filter(Boolean);
}

/** Rejim adayları: ekran anahtarlarından ÖNCE rapor yaprağı (`reports/<kategori>/<rapor>`; D4-A4). */
function regimeKeyCandidates(pathname: string): string[] {
  const segs = pathname.split("/").filter((x) => x && !x.startsWith(":"));
  const leaf = segs[0] === "reports" && segs.length >= 3 ? [segs.slice(0, 3).join("/")] : [];
  return [...leaf, ...screenKeyCandidates(pathname)];
}

/** Yolun ait olduğu modül; modülsüz (çekirdek/planlanan/bilinmeyen) yol → null. */
export function routeModuleOf(pathname: string): RouteModuleFlag | null {
  for (const key of screenKeyCandidates(pathname)) {
    const m = ROUTE_MODULE[key];
    if (m) return m;
  }
  return null;
}

/**
 * Route çizilsin mi? Modülsüz yol her zaman `true`; modüllü yol bağlamdaki ETKİN
 * değere bakar. Karar bayrak yüklenene dek de verilir — yön bağlamın işi.
 */
export function isRouteModuleOpen(pathname: string, ctx: OperationsVisibilityContext): boolean {
  for (const key of regimeKeyCandidates(pathname)) {
    const extra = ROUTE_ALSO_REQUIRES[key];
    if (extra && !extra.every((f) => ctx[f])) return false;
  }
  for (const key of regimeKeyCandidates(pathname)) {
    const r = ROUTE_REGIME[key];
    if (r) return ctx[r] === true;
  }
  const m = routeModuleOf(pathname);
  return m === null ? true : ctx[m];
}

/** Modül kapısının /forbidden'a taşıdığı durum — sayfa "yetki yok" değil "modül kapalı" der. */
export const FORBIDDEN_MODULE_STATE = { reason: "module" } as const;

export function isForbiddenByModule(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { reason?: unknown }).reason === "module";
}
