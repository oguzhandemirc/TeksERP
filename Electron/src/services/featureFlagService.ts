import apiClient from "./apiClient";
import { withSettingsPassword } from "@/lib/settings-password";
import type { ApiResponse } from "@/types/api";
import type { PhaseOutLineQty, PhaseOutNewOrder } from "@/lib/item-lifecycle-flags";
import type { SameTypeSessionPolicy } from "@/types/auth";
import type {
  PackingPoolPackageNo,
  ShipmentOrderRequirement,
  ShippingShadeMixPolicy,
  ShippingDocItemNameMode,
  ShippingDocCekiNameMode,
  ShippingOrderCoverage,
  ShippingInvoiceMode,
  PackingGroupNumbering,
  PackingGroupMode,
  PackageNoMode,
  PackageNumbering,
  SackDumpNameMode,
} from "@/lib/shipping-flags";
import {
  type CompanyLetterhead,
  type DocumentsConfig,
  DEFAULT_COMPANY_LETTERHEAD,
} from "./documentConfig";
import type { NumberSourceInfo } from "@/lib/number-source";
import { applyServerFactoryTimezone } from "@/lib/factory-time";
import { applyTermRegime } from "@/lib/terim-rejim";

export type { CompanyLetterhead, DocumentsConfig } from "./documentConfig";
import {
  DEFAULT_COMPANY_LEGAL_IDENTITY,
  DEFAULT_EIRSALIYE_CONFIG,
  type CompanyLegalIdentity,
  type EIrsaliyeConfig,
} from "./eIrsaliyeSettings";

/** Mobil giriş yöntemleri (auth.loginMethods). */
export type LoginMethod = "list" | "pin" | "card";
/** Etiket adedi kaynağı — backend `LabelCopiesSource` aynası. */
export type LabelCopiesSource = "GLOBAL" | "STATION";
/** D4-F3: müşteri barkodu basan şablonda top kodsuzsa — backend `LabelCustomerCodeMissing` aynası. */
export type LabelCustomerCodeMissing = "BLOCK" | "ROLL_BARCODE";
/** D4-B5k: sayaç kalibrasyon kontrolü — backend `TamburCalibrationCheck` aynası. */
export type TamburCalibrationCheck = "KAPALI" | "UYAR";

export type TravelerCardPageSize = "A4" | "A5";
export type TravelerCardFontWeight = "light" | "normal" | "bold";
export interface TravelerCardMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export type TravelerCardFieldSize = "sm" | "md" | "lg";
/** Hücre kalınlığı — 2026-08-05'te medium/black eklendi (panel beş kademe). */
export type TravelerCardCellWeight = TravelerCardFontWeight | "medium" | "black";
/**
 * Tek tablo hücresi — göster + boyut + kalınlık (hücre-başına bağımsız).
 *
 * ⚠️ İKİ BOYUT ALANI VAR ve bu kalıcıdır: `px` yeni (sayısal punto, panel yalnız
 * bunu yazar), `size` eski kademe — donmuş snapshot'lar onu taşıdığı için
 * OKUNMAYA devam eder ve silinemez. Backend aynası: `system-setting.service.ts`.
 */
export interface TravelerCardSpecField {
  show: boolean;
  size: TravelerCardFieldSize;
  weight: TravelerCardCellWeight;
  /** Sayısal punto (5–48). Verilmezse `size` kademesi, o da yoksa profil tabanı. */
  px?: number;
}
/** Spec grid alanları — her biri tek tek (göster/boyut/kalınlık). */
export interface TravelerCardSpecFields {
  color: TravelerCardSpecField;
  width: TravelerCardSpecField;
  targetQuantity: TravelerCardSpecField;
  targetWeight: TravelerCardSpecField;
  foldType: TravelerCardSpecField;
  startDate: TravelerCardSpecField;
  endDate: TravelerCardSpecField;
}
/**
 * Partiler tablosu sütunları — her biri tek tek. İÇERİK baskı anında canlı
 * çözülür (kart iş emri açılışında donar, parti sonra doğar); burada yalnız
 * GÖRÜNÜM kararı yaşar. Backend aynası: `system-setting.service.ts`.
 */
export interface TravelerCardBatchFields {
  batchNumber: TravelerCardSpecField;
  rollCount: TravelerCardSpecField;
  quantity: TravelerCardSpecField;
  dispatch: TravelerCardSpecField;
}
/** Bağlı siparişler tablosu sütunları — her biri tek tek. */
export interface TravelerCardOrderFields {
  orderNumber: TravelerCardSpecField;
  customer: TravelerCardSpecField;
  item: TravelerCardSpecField;
  color: TravelerCardSpecField;
  quantity: TravelerCardSpecField;
}

/** Refakat kartı marka/içerik ayarı — kart basımında snapshot'a dondurulur. */
export interface TravelerCardConfig {
  companyName: string;
  /** Firma adının altına basılan adres (boş → basılmaz). */
  addressLine: string;
  /** Firma adının altına basılan telefon (boş → basılmaz). */
  phone: string;
  /** Sayfa boyutu — A4 (standart) veya A5. */
  pageSize: TravelerCardPageSize;
  /** Kenar boşlukları (mm) — hangi kenardan ne kadar pay. */
  margins: TravelerCardMargins;
  /** Yazı boyutu ölçeği — tüm yazılar bununla çarpılır (0.7–1.4). */
  fontScale: number;
  /** Yazı kalınlığı — ince/normal/kalın. */
  fontWeight: TravelerCardFontWeight;
  showOperationGrid: boolean;
  showNotes: boolean;
  showOrders: boolean;
  /** Özellikler (ÖZELLİKLER) satırı basılsın mı. */
  showProperties: boolean;
  /** Spec grid alan görünürlükleri (Renk/En/Hedef Metraj/...). */
  specFields: TravelerCardSpecFields;
  /** Spec grid'de satır başına sütun sayısı (1–4). */
  specColumns: number;
  /** Bağlı siparişler tablosu sütunları (Sipariş No/Müşteri/Kumaş/Renk/Miktar). */
  orderFields: TravelerCardOrderFields;
  /** Miktar toplamı satırı — göster/boyut/kalınlık (show=false → basılmaz). */
  orderTotal: TravelerCardSpecField;
  /** Partiler tablosu basılsın mı (iş emrinin partisi yoksa zaten basılmaz). */
  showBatches: boolean;
  /** Partiler tablosu sütunları (Parti No/Top/Metraj/Sevk). */
  batchFields: TravelerCardBatchFields;
  /** Parti toplamı satırı — göster/boyut/kalınlık (show=false → basılmaz). */
  batchTotal: TravelerCardSpecField;
  /**
   * ALAN BAZLI yazı ayarı — `key → { size?: px, weight? }`. Anahtar kataloğu
   * `pages/GeneralSettings/travelerCardFields.ts` (backend
   * `document-render/traveler-card.fields.ts`'in aynası; Electron backend'i
   * import edemez, ikisi birlikte güncellenir).
   *
   * `specFields`/`orderFields`/`batchFields` ile ÇAKIŞMAZ, KATMANLIDIR: onlar
   * hücre-başına sm/lg kademesidir; buradaki `specValue`/`orderCell`/`batchCell`
   * o kademelerin TABANINI belirler ve renderer kademeleri tabana oranlar.
   *
   * ⚠️ Verilmezse renderer tek bayt ek CSS basmaz (bugünkü çıktı korunur), bu
   * yüzden boş nesne GÖNDERİLMEZ — panel `undefined` bırakır.
   */
  fields?: Record<string, TravelerCardFieldStyle>;
  /**
   * BOŞ TABLO (2026-08-13) — kartın alt boşluğuna elle doldurulan ızgara
   * (kurşun kaydı vb.). Şekil BELGELERLE ORTAK (`documentConfig.BlankGridConfig`)
   * çünkü backend'de de tip/sanitize/renderer ortak; panelde de AYNI bileşen
   * (`BlankGridPanel`) kullanılır — iki farklı grid ayarı yüzeyi doğmasın.
   */
  blankGrid?: TravelerCardBlankGrid;
  /** Kart altına basılan serbest not (boş → basılmaz). */
  footerNote: string;
}

/** Belgelerdeki `BlankGridConfig` ile BİREBİR (backend `doc-style.ts`). */
export interface TravelerCardBlankGrid {
  enabled?: boolean;
  title?: string;
  rows?: number;
  columns?: number;
  columnWidths?: number[];
  headers?: string[];
  position?: "afterHeader" | "beforeSignatures";
}

/** Alan bazlı görünürlük + yazı ayarı — sayısal punto + beş kademeli kalınlık. */
export type TravelerCardFieldWeight = "light" | "normal" | "medium" | "bold" | "black";
export interface TravelerCardFieldStyle {
  /** Yazı boyu px. Verilmezse alanın yoğunluk profilindeki tabanı geçerlidir. */
  size?: number;
  /** Yazı kalınlığı. Verilmezse alanın taban kalınlığı geçerlidir. */
  weight?: TravelerCardFieldWeight;
  /** true → alan basılmaz. `false` YAZILMAZ (varsayılan zaten görünür). */
  hidden?: boolean;
}
/** Backend `doc-style.ts` ile AYNI sınırlar — panel de aynı sınırı göstermeli. */
export const TRAVELER_FIELD_SIZE_MIN = 5;
export const TRAVELER_FIELD_SIZE_MAX = 48;

export const DEFAULT_TRAVELER_CARD_CONFIG: TravelerCardConfig = {
  // Boş = kurulumun firma adı (`company.name`); backend okurken doldurur.
  companyName: "",
  addressLine: "",
  phone: "",
  // Backend `DEFAULT_TRAVELER_CARD_CONFIG` ile aynı olmalı — kart varsayılan A5.
  pageSize: "A5",
  margins: { top: 8, right: 8, bottom: 8, left: 8 },
  fontScale: 1,
  fontWeight: "normal",
  showOperationGrid: true,
  showNotes: true,
  showOrders: true,
  showProperties: true,
  specFields: {
    color: { show: true, size: "md", weight: "normal" },
    width: { show: true, size: "md", weight: "normal" },
    targetQuantity: { show: true, size: "md", weight: "normal" },
    targetWeight: { show: true, size: "md", weight: "normal" },
    foldType: { show: true, size: "md", weight: "normal" },
    startDate: { show: true, size: "md", weight: "normal" },
    endDate: { show: true, size: "md", weight: "normal" },
  },
  specColumns: 3,
  orderFields: {
    orderNumber: { show: true, size: "md", weight: "normal" },
    customer: { show: true, size: "md", weight: "normal" },
    item: { show: true, size: "md", weight: "normal" },
    color: { show: true, size: "md", weight: "normal" },
    quantity: { show: true, size: "md", weight: "normal" },
  },
  orderTotal: { show: true, size: "md", weight: "bold" },
  showBatches: true,
  batchFields: {
    batchNumber: { show: true, size: "md", weight: "normal" },
    rollCount: { show: true, size: "md", weight: "normal" },
    quantity: { show: true, size: "md", weight: "normal" },
    dispatch: { show: true, size: "md", weight: "normal" },
  },
  batchTotal: { show: true, size: "md", weight: "bold" },
  footerNote: "",
};

/** Firma adı okunamadığında gösterilen NÖTR yedek (backend ile aynı) — müşteri adı değil. */
export const DEFAULT_COMPANY_NAME = "TeksERP";

/** Etiket yazıcı dili (backend PrinterLanguage enum ile aynı). */
export type PrinterLanguage = "RASTER_HTML" | "PPLA" | "PPLB" | "ZPL";
export const PRINTER_LANGUAGE_LABELS: Record<PrinterLanguage, string> = {
  RASTER_HTML: "HTML (OS yazıcı sürücüsü)",
  PPLA: "PPLA (Argox/Datamax)",
  PPLB: "PPLB (Eltron/EPL)",
  ZPL: "ZPL (Zebra uyumlu)",
};

/** Sistem varsayılan etiket medyası (cihazsız baskı/önizleme fallback'i). */
export interface DefaultLabelMedia {
  widthMm: number;
  heightMm: number;
  dpi: number;
  gapMm: number;
  marginMm: number;
}

export interface FeatureFlags {
  /** ERP'nin kurulduğu firmanın adı — panel başlığı + uygulama geneli. */
  companyName: string;
  pricingEnabled: boolean;
  /** Ön muhasebe modülü (cari · fatura · tahsilat · kasa/banka). Varsayılan
   *  KAPALI — kapalıyken menüde tek satır bile çizilmez ve route 403 verir.
   *  ⚠️ `pricingEnabled` ile bağımsız: o OPERASYON ekranlarındaki fiyat
   *  alanlarını açar, bu ayrı bir MUHASEBE modülünü açar. */
  financeEnabled: boolean;
  /** KASA eksi bakiyeye düşemesin (default false). Backend ENFORCE: 4 ileri yol
   *  409 (ödeme OUT · masraf fişi · virmanın çıkan kasa bacağı · çek ödeme);
   *  BANKA MUAF (kredili mevduat meşru), iptal/storno yolları MUAF. */
  financeBlockNegativeCashEnabled: boolean;
  /** Fatura satırının varsayılan KDV oranı, % (0–100; default 20). Yalnız
   *  ÖN-DOLUM — fatura formunun yeni satırı ve mal kabulden üretilen alış
   *  taslağı bu değerle açılır; satırda değiştirilebilir. */
  financeDefaultVatRate: number;
  /** D4-V1k: satış taslağında genel tevkifat (varsayılan kapalı) + oran pay/payda (pay 0 = girilmemiş; payda varsayılan 10). */
  financeWithholdingEnabled: boolean;
  financeWithholdingNumerator: number;
  financeWithholdingDenominator: number;
  /** F7: fason alış taslağında genel tevkifat (varsayılan KAPALI); yalnız fason rolündeki tedarikçiye. */
  financePurchaseWithholdingEnabled: boolean;
  financePurchaseWithholdingNumerator: number;
  financePurchaseWithholdingDenominator: number;
  /** n irsaliye → 1 fatura (2026-09-18): onayda fiş toleransı (varsayılan kapalı = kontrol yok) + iki eşik (%; varsayılan 0). */
  financeInvoiceMatchTolerance: boolean;
  financeInvoiceQtyTolerancePct: number;
  financeInvoicePriceTolerancePct: number;
  /** Çek teslim bordrosu HAREKET FİŞİ (K3; varsayılan kapalı = belge-only): banka hedefi bankaya verir, cari hedefi ciro eder. */
  financeChequeNoteMovementEnabled: boolean;
  // --- TİCARET/MUHASEBE REJİM ANAHTARLARI (2026-08-14, dalga 1) --------------
  // ⚠️ Dokuzu da default FALSE ve backend'de bugün HİÇBİR servis okumuyor
  // (bilinçli ara durum): dört kapı önce kurulur, guard/otomasyon sonraki
  // dalgada bağlanır. Panelde toggle'lar görünür ve kaydedilir; davranış
  // değişikliği YOKTUR. Açıklama metinleri `settings-config.ts`te.
  /** Cari risk limiti aşımında SATIŞ faturası onayını engelle (default false).
   *  Bugün limit yalnız uyarıdır; açıkken onay 409 döner. MUAF: alış faturası,
   *  taslak yolları, iptal/storno. */
  financeRiskLimitBlockEnabled: boolean;
  /** D4-I2: risk limiti aşımında yeni iş kabulü (gelen belge onayı + sipariş) 409 RISK_LIMIT_EXCEEDED (default false). */
  financeRiskLimitBlockIntake: boolean;
  /** D4-I2: risk limiti aşımında sevk 409 (default false; tamamı müşteri emaneti sevk muaf). */
  financeRiskLimitBlockShipment: boolean;
  /** Sevk onayında otomatik satış faturası TASLAĞI üret (default false). Onay
   *  her zaman elle kalır; ön muhasebe kapalıyken kanca no-op'tur. */
  financeAutoDraftFromShipmentEnabled: boolean;
  /** H7: hizmet faturası — ana anahtar + alt ayarlar (backend aynası; default false / OUT / DECLARED_WITH_WARNING / PER_SHIPMENT / SERVICE_DAY). */
  financeServiceBillingEnabled: boolean;
  financeServiceBillingMeterBasis: "OUT" | "IN" | "DECLARED" | "MAX_DECLARED";
  financeServiceBillingMissingMeter: "DECLARED_WITH_WARNING" | "BLOCK_LINE";
  /** Brode fiyat birimi (backend aynası; default METER). */
  financeServiceBillingBrodeUnit: "METER" | "PIECE" | "STITCH";
  /** Fason F3: süreç türü eşlemeli adım işi hizmet satırı (backend aynası; default false). */
  financeServiceBillingStepWorks: boolean;
  /** Fason F4: dokuma (doğan top) + levent sarımı hizmet işi (backend aynası; default false). */
  financeServiceBillingWeavingWorks: boolean;
  financeServiceBillingTrigger: "PER_SHIPMENT" | "PERIOD_END";
  financeServiceBillingPriceDate: "SERVICE_DAY" | "DISPATCH_DAY";
  /** K14: kurşun gram fiyatı — işin anındaki sürüm (varsayılan) · fatura anındaki değer. */
  financeKursunGramPriceBasis: "SERVICE_DATE" | "INVOICE_DATE";
  /** D4-H1: kasa masraf formunda kategori önerisi (varsayılan ON). */
  financeExpenseCategorySuggestions: "ON" | "OFF";
  /** D4-H3: kasa masraf formunda "Bağla" (varsayılan OFF; REQUIRED backend'de henüz seçilemez → 400). */
  financeExpenseAllocationField: "OFF" | "OPTIONAL" | "REQUIRED";
  /** D4-H3: kapanmış iş emrine masraf bağı (varsayılan ALLOW). */
  financeExpenseAllocationClosedWorkOrder: "ALLOW" | "DENY";
  /** D4-I1a: cari kilidi formu kapsam ön seçimi (backend aynası; varsayılan `INTAKE,SHIPMENT`). */
  financeCariHoldDefaultScope:
    | "INTAKE,SHIPMENT"
    | "INTAKE"
    | "SHIPMENT"
    | "INVOICE"
    | "INTAKE,INVOICE"
    | "SHIPMENT,INVOICE"
    | "INTAKE,SHIPMENT,INVOICE";
  /** D4-I1a: kilidi koyan kişi kendi kilidini açabilir mi (varsayılan `ALLOW`). */
  financeCariHoldReleaseBySamePerson: "ALLOW" | "DENY";
  /** D4-I1c: kilitli caride emanet sevki (backend aynası; varsayılan `EXEMPT`). */
  financeCariHoldEmanetShipment: "EXEMPT" | "PROCESSED_HELD" | "ALL_HELD";
  /** SY-J1: maliyet sunum dövizi (varsayılan `TRY`). */
  costPresentationCurrency: "TRY" | "USD" | "EUR";
  /** SY-E1: kg bazlı terbiye tarifesinin kg kaynağı (backend aynası; varsayılan `NET_HAM`). */
  costFinishingKgBasis: "NET_HAM" | "IPLIK_TUKETIMI";
  /** D4-I2b (S12): risk limiti para birimi kipi — her para birimi ayrı (varsayılan) · o güne kadarki en son kurla TL toplamı. */
  financeRiskLimitCurrencyMode: "PER_CURRENCY" | "TRY_CONVERTED";
  /** D4-G2a: kârlılıkta dış fason maliyeti kaynağı (backend aynası; varsayılan `FATURA_ONCE`). */
  costProfitSubcontractSource: "FATURA_ONCE" | "YALNIZ_FATURA";
  /** D4-G2a: kârlılıkta sarf birim fiyatı kaynağı (backend aynası; varsayılan `ALIS_FIYATI`). */
  costProfitConsumablePriceSource: "ALIS_FIYATI" | "SON_ALIS_FATURASI";
  /** SY-D2: dokuma standart maliyet yöntemi (backend aynası; varsayılan `TEZGAH_SAATI`). */
  costWeavingStandardMethod: "TEZGAH_SAATI" | "ATKI_UCRETI";
  /** SY-C2: fire yöntemi (backend aynası; varsayılan `BOLME`). */
  costWasteMethod: "BOLME" | "CARPMA";
  /** SY-M1: siparişten üretim önerisi (backend aynası; varsayılan `KAPALI`). */
  orderProductionProposal: "KAPALI" | "ONIZLEME" | "ONAYDA_TASLAK";
  /** Teslim toleransı (%), 0–20, varsayılan 0 — yalnız "planlanan pay" durum görünümü (backend hesaplar). */
  orderDeliveryTolerancePct: number;
  /** D4-G2b: kârlılıkta makine süresi kaynağı (backend aynası; varsayılan `OTURUM`). */
  costProfitMachineTime: "OTURUM" | "VARDIYA" | "NORM";
  /** D4-G2b: genel gider dağıtım anahtarı (backend aynası; varsayılan `YOK` = dağıtılmaz). */
  costProfitOverheadKey: "YOK" | "METRE" | "GELIR" | "MAKINE_SAATI";
  /** K1 dilim 2: Kârlılık ekranının açılış kapsamı (backend aynası; varsayılan `HIZMET` = bugünkü tablo). */
  costProfitDefaultScope: "HIZMET" | "KUMAS";
  /** D4-G2b: masraf kategorisi → sınıf (backend aynası; varsayılan `{}` = her kategori genel gider). */
  costProfitCategoryClasses: Record<string, "ISCILIK" | "GENEL_GIDER" | "HARIC">;
  /** Tahsilat/ödemede en eski açık faturalara otomatik FIFO kapama (default
   *  false). Artan tutar avans olarak açıkta kalır; tahsis elle silinebilir. */
  financeAutoAllocateOnPaymentEnabled: boolean;
  /** İplik çıkışında eksi bakiyeye düşecek hareketi engelle (default false).
   *  Kasa emsali. MUAF: ters/düzeltme kayıtları ve belge iptali. */
  yarnBlockNegativeBalanceEnabled: boolean;
  /** Alış siparişine bağlı mal kabulde sipariş miktarını aşan satırı engelle
   *  (default false = fazla mal kaydedilir, sistem uyarır). */
  purchaseBlockOverReceiptEnabled: boolean;
  /** Mal kabul satırında birim fiyat zorunlu (default false; çözülemezse 400). */
  goodsReceiptRequirePriceEnabled: boolean;
  consumableStockEnabled: boolean;
  /** İplik lotu kalite bekletme (2026-09-18): mal kabulde doğan lot bekletmede doğar; bekletmede/bloke lota çıkış yazılamaz — varsayılan kapalı. */
  goodsReceiptYarnQualityHoldEnabled: boolean;
  /** İptalde sebep zorunlu (2026-09-18): top iptalinde sebep şart — varsayılan kapalı; formlar önizlemedeki `reasonRequired`i okur. */
  productionCancelReasonRequired: boolean;
  /** Sıfır fiyatlı fatura satırıyla onaya izin ver (default false). İzin
   *  verilen SIFIRDIR, boş fiyat değil; negatif fiyat her hâlükârda reddedilir. */
  financeAllowZeroPriceLineEnabled: boolean;
  /** İleri tarihli mali belge tarihini engelle (default false). Sınır FABRİKA
   *  günüdür. MUAF: çekin keşide ve vade tarihi (ileri tarihli çek normaldir). */
  financeFutureDatedDocumentBlockEnabled: boolean;
  /** Satış faturası onayında iplik satırlarını varsayılan depodan stoktan düş
   *  (default false = stok yalnız sevkte düşer). ⚠️ Sevkten de düşen kurulumda
   *  açmak ÇİFTE DÜŞÜM olur — rejim sorusudur, ek güvence değil. */
  financeYarnOutOnInvoiceEnabled: boolean;
  /** Üretim modülü — envanter üretim sekmeleri + iş emri yüzeyleri. Varsayılan AÇIK.
   *  2026-09-02: artık gerçek bir backend kapısı var (`requireProductionEnabled`). */
  productionEnabled: boolean;
  /** Ticaret modülü (alış siparişi · mal kabul · fiyat listeleri · stok sayımı).
   *  Varsayılan KAPALI. `financeEnabled` ile BAĞIMSIZ: o cari/fatura defterini,
   *  bu MAL hareketinin ticari yüzünü açar. Backend kapısı `requireTicaretEnabled`. */
  ticaretEnabled: boolean;
  /** İplik modülü (kg defteri — iplik stok ve hareketleri). Varsayılan KAPALI.
   *  ⚠️ TİCARETE BAĞIMLI: bu alan HAM değerdir (panel toggle'ı kendi yazdığını geri
   *  okusun diye). Etkin değer `ticaretEnabled && iplikEnabled` — panelde TEK yerde
   *  çözülür (`useOperationsVisibilityContext`), backend'de kapının içinde. */
  iplikEnabled: boolean;
  /** Çoklu depo modülü (depo seçici · depo kolonu · depolar arası transfer).
   *  Varsayılan KAPALI. ⚠️ 2026-09-02'ye kadar bu karar VERİDEN türetiliyordu
   *  (aktif depo > 1); artık gerçek bir anahtar — `useMultiWarehouse` bunu okur. */
  depoMultiEnabled: boolean;
  /** Kumaş teknik kartı modülü. YER TUTUCU — arkasında henüz yüzey yok, bu yüzden
   *  Genel Ayarlar'da satırı da YOK (bkz. `settings-config.ts` "Modüller"). */
  kumasTeknikEnabled: boolean;
  /** Tezgah izleme modülü (Tezgah Salonu canlı ekranı). Varsayılan KAPALI; üretime bağımlı —
   *  bu alan HAM değerdir, etkin değer `production && tezgah` (`useOperationsVisibilityContext`). */
  tezgahEnabled: boolean;
  /** Hedef süre aşıldıktan sonra patrona iletmeden önceki pay (dk, 0..1440, varsayılan 0).
   *  Duruş AÇILIRKEN satıra donar; değişiklik yalnız yeni duruşları etkiler. */
  tezgahEscalationGraceMinutes: number;
  /** Dokuma alarm motoru (HAM değer; etkin = `tezgahEnabled ∧ tezgahAlarmEnabled`). Varsayılan KAPALI;
   *  okuyucu `?? false` ile okur: alanı tanımayan eski sunucuda kapalı sayılır (fail-closed). */
  tezgahAlarmEnabled: boolean;
  /** Sebep girilmemiş duruşun hedef süresi (dk); null = izlenmez. */
  tezgahAlarmUnclassifiedTargetMinutes: number | null;
  /** Üstlenilmemiş alarmın tekrar çalma aralığı (dk). */
  tezgahAlarmRenotifyMinutes: number;
  /** Üstlenilmiş alarm da üst kademeye çıksın mı. */
  tezgahAlarmEscalateWhenAcked: boolean;
  /** Sebepsiz duruşta alarm (sunucu satır yoksa süreden türetir). Alanı tanımayan eski sunucuda yok → kapalı sayılır. */
  tezgahAlarmUnclassifiedEnabled: boolean;
  /** Makine kartı sessizlik eşiği (dk, 1..1440, varsayılan 10) — D4 watchdog. */
  tezgahCollectorSilenceMinutes: number;
  /** Kart duruşunun geçici kapanış eşiği (saat, 1..168, varsayılan 12) — D4 watchdog. */
  tezgahMaxOpenStopHours: number;
  /** Vardiyasız zamanda alarm: WARN (varsayılan) · ALWAYS · REQUIRE_SHIFT. */
  tezgahAlarmNoShiftMode: TezgahAlarmNoShiftMode;
  /** Devere / levent modülü (çözgü kartı · levent stoğu · levent defteri).
   *  Varsayılan KAPALI. ⚠️ İPLİĞE BAĞIMLI, iplik de TİCARETE: bu alan HAM değerdir;
   *  etkin değer `ticaret && iplik && devere`. Faz 1a'da panel satırı YOK (yüzey
   *  aynı fazın son adımında gelir). */
  devereEnabled: boolean;
  /** G3 emanet / konsinye mülkiyet modülü (varsayılan kapalı): top · levent · iplik lotunda sahip müşteri alanı + sevk sahiplik kapısı. */
  emanetEnabled: boolean;
  /** K4P Kalite Güvence modülü (varsayılan kapalı): muayene · 4 puan kuralları · lab testleri · sertifikalar. */
  kaliteGuvenceEnabled: boolean;
  /** Devere Faz 2: içeride sarım + mal kabul iplik satırında lot zorunlu (varsayılan kapalı). */
  devereLotRequired: boolean;
  /** Devere Faz 3: levent tezgah bağı defteri (tak · sök · tüket · bitir · hurda) — varsayılan kapalı. */
  devereMountTracking: boolean;
  /** Devere Faz 3: bağlamada yöntem + başlangıç saati zorunlu — varsayılan kapalı. */
  devereMountTrackingRequired: boolean;
  /** Devere Faz 4: tezgahtan doğan top (KK1 WEAVING + indirme bağı) bağlı leventlerden otomatik tüketim düşer — varsayılan kapalı (elle). */
  devereAutoConsume: boolean;
  /** Fason devere D1: çözgü hesabında sabit fire metresi (backend `DEFAULT_DEVERE_WARP_FIXED_WASTE_M` = 0). */
  devereWarpFixedWasteM: number;
  /** Devere-levent S1: geçmişsiz çözgü kartında yedek devere teslim süresi (gün; backend `DEFAULT_DEVERE_DEFAULT_LEAD_DAYS` = 0 = yok). */
  devereDefaultLeadDays: number;
  /** Devere-levent S4: "N+ gündür dolu bekliyor" levent eşiği (gün; backend `DEFAULT_DEVERE_STALE_FULL_BEAM_DAYS` = 14). */
  devereStaleFullBeamDays: number;
  /** Devere-levent S4: "N+ gündür dışarıda" gövde eşiği (gün; backend `DEFAULT_DEVERE_STALE_OUT_BODY_DAYS` = 30). */
  devereStaleOutBodyDays: number;
  /** Fason devere D4: kapama fire toleransı % (backend `DEFAULT_DEVERE_FASON_WASTE_TOLERANCE_PCT` = 0 = denetim yok). */
  devereFasonWasteTolerancePct: number;
  /** Fason devere D4b (K4): lot karışımı kuralı (backend `DEFAULT_DEVERE_FASON_LOT_POLICY` = WARN). */
  devereFasonLotPolicy: DevereFasonLotPolicy;
  /** Devere ek B1: levent gövdesi envanteri kipi (backend `DEFAULT_DEVERE_BEAM_BODY_MODE` = OFF). */
  devereBeamBodyMode: DevereBeamBodyMode;
  /** Devere ek B1: gövde–tezgâh uyumsuzluğu (backend `DEFAULT_DEVERE_BEAM_BODY_MACHINE_FIT` = WARN). */
  devereBeamBodyMachineFit: DevereBeamBodyMachineFit;
  /** Devere H1: kapanışta kalan ipliğin varsayılan önerisi (backend `DEFAULT_DEVERE_SETTLE_DEFAULT` = WASTE_UP_TO_PLAN). */
  devereSettleDefault: DevereSettleDefault;
  /** Devere-levent S5: kabul sonrası levent kartı basımı (backend `DEFAULT_DEVERE_BEAM_CARD_AUTO_PRINT` = OFF). */
  devereBeamCardAutoPrint: DevereBeamCardAutoPrint;
  /** Devere A1: yeniden sarılan levent beklenen devere ücretine girer mi (backend `readDevereReworkBillable`, kayıt yok = true). */
  devereReworkBillable: boolean;
  /** Devere ek C1: kusurlu levent reddinde fotoğraf zorunlu (backend `readDevereRejectPhotoRequired`, kayıt yok = false). */
  devereRejectPhotoRequired: boolean;
  /** Devere S3: gövde no esnek eşleşme (backend `readDevereBodyNoLooseMatch`, kayıt yok = false). */
  devereBodyNoLooseMatch: boolean;
  /** Devere S3: tartılı bitişte dara gövdeden (backend `readDevereResidualTareFromBody`, kayıt yok = false). */
  devereResidualTareFromBody: boolean;
  /** Devere ek E1: aynı irsaliye no tekrarı (backend `DEFAULT_DEVERE_DUPLICATE_DELIVERY_NOTE` = WARN). */
  devereDuplicateDeliveryNote: DevereDuplicateDeliveryNote;
  /** Devere ek E1: dönüşte tartı (backend `DEFAULT_DEVERE_RECEIVE_WEIGHING` = OPTIONAL). */
  devereReceiveWeighing: DevereReceiveWeighing;
  /** Devere F1: denye önerisi için iplik başına en az tartılı levent (backend `DEFAULT_DEVERE_DENIER_SUGGEST_MIN_BEAMS` = 3). */
  devereDenierSuggestMinBeams: number;
  /** Devere F1: denye önerisi sapma eşiği % (backend `DEFAULT_DEVERE_DENIER_SUGGEST_THRESHOLD_PCT` = 2). */
  devereDenierSuggestThresholdPct: number;
  /** Z1 üretim belge zinciri (2026-09-18) — üç davranış bayrağı, varsayılan KAPALI = bağ opsiyonel (bugünkü davranış). */
  devereBeamWeavingLinkRequired: boolean;
  dokumaRunWeavingOrderRequired: boolean;
  dokumaOrderLineLinkRequired: boolean;
  /** S1 (2026-10-21): top doğuş yolu — `TABLET_DOFF` (bugün) · `KK1_LABEL_OR_ORDER` · `KK1_LABEL_ONLY`. Panel: Dokuma kategorisi (S4b). */
  dokumaRollBirth: DokumaRollBirth;
  /** Dokuma firesi % (backend `DEFAULT_DOKUMA_WEAVING_WASTE_PCT` = 0). */
  dokumaWeavingWastePct: number;
  /** SY-3 I1: iplik ayırma görünürlüğü (HAM; etkin = üretim && dokuma && bayrak). Varsayılan KAPALI. */
  dokumaYarnReservationEnabled: boolean;
  /** K10: firmanın kullandığı mekanizmalar (backend varsayılanı üçü TRUE = bugün). Kapalı olan yeni seçimde görünmez. */
  dokumaMechanismCamEnabled: boolean;
  dokumaMechanismDobbyEnabled: boolean;
  dokumaMechanismJacquardEnabled: boolean;
  /** K9: tarak numarası birimi (backend `DEFAULT_DEVERE_REED_NUMBER_UNIT` = diş/10 cm); çeviri `lib/reed-unit.ts`. */
  devereReedNumberUnit: DevereReedNumberUnit;
  /** T1: tahar planında en çok çerçeve (backend `DRAWING_IN_FRAMES_DEFAULT_MAX` = 12; 1..16). */
  dokumaDrawingInMaxFrames: number;
  /** Dokuma işi modülü (dokuma işi planlama · tezgah koşumu · top indirme).
   *  Varsayılan KAPALI. ⚠️ ÜRETİME BAĞIMLI, tezgah izlemenin KARDEŞİ: bu alan HAM
   *  değerdir; etkin değer `production && dokuma` (`useOperationsVisibilityContext`). */
  dokumaEnabled: boolean;
  /** Maliyet & Teklif modülü (MAL) — varsayılan KAPALI. ⚠️ ÜRETİME BAĞIMLI: bu alan HAM değerdir;
   *  etkin değer `production && maliyet`. Alanı tanımayan eski sunucuda yok → kapalı sayılır. */
  maliyetEnabled: boolean;
  /** Gelen belge taslağı (OCR) modülü (D1) — varsayılan KAPALI. ⚠️ EMANETE BAĞIMLI: bu alan HAM değerdir;
   *  etkin değer `emanet && gelenBelge`. Alanı tanımayan eski sunucuda yok → kapalı sayılır. */
  gelenBelgeEnabled: boolean;
  /** KAPALI rapor anahtarları (katalog `key`leri). `null` = liste OKUNAMADI — "hiçbiri kapalı
   *  değil" DEĞİL; panel fail-closed okur ve rapor çizmez (R2/K5). Yazmada `null` gönderilmez. */
  reportsClosedKeys: string[] | null;
  targetQuantityEnabled: boolean;
  targetWidthEnabled: boolean;
  /** Ana iş emri zinciri (devere → dokuma → terbiye tek seferde) — default false. */
  workOrderChainEnabled: boolean;
  /** Y3: dokumadan doğan top bağlı terbiye iş emrine otomatik eklenir — default false. */
  workOrderChainAutoBatchEnabled: boolean;
  rawWidthEnabled: boolean;
  /** KK1 ham kumaş girişinde ağırlık (kg) alanı — default false; backend ENFORCE eder. */
  kk1WeightEntryEnabled: boolean;
  kk1DuplicateGuardEnabled: boolean;
  /** Hızlı iş emri izni yalnız kendi başlattığı iş emrini düzenler — default false; backend ENFORCE. */
  workOrderQuickOwnOnlyEnabled: boolean;
  /** Patron bulutu olay güdümlü tur (3 sn birleştirme, ≥15 sn aralık) — default false; backend ENFORCE. */
  patronBulutOlayGudumluEnabled: boolean;
  /** KK1 ham giriş çevrimdışı kuyruksuz (online-only) rejimde mi — default false;
   *  mobil ENFORCE eder (açıkken KK1 çevrimdışı kayıt almaz, kayıt+etiket tek nefeste). */
  kk1OnlineOnlyEnabled: boolean;
  /** KK1 etiket geri-okutma doğrulaması (scan-back) — default false; mobil ENFORCE
   *  eder (açıkken basılan etiket okutulmadan yeni top girilemez). */
  kk1LabelScanVerifyEnabled: boolean;
  /** KK1 "Tüm Girişler" tüm operatörlerin kayıtlarını göstersin — default false;
   *  mobil ENFORCE eder (kapalıyken operatör yalnız kendi girdiği topları görür). */
  kk1HistoryAllEntriesEnabled: boolean;
  /** Simüle kantardan gelen çuval tartısı kaydedilebilsin mi — default false;
   *  backend ENFORCE eder (kapalıyken simüle okuma 400). Yalnız demo/eğitim. */
  shippingSimulatedWeightEnabled: boolean;
  returnGradingEnabled: boolean;
  /** Kartela kabulünde cm/kg ölçü alanları + listelerde ölçü gösterimi (false=default, yalnız adet). */
  kartelaMeasurementEnabled: boolean;
  /** İş emri parti kodu otomatik mi üretilsin (true) manuel mi girilsin (false=default). */
  partyCodeAuto: boolean;
  /** Fason Sevk talimatını sahadaki operatör telefondan girebilsin mi (false=default). */
  fasonNoteMobileEntry: boolean;
  /** Mobil cihaz eşleştirmesi zorunlu mu (true=aktif) yoksa pasif mi (false=default).
   *  Pasifken eşleşmemiş tabletler de sisteme girer (makine atfı NULL kalır). ENFORCE edilir. */
  devicePairingRequired: boolean;
  /** Cihaz kanıtı zorunlu mu (false=default; barındırılan kurulumda backend hep true döner). */
  deviceProofRequired: boolean;
  /** Hızlı PIN / QR kartla giriş yalnız onaylı cihazdan mı (false=default; barındırılan
   *  kurulumda backend hep true döner ve kapatılamaz). Açıkken eşleştirme de etkin zorunludur. */
  shortCredentialApprovedDeviceOnly: boolean;
  /** Onaysız (PENDING) tablet yalnız kullanıcı adı + parolayla girebilir mi (false=default;
   *  barındırılanda da zorlanmaz). Yalnız eşleştirme etkin zorunluyken anlamlıdır. */
  deviceUnpairedPasswordLogin: boolean;
  /** Onaylı cihaz yeniden kurulunca donanım kimliğinden onaysız tanınsın (backend varsayılanı true). */
  deviceAutoReattach: boolean;
  /** 2FA'sı açık hesabın PIN/kart girişinde de kod sorulur mu (varsayılan false; süperadminde hep). */
  shortCredentialTotpRequired: boolean;
  /** Web paneli (tarayıcı) girişi 2FA politikası: REQUIRED (varsayılan) | USER_CHOICE (kullanıcı kendi
   *  hesabında kapatabilir). Yalnız süperadmin yazar; eski backend alanı döndürmez → REQUIRED say. */
  webTotpPolicy: "REQUIRED" | "USER_CHOICE";
  /** Web girişinde "Bu cihazı N gün hatırla" süresi (0 = kapalı, default; 1–90). Yalnız süperadmin
   *  yazar; eski backend alanı döndürmez → 0 say (kutu çıkmaz). */
  trustedDeviceDays: number;
  /** Sevk onayı adımı zorunlu mu (false=default). Kapalıyken çuvallar seçilir seçilmez
   *  DOĞRUDAN sevk edilir (createShipment → DISPATCHED, stok o an düşer); açıkken önce
   *  PLANNED sevkiyat kurulur, çıkış ayrıca "Sevk Kapısı" ekranından onaylanır. */
  shipmentConfirmationEnabled: boolean;
  /** Sevkiyatta "araca yüklenen gerçek çuval adedi" elle girilebilsin mi (false=default).
   *  Kapalıyken alan hiç görünmez ve belgede çıkmaz; backend yazmayı da reddeder. */
  shipmentManualSackCountEnabled: boolean;
  /** Çuvalsız sevk (dökme / araba) açık mı (false=default). Kapalıyken tablet kipi görünmez. */
  shipmentLooseLoadEnabled: boolean;
  /** Sevk Çıkışı'nda (el terminali) hazır toplardan sevk kurma (false=default). Ön koşul çuvalsız sevk. */
  shipmentHandheldCreateEnabled: boolean;
  /** Sevk geri alma (storno) yalnız aynı fabrika gününde mi yapılabilsin (false=default,
   *  yani tarih sınırı YOK). Faturalanmış ve iade alınmış sevkiyat koşulları bu ayardan
   *  BAĞIMSIZ, her zaman geçerlidir — bu yalnız ek bir daraltma. Backend ENFORCE eder. */
  shipmentUndoSameDayOnly: boolean;
  /** Sevkiyat siparişe bağlanmalı mı: 'off' (sorma) | 'warn' (default, uyar) |
   *  'block' (zorunlu). Backend ENFORCE eder ama kapı YALNIZ KURULUMDA —
   *  bayrak açılmadan kurulmuş PLANNED sevkiyatların çıkışı kilitlenmez.
   *  `orderless: true` (Siparişsiz devam et) 'block'ta da MUAF. */
  shippingOrderRequirement: ShipmentOrderRequirement;
  /** Ton grubu karışımı sevkte: 'off' (default) | 'warn' | 'block' (Sevk Et 409 `SHADE_MIX`). */
  shippingShadeMixPolicy: ShippingShadeMixPolicy;
  /** "Tükenene kadar" karta yeni sipariş (default OKUTULAN_TOPLAR). Backend ENFORCE eder;
   *  KAPALI + shippingOrderRequirement=block kaydı `warnings` döner (çıkış "Siparişsiz devam et"). */
  itemPhaseOutNewOrder: PhaseOutNewOrder;
  /** "Tükenene kadar" kartın açık sipariş satırında miktar (default SERBEST_UYARILI). */
  itemPhaseOutLineQty: PhaseOutLineQty;
  /** "Tükenene kadar" karta yeni üretim planı açılabilir mi (default true). */
  itemPhaseOutNewPlan: boolean;
  /** Sevk öncesi TÜM çuvallar tartılmış olsun mu (false=default → yalnız yurtdışı
   *  sevk tartı ister). Açıkken Hızlı Sevk KOMPLE kapanır (çuval görünmeden
   *  doğduğu için tartılamaz). Backend ENFORCE eder; ihracat kuralı bayraktan
   *  BAĞIMSIZ olarak her zaman geçerlidir. */
  shippingWeighRequiredEnabled: boolean;
  /** Elle kg girişi yalnız `shipping:write` taşıyan kimlikte mi serbest
   *  (false=default → mobil paketleme izni de yeter). Backend ENFORCE eder.
   *  YENİ İZİN KODU YOK — ayrım mevcut izinlerle kurulur. */
  shippingManualWeightRestrictedEnabled: boolean;
  /** Sevkin fatura izi: 'dis' (default — dış programdan elle işaretlenir) |
   *  'ic' (yalnız ERP faturası damgalar, elle iz 400) | 'ikisi' (serbest, iç
   *  faturası varsa uyarır). Backend ENFORCE eder. İz KALDIRMA her modda açık. */
  shippingInvoiceMode: ShippingInvoiceMode;
  /** Sevk belgesinde ürün adı: 'bizdeki' (default — bugünkü çıktı) |
   *  'musterideki' (müşterinin verdiği ad; karşılığı yoksa bizimki basılır) |
   *  'ikisi' (iki ayrı kolon). Backend UYGULAR (belge renderer'ı okur) —
   *  ad zaten donmuş belgede durur, bu ayar yalnız HANGİSİNİN basılacağını
   *  söyler; eski belgeleri değiştirmez, yeni versiyon doğurmaz. */
  shippingDocItemNameMode: ShippingDocItemNameMode;
  /** Çeki listesi bölümünde ad: 'devral' (default — genel rejimi izler, bugünkü
   *  davranış) | 'bizdeki' | 'musterideki' | 'ikisi'. YALNIZ çeki bölümünü çevirir;
   *  müşteriye giden ürün listesine dokunmaz. */
  shippingDocCekiNameMode: ShippingDocCekiNameMode;
  /** Kapsama rejimi: 'off' (default — bugünkü davranış) | 'warn' | 'block'.
   *  `shippingOrderRequirement` NİYETİ, bu SONUCU ölçer — iki ayrı eksen. */
  shippingOrderCoverage: ShippingOrderCoverage;
  /** Ürün listesinde müşteri rengi AYRI sütun mu (default false = bugünkü birleşik dize). */
  shippingDocProductColorSplit: boolean;
  /** Paketleme grubu (çalışma yaftası) açık mı — default false = bugünkü düz liste. */
  packingGroupsEnabled: boolean;
  /** Grup numara rejimi: 'artan' (default) | 'bosluk-doldur'. */
  packingGroupNumbering: PackingGroupNumbering;
  /** Grup davranış modu: 'grup' (default = bugünkü) | 'sevk-partisi'. */
  packingGroupMode: PackingGroupMode;
  /** Ambalaj no 0'dan mı başlar (default false). */
  packageNoStartsAtZero: boolean;
  /** Ambalaj no atama modu (default 'otomatik-ezilebilir'). */
  packageNoMode: PackageNoMode;
  /** Ambalaj no sayaç rejimi (default 'artan'). */
  packageNumbering: PackageNumbering;
  /** Partisiz çuval açma yasak (default false). */
  packingLotRequired: boolean;
  /** Kısmi sevk serbest (default TRUE). */
  packingLotPartialDispatch: boolean;
  /** Belgede parti adı + ambalaj no kolonu (default false). */
  shippingDocPackingLot: boolean;
  /** İrsaliye/çeki listesine sevkiyat içi çuval sırası kolonu (default false = bugünkü çıktı). */
  shippingSackSeqOnDoc: boolean;
  /** Sıra ön eki — serbest metin, en çok 8 karakter (default ""). */
  shippingSackSeqPrefix: string;
  /** Ön ek eski belgelere de uygulansın (default false = sevk anındaki ön ek donar). */
  shippingSackSeqPrefixLive: boolean;
  /** İade irsaliyesi dipnotu — serbest metin ≤300 (default "" = basılmaz); belge ilk basımda donar. */
  shippingReturnFootnote: string;
  /** Sıra başlangıcı (default 1; 0–999). */
  shippingSackSeqStart: number;
  /** Etikette toplam da yazılsın: "3/100" (default false). */
  shippingSackSeqShowTotal: boolean;
  /** Partisiz çuvalın ambalaj no'su: 'sevkte' (default) | 'acilista'. */
  packingPoolPackageNo: PackingPoolPackageNo;
  /** Çuval/grup içerik dökümünde ad: 'ikisi' (default) | 'bizdeki' | 'musterideki'. */
  sackDumpNameMode: SackDumpNameMode;
  /** Tahsiste EN toleransı açık mı (default false = tam eşitlik). Kumaş ve renk KESİN. */
  shippingAllocWidthToleranceEnabled: boolean;
  /** Tolerans (cm) — yalnız bayrak açıkken uygulanır. */
  shippingAllocWidthToleranceCm: number;
  /** Tahsis sipariş miktarını aşabilir mi — fazla sevk deftere yazılır (default false). */
  shippingAllowOverAllocation: boolean;
  /** Sevke hazırlık kuralı (D4-J1): ALL_DONE (default) | METER_THRESHOLD. */
  shippingReadyRule: "ALL_DONE" | "METER_THRESHOLD";
  /** METER_THRESHOLD toleransı (%), 0–20, default 2. */
  shippingReadyTolerancePct: number;
  /** Sevke hazır bildirim birimleri (default boş = kapalı; bildirim D4-J2). */
  shippingReadyNotifyUnits: Array<"IE" | "GB" | "PARTI">;
  /** Sevke hazır tarama periyodu (dk), 1–60, default 5 (bildirim D4-J2). */
  shippingReadyScanMinutes: number;
  /** Müşteri şubeleri (sevk noktaları) UI'da açık mı (true=default). Kapalıyken müşteri
   *  formundaki Şubeler sekmesi/taslağı ve sipariş formundaki şube seçimi gizlenir.
   *  Salt UI rehberi — mevcut kayıtlardaki branchId verisi korunur. */
  customerBranchesEnabled: boolean;
  /** Tambur'da çıkan top metresi kayıtlı (giriş) metreyi aşabilsin mi (true=default/açık).
   *  Açıkken operatör kayıtlıdan fazla ölçtüğünde (örn. 100m açık kumaşı 150m top yapma)
   *  onay sonrası kabul edilir; kaynak top tamamen tüketilir. Backend ENFORCE eder. */
  tamburOverQuantityEnabled: boolean;
  /** Tambur "TÜMDEN geri al" yalnız AYNI FABRİKA GÜNÜ içinde yapılabilsin mi
   *  (false=default, sınır YOK). Asıl koruma parçaların kendisindedir (çuvala
   *  okutulmuş / sevke girmiş / yeniden kesilmiş parça zaten reddedilir); sert
   *  bir süre sınırı dün akşamki hatayı sabah düzeltmeyi imkânsız kılabilir.
   *  TEK PARÇA iptali bu ayardan ETKİLENMEZ. Emsal: shipping.undoDispatchSameDayOnly. */
  tamburUndoFullSameDayOnly: boolean;
  /** D4-B1: Tambur kesiminde simüle metre kabul (true=default, bugünkü davranış; SIMULATED damgalı). */
  tamburSimulatedMeterEnabled: boolean;
  /** D4-B1: Tambur kesiminde ölçüm kaynağı zorunlu (false=default; önce tüm tabletler yeni sürümde olmalı). */
  tamburMeasureSourceRequired: boolean;
  /** D4-B5k: süresi geçmiş sayaç kalibrasyonunda uyarı (KAPALI=default; ölçüm engellenmez). */
  tamburCalibrationCheck: TamburCalibrationCheck;
  /** Kısa kesimde otomatik A1 — FABRİKA VARSAYILANI (false=default). Kural mobil
   *  tarafta koşar (`shortCutQuality.ts`); backend ENFORCE ETMEZ. Tablet
   *  yetkilisi cihaz bazında ezebilir (o tercih sunucuya gitmez). */
  tamburShortCutA1Enabled: boolean;
  /** Kısa kesim eşiği (metre). null = girilmemiş → bayrak açık olsa da kural
   *  ateşlemez (panel bunu uyarı satırıyla söyler). */
  tamburShortCutA1ThresholdM: number | null;
  /** Tambur plan kapısı en eşiği (cm), default 10; 0 = her farkta sorar (D4-E1). */
  tamburPlanGateWidthToleranceCm: number;
  /** Tambur plan kapısı en kontrolü (default ENFORCE); OFF yalnız en kolunu atlar, renk kapısı aynı. */
  tamburPlanGateWidthCheck: "ENFORCE" | "OFF";
  /** Tambur finalize çocuk top en kaynağı (default WO_TARGET_FIRST = bugünkü; D4-E3). */
  tamburChildWidthSource: "WO_TARGET_FIRST" | "MEASURED_FIRST";
  /** Tambur etiket basım zamanı (default EACH = bugünkü; Gülkesim S5). */
  tamburLabelPrintTiming: "EACH" | "END";
  /** Müşteri barkodu nerede doğar (default NONE = bugünkü; D4-F2 `label.customerCodeAt`). */
  labelCustomerCodeAt: "NONE" | "TAMBUR_OUTPUT";
  /** Tablet Tambur açık kart listesi oturum istasyonuyla süzülsün mü (false=default; ister 2.8). */
  tamburListByStationEnabled: boolean;
  /** Dokuma kapalıyken de kurşun/tambur/brode makinesi duruşu kaydedilsin mi (false=default; D4-A1). */
  machineStopTrackingEnabled: boolean;
  /** Açık duruşta tablet gramaj/metre girişinde uyarı (false=default; D4-A2b, K2 — yalnız uyarı). */
  machineStopOpenWarningEnabled: boolean;
  /** Fason kabulünde çekme (giden↔dönen metraj farkı) uyarısı çıksın mı (true=default).
   *  Boyahanede kumaş çeker — 250 m giden mal 220 m döner. Kapalıyken ekran farkı
   *  yalnız bilgi olarak yazar, uyarı/onay çıkarmaz. Sapma defterine yazım bu
   *  ayardan BAĞIMSIZDIR (fark her hâlükârda kaydedilir). */
  fasonShrinkWarnEnabled: boolean;
  /** Fason kabulünde İE hedef çeşit değeri (desen) doğan topa (D4-D3, K8; default false). */
  fasonReceiptApplyTargetVariant: boolean;
  /** Çekme toleransı — YÜZDE (default 10). Altındaki fark uyarı üretmez.
   *  ⚠️ null DÖNMEZ: alan temizlenirse fabrika varsayılanına döner. */
  fasonShrinkTolerancePct: number;
  /** F6: fason termin genel gün sayısı; 0 = termin yok (varsayılan). */
  fasonExpectedReturnDays: number;
  /** Mükerrer paneli — bulanık ad eşleştirme açık mı (true=default). Kapalıyken
   *  yalnız kesin ad + kimlik çakışması aday üretir. */
  /** Demo kurulumu mu — panelde DEMO rozeti + senaryo yardımcıları. */
  demoModeEnabled: boolean;
  duplicatesFuzzyEnabled: boolean;
  /** Mükerrer paneli — bulanık benzerlik eşiği, YÜZDE (default 90, 50-100).
   *  ⚠️ null DÖNMEZ: alan temizlenirse fabrika varsayılanına döner. */
  duplicatesFuzzyThresholdPct: number;
  /** Kurşun bypass düzeni açık mı (false=default). Kurşun makinelerinde tablet YOK:
   *  iş fiziksel olarak yapılır ama dijital izlenmez; yetkili "Kurşun Dağıtım"
   *  ekranından işi fiziksel bir kurşun MAKİNESİNE atar (istasyon değil — PROCESS_QC
   *  türünde tek istasyon vardır, altındaki makinelerden biri seçilir), Tambur kartı
   *  okutunca kurşun adımı SESSİZCE tamamlanır (operatör onayı yok).
   *  Açıkken "Kurşun Sırası" ekranı gizlenir (karo + route). Backend YALNIZ YENİ ATAMA
   *  oluşturmayı kapılar — dağıtılmış iş emirleri bayrak kapansa da bypass ile
   *  bitirilir (rejim atama satırında kalıcıdır). */
  kursunBypassEnabled: boolean;
  /** H1: kurşun metre ölçümü — backend `KursunMeterCapture` aynası. */
  kursunMeterCapture: KursunMeterCapture;
  /** H1: SIMULATED metre okuması (varsayılan kapalı). */
  kursunSimulatedMeterEnabled: boolean;
  /** H2: sapma eşiği metre / yüzde (0 = eşik yok). */
  kursunMeterVarianceThresholdM: number;
  kursunMeterVarianceThresholdPct: number;
  /** H2: sapma tabanı ve onay kipi — backend aynası. */
  kursunMeterVarianceBasis: "DECLARED_IN" | "MEASURED_IN";
  kursunMeterVarianceApproval: "NONE" | "OPERATOR_REASON" | "SUPERVISOR_PIN" | "OFFICE";
  /** H1b: çıkış metresi stok kipi — backend `KursunMeterStockMode` aynası (varsayılan RECORD). */
  kursunMeterStockMode: "RECORD" | "APPLY";
  /** K16: atanan kurşun makinesi — backend `KursunMachineAssignMode` aynası (varsayılan SUGGEST). */
  kursunMachineAssignMode: "SUGGEST" | "ASSIGNED_ONLY_WARN";
  /** K29: rota uygulaması — backend `ProductionRouteMode` aynası (varsayılan SEQUENTIAL). */
  productionRouteMode: "SEQUENTIAL" | "SCAN";
  /** K29: okutmayla rota kapsamı — backend aynası (varsayılan SELECTED). */
  productionScanRouteStations: "SELECTED" | "ALL";
  /** D4-F1: okutmada müşteri barkodu araması — backend aynası (varsayılan false). */
  scanCustomerCodeLookupEnabled: boolean;
  /** Parti no KISA ve DÖNEN mi (P01…P99, 99'dan sonra P01)? Default TRUE/AÇIK.
   *  Backend ENFORCE eder (`generateBatchNumberTx`). Kapalıyken eski
   *  `P + GGAAYY + günlük sıra` kalıbına düşülür.
   *  ⚠️ Açıkken parti no BENZERSİZ DEĞİLDİR — numara birkaç günde bir yeniden
   *  kullanılır (fabrika numaralı fiziksel parti plakası kullanıyor). Partinin
   *  kimliği `id`'dir; hiçbir yerde `batchNumber` ile eşleştirme yapma. */
  batchShortNumberEnabled: boolean;
  /** İş emri formundaki "Son Kullanılan Parti No" rozeti (yalnız gösterim). */
  batchLastNumberHintEnabled: boolean;
  /** TOP KALİTESİ ZORUNLU mu (D6)? Default FALSE = bugünkü davranış (kalite
   *  opsiyonel, `qualityGrade` NULL doğabilir). Backend ENFORCE eder ama DAR
   *  kapsamda: KK1/manuel giriş · Tambur kalan-kuyruk topu · depo kesimi ·
   *  iş emri kapanışının WAREHOUSE/A1_STOCK satırları. Kapsam DIŞI (bilinçli):
   *  açık kumaş kesimi · fason kabul doğumu · son-adım finalize · iade kabulü.
   *  ⚠️ ÖNKOŞUL: kalan-kuyruk dalı için tablette "kalan parça kalitesi" alanı
   *  olan APK gerekir. */
  qualityGradeRequiredEnabled: boolean;
  /** Açık parti yokken sunucu partiyi KENDİSİ açsın mı (D7)? Default FALSE.
   *  ⚠️ "Parti zorunlu" DEĞİL: elle parti yaratan bir uç/ekran olmadığı için
   *  "zorunlu" seçeneği çıkışsız bir kapı olurdu (ayrı paket). */
  batchAutoCreateEnabled: boolean;
  /** Oturum (JWT) ömrü — DAKİKA (default 480 = 8 saat; 1..43200 = 30 gün). Giriş
   *  sonrası token kaç dakika geçerli kalır; süre dolunca (aktif kullanırken bile)
   *  yeniden giriş gerekir. Backend ENFORCE eder (yalnız sonraki girişlere uygulanır;
   *  mevcut açık oturumlar süreleriyle devam eder). Tek kaynak budur. */
  sessionDurationMinutes: number;
  /** Geriye uyum: oturum ömrü — saat. Backend `sessionDurationMinutes`'ten türetir
   *  (Math.max(1, round(dk/60))). Yeni yazımlarda `sessionDurationMinutes` gönderilir. */
  sessionDurationHours: number;
  /** Hareketsizlik zaman aşımı — dakika (default 0 = kapalı). >0 iken panel bu kadar
   *  dakika hiç işlem (fare/klavye) görmezse otomatik çıkış yapar. Frontend ENFORCE eder. */
  idleTimeoutMinutes: number;
  /** Çalışma oturumu (saha — kim hangi makinede) idle zaman aşımı — dakika (default 20;
   *  0 = kapalı). Backend TEMBEL enforce: süre dolan oturum okuma anında IDLE kapanır;
   *  operatör bir sonraki işlemde yeniden yer onayı verir. */
  workSessionIdleTimeoutMinutes: number;
  /** Token süresi dolunca istemci otomatik çıkış yapsın mı (default true; mobil+electron).
   *  Client ENFORCE: JWT exp'e göre zamanlayıcı kurulur, süre dolunca oturum kapanır. */
  autoLogoutOnExpiry: boolean;
  /** Mobil hareketsizlik kilidi açık mı (default true). Client ENFORCE (yalnız mobil):
   *  tablet bu kadar dakika kullanılmazsa kilit ekranı; work session açık kalır. */
  mobileIdleLockEnabled: boolean;
  /** Mobil hareketsizlik kilidi süresi — dakika (1..120, default 10). Client ENFORCE (mobil). */
  mobileIdleLockMinutes: number;
  /** Mobil uygulama arka plana geçince (operatör çıkınca) anında kilitlensin mi
   *  (default true). Idle kilitten bağımsız. Client ENFORCE (yalnız mobil). */
  mobileLockOnBackground: boolean;
  /** Çevrimdışıyken tablet hareketsizlik + arka plan kilidi ertelenir (default false). Client ENFORCE (yalnız mobil). */
  mobileOfflineLockDefer: boolean;
  /** Masaüstü/web giriş ekranı son kullanıcıyı hatırlar, yalnız parola sorar (default false). Sistem hesabı hatırlanmaz. Client ENFORCE (panel). */
  rememberLastUser: boolean;
  /** Mutlak oturum tavanı — gün (default 30, 0..365; 0 = 30 gün sert tavan). Zaman aşımı kapalı
   *  olsa bile token en fazla bu kadar gün yaşar (sızan token sonsuza kadar geçerli
   *  kalmasın). Backend ENFORCE eder (issueToken). */
  absoluteSessionCapDays: number;
  /** Hızlı PIN + kart giriş deneme kilidi açık mı (default true). Backend ENFORCE
   *  (login-lockout middleware). Kapalıyken deneme kilidi hiç uygulanmaz. */
  pinLockoutEnabled: boolean;
  /** Kilit tetiklenene kadar izin verilen ardışık yanlış deneme (default 5, 1..20). */
  pinLockoutAttempts: number;
  /** Kısa ceza süresi — saniye (default 60, 5..3600). Eşik aşılınca bu kadar bloklanır. */
  pinLockoutPenaltySec: number;
  /** Kaç ceza turundan sonra uzun cezaya geçilir (default 3, 1..20). */
  pinLockoutEscalateAfter: number;
  /** Uzun ceza süresi — dakika (default 15, 1..1440). Escalate eşiğine varınca uygulanır. */
  pinLockoutLongPenaltyMin: number;
  /** Aynı hesabın aynı tip cihazda 2. oturumuna karşı politika (default 'kick').
   *  kick = eskiyi düşür, notify = kullanıcıya sor, off = sınırsız. Backend (login) enforce. */
  sameTypeSessionPolicy: SameTypeSessionPolicy;
  /** Mobil giriş yöntemleri: list (kullanıcı+şifre), pin (SALT hızlı-PIN — kullanıcı
   *  seçme yok, benzersiz PIN), card (QR personel kartı). En az biri etkin; login
   *  ekranı primary ile açılır, diğerleri "Diğer giriş yöntemleri"nde. Backend ENFORCE. */
  loginMethods: { enabled: LoginMethod[]; primary: LoginMethod };
  /** Saha #6: top etiketi kopya adedi (default 2 — topun üstüne + altına). 1-5. */
  labelCopies: number;
  /** Akış etiketi adedini kim belirler: GLOBAL (varsayılan — `labelCopies`) | STATION
   *  (tablet seçer; varsayılanı istasyon kartında, boşsa `labelCopies`). Backend çözer. */
  labelCopiesSource: LabelCopiesSource;
  /** D4-F3 (`label.customerCodeMissing`; varsayılan BLOCK). */
  labelCustomerCodeMissing: LabelCustomerCodeMissing;
  /** Faz-2 opt-in: native komutları yazıcıya doğrudan (RAW TCP 9100) gönder (default false). */
  nativeSendEnabled: boolean;
  /** Mobil (HC-06/BT) baskıda raster GW bitmap gönderilsin mi (default false → komut yolu).
   *  Electron raster'ından (PeripheralDevice.rasterMode) bağımsız; sahada yavaşsa kapatılır. */
  mobileRasterEnabled: boolean;
  /** Fire ("etiketsiz" işaretli — QualityGrade.skipLabel) kalitede de OTOMATİK
   *  etiket basılsın mı (default false). Elle baskı onayla mümkün. Mobil ENFORCE. */
  scrapGradeLabelEnabled: boolean;
  /** Cihazsız baskı/önizleme (Etiket Stüdyosu, kartela) için sistem varsayılan etiket
   *  medyası. Yazıcı cihazı seçiliyse onun medyası önceliklidir; bu yalnız fallback. */
  defaultLabelMedia: DefaultLabelMedia;
  /** Refakat kartı marka/içerik ayarı (firma adı + bölüm görünürlükleri). */
  travelerCardConfig: TravelerCardConfig;
  /** Belge künyesi (adres/tel/vergi) — irsaliye/çeki üst bloğunda basılır. */
  companyLetterhead: CompanyLetterhead;
  /** Gönderici resmi künyesi (VKN/TCKN, unvan, vergi dairesi, adres) — e-belge kimliği. */
  companyLegalIdentity: CompanyLegalIdentity;
  /** e-İrsaliye yapılandırması (bağdaştırıcı + yürürlük tarihi); varsayılan Kapalı. */
  eIrsaliyeConfig: EIrsaliyeConfig;
  /** Yazdırılan belgelerin içerik ayarı (canlı). resolveDocConfig ile çözülür. */
  documentsConfig: DocumentsConfig;
  /** Otomatik gece yedeğinin saati (0-23, SUNUCUNUN yerel saati; default 3).
   *  Backend ENFORCE eder — zamanlayıcı her turda okur, değişiklik için sunucuyu
   *  yeniden başlatmak GEREKMEZ (en geç 15 dk içinde geçerli olur). */
  backupHour: number;
  // bildirim: kişisel gelen kutusu + yeni zil — default false (bugünkü zil); okuyan N1-ZIL.
  bildirimGelenKutusuEnabled: boolean;
  // bildirim: patron telefonuna push (köprü P2) — default false (cihaz kaydı 409, buluta istek yok).
  bildirimPatronPushEnabled: boolean;
  /** `stok.yaslanan` yaş çıpası — backend `StockAgingSource` aynası (default `depo-giris`). */
  notificationStockAgingSource: "depo-giris" | "durum-degisimi";
  /** `stok.yaslanan` top kapsamı — backend `StockAgingScope` aynası (default `raf`). */
  notificationStockAgingScope: "raf" | "depodaki-her-top";
  /** `genel.gun-sonu-ozeti` pencere saati "SS:DD" — backend aynası (default `00:00` = biten fabrika günü). */
  notificationDailySummaryTime: string;
  // belge-sablon: tasarımcı + yayın SoD bayrakları — default false (bugünkü Sistem tasarımı).
  documentDesignerEnabled: boolean;
  documentPublishSodEnabled: boolean;
}

/** Lisansın kapattığı modül nedeni — backend `ModuleClosedReason` aynası. */
export type ModuleClosedReason = "LISANSTA_YOK" | "DONDURULDU" | "ANAHTAR_YOK";
export interface LicenseModuleBlock {
  kip: "gozlem" | "zorla";
  /** DB anahtarı (`maliyet.enabled`); gözlemde daima boş. */
  kapaliModuller: ReadonlyArray<{ anahtar: string; neden: ModuleClosedReason }>;
}

export { DEFAULT_COMPANY_LETTERHEAD };
export { DEFAULT_COMPANY_LEGAL_IDENTITY, DEFAULT_EIRSALIYE_CONFIG };
export type { CompanyLegalIdentity, EIrsaliyeConfig };

/**
 * Kısa parti sayacının anlık durumu (`GET /api/batches/number-state`).
 * Bayrak kapalıyken `enabled:false` gelir ve numara alanları `null`'dır.
 */
export interface BatchNumberState {
  enabled: boolean;
  min: number;
  max: number;
  /** En son kullanılan numara; hiç kısa parti doğmadıysa null. */
  last: number | null;
  /** Sıradaki numara — ÖNİZLEME, rezervasyon değil. */
  next: number | null;
  lastCode: string | null;
  nextCode: string | null;
  /** Aralığın KOD hâli — panel ön eki/haneyi kendisi kurmaz (biçim ayardan). */
  minCode?: string;
  maxCode?: string;
}

/**
 * `GET /api/feature-flags` yükü — bayraklar + kapı DURUMU.
 *
 * ⚠️ `settingsPasswordRequired` bir BAYRAK DEĞİL, `FeatureFlags` sözleşmesinin
 * içinde de değil (backend onu yanıta ayrıca ekler): bayrak olsaydı dört
 * kapıdan geçip YAZILABİLİR olurdu ve 30 sn'lik bayrak önbelleğine takılıp
 * kaldırılmış bir şifreyi sormaya devam ederdi. Panel bunu yalnız BİLGİ olarak
 * kullanır (kilit ikonu) — kapıyı sunucu uygular.
 */
/**
 * ⚠️ `numberSources` da bayrak DEĞİL, aynı gerekçeyle yanıta ayrıca eklenir:
 * istemci "elle numara alanını çizeyim mi, zorunlu mu" kararını buradan verir.
 * Yeni bir uç açılmadı — izin guard'sız uç sayısı cırcırlı bir tabandır ve onu
 * bir form ayrıntısı için yükseltmek kapıyı gevşetirdi.
 */
/** Yürürlüğe girmemiş (iptal edilebilir) saat dilimi değişikliği. */
export interface FactoryTimezonePending {
  id: string;
  timeZone: string;
  validFrom: string;
  previousTimeZone: string;
}

/** `GET /api/feature-flags/factory-timezone/preview` — hiçbir şey yazmaz. */
export interface FactoryTimezonePreview {
  current: string;
  proposed: string;
  /** Yazılırsa bir dönem eklenir mi. */
  changed: boolean;
  /** Kayıtlı değer geçersiz — yürürlükteki dilimi kaydetmek de onu düzeltir. */
  storedInvalid?: boolean;
  /** Bekleyen değişiklik varken yenisi yazılamaz (önce iptal). */
  pending: FactoryTimezonePending | null;
  currentOffset: string;
  proposedOffset: string;
  todayCurrent: string;
  /** Yürürlük anı (ISO) ve o anın iki dilimdeki duvar saati (`dd.MM.yyyy HH:mm`). */
  effectiveFrom: string | null;
  effectiveFromCurrentLocal: string | null;
  effectiveFromProposedLocal: string | null;
  /** Geçişin dokunduğu fabrika günleri ve süreleri (saat). */
  transitionDays: Array<{ day: string; hours: number }>;
  warnings: string[];
}

export type FactoryTimezonePeriodStatus = "YURURLUKTE" | "BEKLIYOR" | "GECMIS" | "IPTAL_EDILDI" | "IPTAL_KAYDI" | "ETKISIZ";

/** `GET /api/feature-flags/factory-timezone/periods` — dönem defteri (en yeni önce). */
export interface FactoryTimezonePeriodRow {
  id: string;
  timeZone: string;
  validFrom: string;
  createdAt: string;
  reason: string | null;
  reversesPeriodId: string | null;
  valid: boolean;
  status: FactoryTimezonePeriodStatus;
  createdBy: { id: string; username: string; fullName: string; isSystemAccount: boolean } | null;
}

export type FeatureFlagsView = FeatureFlags & {
  settingsPasswordRequired?: boolean;
  numberSources?: NumberSourceInfo[];
  /** Fabrikanın ŞU ANKİ saat dilimi (IANA, salt-okunur). */
  factoryTimezone?: string;
  /** İlk dönemden önceki dilim + etkin dönemler: her an kendi dönemindeki dilimle basılır (`lib/factory-time`). */
  factoryTimezoneBase?: string;
  factoryTimezonePeriods?: Array<{ validFrom: string; timeZone: string }>;
  /** Yürürlüğe girmemiş değişiklik; eski backend göndermez. */
  factoryTimezonePending?: FactoryTimezonePending | null;
  /** Kayıtlı dilim geçersiz (sunucu `factoryTimezone` ile açıldı) — metin sunucunun; eski backend göndermez. */
  factoryTimezoneWarning?: { code: string; message: string } | null;
  /** Lisans modül tavanı — SALT OKUNUR (PATCH alanı değil), backend `LicenseModuleBlock` aynası. Modül
   *  şalterleri HAM gelir; etkin değer `lib/license/module-enabled.ts`ten. Eski sunucu göndermez → tavan yok. */
  license?: LicenseModuleBlock;
};

export type TezgahAlarmNoShiftMode = "WARN" | "ALWAYS" | "REQUIRE_SHIFT";
/** H1: kurşun metre ölçümü — backend `KursunMeterCapture` aynası. */
export type KursunMeterCapture = "OFF" | "OUT" | "IN_OUT";

/** Fason devere D4b (K4) — backend `DevereFasonLotPolicy` aynası. */
export type DevereFasonLotPolicy = "FREE" | "WARN" | "SINGLE_LOT";
/** Devere ek B1 — backend `DevereBeamBodyMode` / `DevereBeamBodyMachineFit` aynası. */
export type DevereBeamBodyMode = "OFF" | "OPTIONAL" | "REQUIRED";
export type DevereBeamBodyMachineFit = "WARN" | "BLOCK";
/** Devere H1 — backend `DevereSettleDefault` aynası. */
export type DevereSettleDefault = "WASTE_UP_TO_PLAN" | "KEEP" | "RETURN" | "WASTE_ALL";
/** Devere-levent S5 — backend `DevereBeamCardAutoPrint` aynası. */
export type DevereBeamCardAutoPrint = "OFF" | "ASK" | "ALWAYS";
/** Devere ek E1 — backend `DevereDuplicateDeliveryNote` / `DevereReceiveWeighing` aynası. */
export type DevereDuplicateDeliveryNote = "ALLOW" | "WARN" | "BLOCK";
export type DevereReceiveWeighing = "OFF" | "OPTIONAL" | "REQUIRED";
/** K9: tarak numarası birimi — backend `DevereReedNumberUnit` aynası. */
export type DevereReedNumberUnit = "DENTS_PER_10CM" | "DENTS_PER_CM";
/** S1: top doğuş yolu — backend `DokumaRollBirth` aynası. */
export type DokumaRollBirth = "TABLET_DOFF" | "KK1_LABEL_OR_ORDER" | "KK1_LABEL_ONLY";
export type AlarmShiftNotice = "NO_SHIFT_DEFINED" | "NO_SHIFT_NOW";
/** `GET /api/feature-flags/tezgah-alarm-shift-status` — ayar ekranının KAYITLI durum şeridi + açma kilidi. */
export interface TezgahAlarmShiftStatus {
  alarmEnabled: boolean;
  mode: TezgahAlarmNoShiftMode;
  shiftDefined: boolean;
  currentShift: unknown;
  notice: AlarmShiftNotice | null;
  /** Vardiya tanımı yokken alarmın AÇILAMAYACAĞI kipler. */
  enableBlockedModes: TezgahAlarmNoShiftMode[];
}

export const featureFlagService = {
  getTezgahAlarmShiftStatus: () =>
    apiClient.get<ApiResponse<TezgahAlarmShiftStatus>>("/api/feature-flags/tezgah-alarm-shift-status").then((r) => r.data),
  get: (): Promise<ApiResponse<FeatureFlagsView>> =>
    apiClient.get<ApiResponse<FeatureFlagsView>>("/api/feature-flags").then((r) => {
      applyServerFactoryTimezone(r.data?.data);
      applyTermRegime(r.data?.data);
      return r.data;
    }),

  /**
   * ⚠️ AYAR ŞİFRESİ KAPISINDAN GEÇER. İstek önce şifresiz gider; sunucu
   * isterse diyalog açılır ve AYNI yük başlıkla tekrarlanır (yük burada
   * yeniden hesaplanmaz — çağıranın verdiği `flags` nesnesi birebir gider).
   */
  update: (flags: Partial<FeatureFlags>): Promise<ApiResponse<FeatureFlags>> =>
    withSettingsPassword((headers) =>
      apiClient
        .patch<ApiResponse<FeatureFlags>>("/api/feature-flags", flags, { headers })
        .then((r) => r.data),
    ),

  /** Saat dilimi değişikliğinin önizlemesi (yürürlük anı, geçiş günü) — yazmadan önce gösterilir. */
  previewFactoryTimezone: (timeZone: string): Promise<ApiResponse<FactoryTimezonePreview>> =>
    apiClient
      .get<ApiResponse<FactoryTimezonePreview>>("/api/feature-flags/factory-timezone/preview", { params: { timeZone } })
      .then((r) => r.data),

  /** Saat dilimi dönem defteri (kim, ne zaman, hangi durumda). */
  listFactoryTimezonePeriods: (): Promise<ApiResponse<FactoryTimezonePeriodRow[]>> =>
    apiClient.get<ApiResponse<FactoryTimezonePeriodRow[]>>("/api/feature-flags/factory-timezone/periods").then((r) => r.data),

  /**
   * Saat dilimi değişikliği PLANLAR — yeni dilim bir sonraki gün başından geçerli dönem olur, geçmiş kayıtlar
   * değişmez. TEK yazma ucu (PATCH bu alanı taşımaz). `expectedCurrent` önizlemede görülen dilimdir: arada
   * başkası değiştirdiyse 409 `FACTORY_TIMEZONE_CHANGED`, bekleyen değişiklik varsa 409 `FACTORY_TIMEZONE_PENDING`.
   * AYAR ŞİFRESİ KAPISINDAN GEÇER.
   */
  updateFactoryTimezone: (body: { timeZone: string; expectedCurrent: string; reason?: string }): Promise<
    ApiResponse<{ timeZone: string; changed: boolean; effectiveFrom: string | null; pending: FactoryTimezonePending | null }>
  > =>
    withSettingsPassword((headers) =>
      apiClient
        .put<ApiResponse<{ timeZone: string; changed: boolean; effectiveFrom: string | null; pending: FactoryTimezonePending | null }>>(
          "/api/feature-flags/factory-timezone", body, { headers },
        )
        .then((r) => r.data),
    ),

  /** Bekleyen değişikliği iptal eder (ters kayıt; silme değil). AYAR ŞİFRESİ KAPISINDAN GEÇER. */
  cancelFactoryTimezoneChange: (body: { periodId: string; reason?: string }): Promise<
    ApiResponse<{ cancelledId: string; timeZone: string; validFrom: string }>
  > =>
    withSettingsPassword((headers) =>
      apiClient
        .post<ApiResponse<{ cancelledId: string; timeZone: string; validFrom: string }>>(
          "/api/feature-flags/factory-timezone/cancel", body, { headers },
        )
        .then((r) => r.data),
    ),

  /**
   * Kısa parti sayacının durumu — Genel Ayarlar'daki göstergeyi besler.
   *
   * FeatureFlags'ten AYRI uç: bu bir ayar değil türetilmiş bir DEĞER (canlı veriden
   * okunur) ve her uygulama açılışında ödenmesi gereksiz bir sorgu olurdu.
   *
   * ⚠️ `next` ÖNİZLEMEDİR, rezervasyon DEĞİL — arada bir parti doğarsa gerçekleşen
   * numara farklı olur. Yüzey bunu "sıradaki" der, "ayrılmış" demez.
   */
  getBatchNumberState: (): Promise<ApiResponse<BatchNumberState>> =>
    apiClient.get<ApiResponse<BatchNumberState>>("/api/batches/number-state").then((r) => r.data),

  /** Güncel belge logosu (data-url; yoksa null). FeatureFlags'ten ayrı uç —
   *  base64 app-start yükünü şişirmesin diye yalnız ihtiyaç anında çekilir. */
  getDocumentsLogo: (): Promise<ApiResponse<{ dataUrl: string | null }>> =>
    apiClient.get<ApiResponse<{ dataUrl: string | null }>>("/api/feature-flags/documents-logo").then((r) => r.data),

  /** Belge logosunu güncelle (dataUrl=null → kaldır). PNG/JPEG/SVG, ~100KB sınırı. */
  /** ⚠️ Ayar şifresi kapısından geçer (firma kimliği — belge muafiyeti YOK). */
  setDocumentsLogo: (dataUrl: string | null): Promise<ApiResponse<{ dataUrl: string | null }>> =>
    withSettingsPassword((headers) =>
      apiClient
        .put<ApiResponse<{ dataUrl: string | null }>>(
          "/api/feature-flags/documents-logo",
          { dataUrl },
          { headers },
        )
        .then((r) => r.data),
    ),
};

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
}

export const currencyService = {
  list: (): Promise<ApiResponse<CurrencyOption[]>> =>
    apiClient.get<ApiResponse<CurrencyOption[]>>("/api/currencies").then((r) => r.data),
};
