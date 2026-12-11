// =============================================================================
// AYAR SATIRI → MODÜL AİDİYETİ (TEK KAYNAK)
// =============================================================================
// "Bu bayrak hangi modülün parçası?" sorusunun TEK cevabı bu tablodur.
//
// NEDEN VAR (2026-09-04, kullanıcı kararı): modüller PARAYLA SATILIYOR. Satın
// alınmamış bir modülün bayrakları Özellik Anahtarları ekranında çizildiğinde
// fabrika sahibi "bu modül zaten içinde varmış" diye okuyor — ürünün ticari
// sınırı ekranda görünmüyor. Somut vaka: `iplik.enabled` KAPALI bir kurulumda
// "İplik" sekmesi ve `yarnBlockNegativeBalanceEnabled` satırı duruyordu.
//
// ⚠️ BU BİR YETKİ DUVARI DEĞİLDİR, GÖRÜNÜRLÜK KURALIDIR. Gerçek sed BACKEND'de:
// `requireXEnabled` (module.middleware.ts) + `flagWriteGuard`. Buradaki tablo
// hiçbir isteği reddetmez; yalnız "kimin ekranında ne çizilir" sorusunu
// yanıtlar. Enforcement'ı buradan çıkarsayan kod YAZMA.
//
// ⚠️ EMSAL VE SÖZ DAĞARCIĞI `Teks-Erp/src/constants/screen-catalog.ts`
// (`ScreenEntry.modul`) — orada EKRANLARIN, burada AYAR SATIRLARININ aidiyeti
// beyan edilir. Üç ad uzayı BİREBİR aynı anlamda kullanılır:
//   • `ModuleFlagKey`   → kapatılabilir modül (satılan paket)
//   • `"cekirdek"`      → her kurulumda var; ASLA gizlenmez
//   • `"planlanan:*"`   → tasarımda modül, kodda anahtarı HENÜZ YOK
// `planlanan:*` bir yer tutucu değil BİLGİdir: anahtar doğduğu gün bu tablodaki
// satırlar tek hamlede o anahtara çevrilir. Çekirdeğe yazılsalardı taşınmadan
// unutulurlardı (screen-catalog'un `PlanlananModul` gerekçesinin birebir ikizi).
//
// ⚠️ TAMLIK DERLEMEDE ZORLANIR: `Record<FlagRowKey | SystemSettingKey, …>`.
// Yeni bir skaler `FeatureFlags` alanı eklenince bu dosya DERLENMEZ ve yazan
// kişi "bu bayrak kimin?" sorusunu cevaplamak zorunda kalır. Depoda "unutulmuş
// enum değeri" tekrar eden bir arıza sınıfıdır (2026-08-26/27'de beş vaka).
// =============================================================================

import type { ModuleFlagKey } from "@/lib/module-flags";
import type { FeatureFlags } from "@/services/featureFlagService";
import { SETTING_KEYS } from "@/services/systemSettingService";

/**
 * Ekranda SATIR olabilecek `FeatureFlags` alanları — skaler olan hepsi.
 *
 * ⚠️ NEDEN GENİŞ (yalnız "bugün çizilen satırlar" DEĞİL): kümeyi çizilenlere
 * daraltmanın tek yolu `SETTINGS_CATEGORIES`ten tip türetmekti ve o dizi
 * `as const` değil (olamaz — `icon`/`hint` bileşen taşır). Geniş küme derleme
 * kapısını korur: yeni bir bayrak PANELE eklenmeden ÖNCE de sahibini beyan eder.
 * Küme değerli enum satırı (`display: "checks"`, D4-J2 `shippingReadyNotifyUnits`) adıyla eklenir. Nesne değerli alanlar (`travelerCardConfig`, `documentsConfig`,
 * `companyLetterhead`, `companyLegalIdentity`, `eIrsaliyeConfig`, `loginMethods`) kendi
 * panellerinde yaşar, satır değildir (künye ve e-İrsaliye ayarı `cekirdek`: modül anahtarı yok).
 */
type FlagRowKey = {
  [K in keyof FeatureFlags]: FeatureFlags[K] extends boolean | number | string | null ? K : never;
}[keyof FeatureFlags] | "shippingReadyNotifyUnits";

/** Ham `system_settings` satırları (`SettingFieldDef.key`) — onların da sahibi var. */
type SystemSettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/** Tasarımda modül, kodda anahtarı henüz yok (screen-catalog `PlanlananModul` aynası). */
export type PlanlananModulSahibi = "planlanan:fason" | "planlanan:kartela";

/**
 * Bir ayar satırının sahibi.
 *
 * ⚠️ `ModuleFlagKey`in TAMAMI kullanılmaz — `kumasTeknikEnabled` yer tutucudur
 * (arkasında bugün tek satır yok). Sahibi o anahtar olan bir bayrak doğarsa
 * `SettingsModuleState` genişletilmeden derleme geçmez — istenen budur.
 */
export type HideableModule = Exclude<
  ModuleFlagKey,
  "kumasTeknikEnabled" | "emanetEnabled" | "kaliteGuvenceEnabled" | "maliyetEnabled" | "gelenBelgeEnabled"
>;

export type FlagOwner = HideableModule | "cekirdek" | PlanlananModulSahibi;

/**
 * SATIR → SAHİP.
 *
 * ⚠️ MODÜL ANAHTARLARININ KENDİSİ DAİMA `"cekirdek"`: bir şalter kendi
 * modülüne ait sayılırsa kapatıldığı an kendi satırını gizler ve bir daha
 * AÇILAMAZ ("açtım, kapatamıyorum" çıkmazının tersi). Bekçi bunu ayrıca ölçer.
 * (Zaten satıcı ekranında yaşıyorlar — bu kural onların oraya taşınmasından
 * bağımsız olarak dursun diye yazılı.)
 *
 * ⚠️ AİDİYET, ENFORCEMENT'IN NEREDEN KOŞTUĞUYLA DEĞİL, SATIRIN HANGİ YÜZEYİ
 * YÖNETTİĞİYLE belirlenir. Somut örnek: `kk1DuplicateGuardEnabled` KK1 ham
 * girişini yönetir ve KK1 ekranı `screen-catalog`ta `productionEnabled`e
 * aittir — oysa `/api/rolls` BİLİNÇLİ olarak üretim kapısının arkasında
 * DEĞİLDİR. İkisini karıştırmak tabloyu route mount'larının kopyası yapardı.
 */
export const FLAG_MODULE: Readonly<Record<FlagRowKey | SystemSettingKey, FlagOwner>> = {
  // --- MODÜL ŞALTERLERİ (kendi kendini gizleyemez) ---------------------------
  productionEnabled: "cekirdek",
  financeEnabled: "cekirdek",
  ticaretEnabled: "cekirdek",
  iplikEnabled: "cekirdek",
  depoMultiEnabled: "cekirdek",
  kumasTeknikEnabled: "cekirdek",
  tezgahEnabled: "cekirdek",
  devereEnabled: "cekirdek",
  dokumaEnabled: "cekirdek",
  emanetEnabled: "cekirdek",
  kaliteGuvenceEnabled: "cekirdek",
  maliyetEnabled: "cekirdek",
  gelenBelgeEnabled: "cekirdek",
  // Devere Faz 2 (2026-09-14): lot zorunluluğu devere modülünün davranış bayrağı.
  devereLotRequired: "devereEnabled",
  // Devere Faz 3 (2026-09-15): tezgah bağı defteri ve bağlama zorunluluğu devere modülünün davranış bayrakları.
  devereMountTracking: "devereEnabled",
  devereMountTrackingRequired: "devereEnabled",
  // Devere Faz 4 (2026-09-15): otomatik tüketim devere modülünün davranış bayrağı.
  devereAutoConsume: "devereEnabled",
  // Fason devere D1 (2026-11-17): çözgü hesabının sabit fire metresi devere modülünün sayısal ayarı.
  devereWarpFixedWasteM: "devereEnabled",
  devereDefaultLeadDays: "devereEnabled",
  // Devere-levent S4 (2026-11-22): bekleme yaşı eşikleri devere modülünün sayısal ayarı.
  devereStaleFullBeamDays: "devereEnabled",
  devereStaleOutBodyDays: "devereEnabled",
  // Fason devere D4 (2026-11-17): kapama fire toleransı devere modülünün sayısal ayarı.
  devereFasonWasteTolerancePct: "devereEnabled",
  devereFasonLotPolicy: "devereEnabled",
  // Devere ek B1 (2026-11-20): levent gövdesi envanteri kipi ve gövde–tezgâh uyumu devere modülünün ayarı.
  devereBeamBodyMode: "devereEnabled",
  devereBeamBodyMachineFit: "devereEnabled",
  devereSettleDefault: "devereEnabled",
  devereBeamCardAutoPrint: "devereEnabled",
  // Z1 üretim belge zinciri (2026-09-18): levent→iş bağı devere'nin, koşum→iş ve iş→sipariş bağı dokumanın davranış bayrağı.
  devereBeamWeavingLinkRequired: "devereEnabled",
  // Devere A1 (2026-11-20): yeniden sarımın beklenen ücrete girmesi devere modülünün davranış bayrağı.
  devereReworkBillable: "devereEnabled",
  // Devere ek C1 (2026-11-21): ret fotoğrafı zorunluluğu devere modülünün davranış bayrağı.
  devereRejectPhotoRequired: "devereEnabled",
  // Devere S3 (2026-11-22): gövde no esnek eşleşme + bitişte dara gövdeden — devere modülünün davranış bayrakları.
  devereBodyNoLooseMatch: "devereEnabled",
  devereResidualTareFromBody: "devereEnabled",
  // Devere ek E1 (2026-11-21): irsaliye no tekrarı ve dönüş tartısı devere modülünün davranış ayarları.
  devereDuplicateDeliveryNote: "devereEnabled",
  devereReceiveWeighing: "devereEnabled",
  // K9 (2026-11-25): tarak numarası birimi çözgü kartının (devere modülü) gösterim ayarı.
  devereReedNumberUnit: "devereEnabled",
  // Devere F1 (2026-11-20): denye sapma raporunun öneri eşikleri devere modülünün sayısal ayarları.
  devereDenierSuggestMinBeams: "devereEnabled",
  devereDenierSuggestThresholdPct: "devereEnabled",
  dokumaRunWeavingOrderRequired: "dokumaEnabled",
  dokumaOrderLineLinkRequired: "dokumaEnabled",
  // S1 (2026-10-21): top doğuş yolu dokumanın enum bayrağı (panel satırı S4b).
  dokumaRollBirth: "dokumaEnabled",
  dokumaWeavingWastePct: "dokumaEnabled",
  dokumaDrawingInMaxFrames: "dokumaEnabled",
  dokumaYarnReservationEnabled: "dokumaEnabled",
  // K10 (2026-11-25): mekanizma şalterleri desen kartının (dokuma modülü) seçenek ayarı.
  dokumaMechanismCamEnabled: "dokumaEnabled",
  dokumaMechanismDobbyEnabled: "dokumaEnabled",
  dokumaMechanismJacquardEnabled: "dokumaEnabled",
  // Tezgah Salonu (2026-10-10): iletim payı tezgah izleme modülünün sayısal ayarı.
  tezgahEscalationGraceMinutes: "tezgahEnabled",
  // Dokuma alarmı: alarm motoru ve ayarları tezgah izleme modülünün davranış bayrakları ("Tezgah izleme" kategorisi).
  tezgahAlarmEnabled: "tezgahEnabled",
  tezgahAlarmUnclassifiedTargetMinutes: "tezgahEnabled",
  tezgahAlarmRenotifyMinutes: "tezgahEnabled",
  tezgahAlarmEscalateWhenAcked: "tezgahEnabled",
  tezgahAlarmUnclassifiedEnabled: "tezgahEnabled",
  tezgahAlarmNoShiftMode: "tezgahEnabled",
  // Makine kartı watchdog'u (D4): tezgah izleme modülünün sayısal ayarları.
  tezgahCollectorSilenceMinutes: "tezgahEnabled",
  tezgahMaxOpenStopHours: "tezgahEnabled",

  // --- ÜRETİM (`operations/work-orders` · KK1 · Tambur · Kurşun · Parti) -----
  targetQuantityEnabled: "productionEnabled",
  targetWidthEnabled: "productionEnabled",
  workOrderChainEnabled: "productionEnabled",
  workOrderChainAutoBatchEnabled: "productionEnabled",
  partyCodeAuto: "productionEnabled",
  batchShortNumberEnabled: "productionEnabled",
  batchLastNumberHintEnabled: "productionEnabled",
  batchAutoCreateEnabled: "productionEnabled",
  workOrderQuickOwnOnlyEnabled: "productionEnabled",
  rawWidthEnabled: "productionEnabled",
  kk1WeightEntryEnabled: "productionEnabled",
  kk1DuplicateGuardEnabled: "productionEnabled",
  kk1OnlineOnlyEnabled: "productionEnabled",
  kk1LabelScanVerifyEnabled: "productionEnabled",
  kk1HistoryAllEntriesEnabled: "productionEnabled",
  qualityGradeRequiredEnabled: "productionEnabled",
  kursunBypassEnabled: "productionEnabled",
  kursunMeterCapture: "productionEnabled",
  kursunSimulatedMeterEnabled: "productionEnabled",
  kursunMeterVarianceThresholdM: "productionEnabled",
  kursunMeterVarianceThresholdPct: "productionEnabled",
  kursunMeterVarianceBasis: "productionEnabled",
  kursunMeterVarianceApproval: "productionEnabled",
  kursunMeterStockMode: "productionEnabled",
  kursunMachineAssignMode: "productionEnabled",
  productionRouteMode: "productionEnabled",
  productionScanRouteStations: "productionEnabled",
  scanCustomerCodeLookupEnabled: "cekirdek",
  tamburOverQuantityEnabled: "productionEnabled",
  tamburUndoFullSameDayOnly: "productionEnabled",
  tamburSimulatedMeterEnabled: "productionEnabled",
  tamburMeasureSourceRequired: "productionEnabled",
  tamburCalibrationCheck: "productionEnabled",
  tamburShortCutA1Enabled: "productionEnabled",
  tamburShortCutA1ThresholdM: "productionEnabled",
  tamburPlanGateWidthToleranceCm: "productionEnabled",
  tamburPlanGateWidthCheck: "productionEnabled",
  tamburChildWidthSource: "productionEnabled",
  tamburLabelPrintTiming: "productionEnabled",
  labelCustomerCodeAt: "productionEnabled",
  tamburListByStationEnabled: "productionEnabled",
  machineStopTrackingEnabled: "productionEnabled",
  machineStopOpenWarningEnabled: "productionEnabled",
  [SETTING_KEYS.WORKORDER_DEFAULT_PLAN_DURATION_DAYS]: "productionEnabled",

  // --- ÖN MUHASEBE (cari · fatura · kasa · çek) ------------------------------
  financeDefaultVatRate: "financeEnabled",
  financeWithholdingEnabled: "financeEnabled",
  financeWithholdingNumerator: "financeEnabled",
  financeWithholdingDenominator: "financeEnabled",
  financePurchaseWithholdingEnabled: "financeEnabled",
  financePurchaseWithholdingNumerator: "financeEnabled",
  financePurchaseWithholdingDenominator: "financeEnabled",
  // n irsaliye → 1 fatura (2026-09-18): fatura onayı tolerans kontrolü muhasebe modülünün davranış bayrağı + iki eşik.
  financeInvoiceMatchTolerance: "financeEnabled",
  financeInvoiceQtyTolerancePct: "financeEnabled",
  financeInvoicePriceTolerancePct: "financeEnabled",
  financeChequeNoteMovementEnabled: "financeEnabled",
  financeBlockNegativeCashEnabled: "financeEnabled",
  financeRiskLimitBlockEnabled: "financeEnabled",
  financeRiskLimitBlockIntake: "financeEnabled",
  financeRiskLimitBlockShipment: "financeEnabled",
  financeAllowZeroPriceLineEnabled: "financeEnabled",
  financeFutureDatedDocumentBlockEnabled: "financeEnabled",
  financeAutoDraftFromShipmentEnabled: "financeEnabled",
  financeServiceBillingEnabled: "financeEnabled",
  financeServiceBillingMeterBasis: "financeEnabled",
  financeServiceBillingMissingMeter: "financeEnabled",
  financeServiceBillingBrodeUnit: "financeEnabled",
  financeServiceBillingStepWorks: "financeEnabled",
  financeServiceBillingWeavingWorks: "financeEnabled",
  financeServiceBillingTrigger: "financeEnabled",
  financeServiceBillingPriceDate: "financeEnabled",
  financeKursunGramPriceBasis: "financeEnabled",
  financeExpenseCategorySuggestions: "financeEnabled",
  financeExpenseAllocationField: "financeEnabled",
  financeExpenseAllocationClosedWorkOrder: "financeEnabled",
  financeCariHoldDefaultScope: "financeEnabled",
  financeCariHoldReleaseBySamePerson: "financeEnabled",
  financeCariHoldEmanetShipment: "financeEnabled",
  costPresentationCurrency: "cekirdek", // SY-J1: `maliyetEnabled` gizlenebilir modül değil (HideableModule dışı)
  costFinishingKgBasis: "cekirdek", // SY-E1: aynı gerekçe (maliyet gizlenebilir modül değil)
  financeRiskLimitCurrencyMode: "financeEnabled",
  // D4-G2a: kârlılık geliri faturadan okunur (maliyet ∧ finans); maliyet gizlenebilir modül değil → sahibi finans.
  costProfitSubcontractSource: "financeEnabled",
  costProfitConsumablePriceSource: "financeEnabled",
  // SY-D2: yalnız dokuma kumaşının standart maliyetini etkiler → dokuma kapalıysa satır gizli.
  costWeavingStandardMethod: "dokumaEnabled",
  // SY-C2: her standart maliyetin fire hesabı (maliyet gizlenebilir modül değil) → çekirdek.
  costWasteMethod: "cekirdek",
  // SY-M1: iş emri kısmı üretim modülüyle de çalışır (dokuma kapalıysa yalnız iş emri) → sahibi üretim.
  orderProductionProposal: "productionEnabled",
  orderDeliveryTolerancePct: "cekirdek",
  costProfitMachineTime: "financeEnabled",
  costProfitOverheadKey: "financeEnabled",
  // K1 dilim 2: "kumaş" kapsamı yalnız dokuma açıkken anlamlı → satır dokuma kapalı kurulumda gizlenir.
  costProfitDefaultScope: "dokumaEnabled",
  financeAutoAllocateOnPaymentEnabled: "financeEnabled",
  // ⚠️ İPLİK bayrağı DEĞİL: kural FATURA ONAYINDA koşar (`finance/invoices`),
  // iplik defteri yalnız etkilenen taraftır. İplik modülü kapalı bir kurulumda
  // fatura ekranı hâlâ var; satırı iplikle gizlemek onu ulaşılamaz yapardı.
  financeYarnOutOnInvoiceEnabled: "financeEnabled",

  // --- TİCARET (alış siparişi · mal kabul · fiyat listesi · sayım) -----------
  purchaseBlockOverReceiptEnabled: "ticaretEnabled",
  goodsReceiptRequirePriceEnabled: "ticaretEnabled",
  consumableStockEnabled: "ticaretEnabled",

  // --- İPLİK (kg defteri) ---------------------------------------------------
  yarnBlockNegativeBalanceEnabled: "iplikEnabled",
  // İplik lotu kalite bekletme (2026-09-18): etkin değer sunucuda ticaret ∧ iplik — panelde iplik ETKİN değerdir, kilit bandı aynı kapıyı gösterir.
  goodsReceiptYarnQualityHoldEnabled: "iplikEnabled",
  // İptalde sebep zorunlu (2026-09-18): top iptali üretim modülünün davranış bayrağı.
  productionCancelReasonRequired: "productionEnabled",

  // --- FASON / KARTELA — anahtarları HENÜZ YOK ------------------------------
  // Üretime asmak YANLIŞ modülü kapatırdı: fason tasarımda ayrı bir modüldür
  // (`module.middleware.ts` başlığı ve `screen-catalog` aynı kararı taşır).
  // Anahtar doğana kadar bu satırlar HER kurulumda görünür.
  fasonShrinkWarnEnabled: "planlanan:fason",
  fasonReceiptApplyTargetVariant: "planlanan:fason",
  fasonShrinkTolerancePct: "planlanan:fason",
  fasonExpectedReturnDays: "planlanan:fason",
  fasonNoteMobileEntry: "planlanan:fason",
  kartelaMeasurementEnabled: "planlanan:kartela",

  // --- ÇEKİRDEK: sipariş & müşteri ------------------------------------------
  // ⚠️ `pricingEnabled` ön muhasebeye AİT DEĞİL: operasyon ekranlarındaki fiyat
  // alanlarını açar ve `financeEnabled`ten BAĞIMSIZ olduğu alan yorumunda
  // yazılı. Muhasebeye asmak, muhasebesiz kurulumda sipariş fiyatını
  // ulaşılamaz yapardı.
  pricingEnabled: "cekirdek",
  customerBranchesEnabled: "cekirdek",
  duplicatesFuzzyEnabled: "cekirdek",
  duplicatesFuzzyThresholdPct: "cekirdek",
  [SETTING_KEYS.ORDER_DEFAULT_DEADLINE_DAYS]: "cekirdek",

  // --- ÇEKİRDEK: sevkiyat & depo --------------------------------------------
  shipmentConfirmationEnabled: "cekirdek",
  shipmentManualSackCountEnabled: "cekirdek",
  shipmentLooseLoadEnabled: "cekirdek",
  shipmentHandheldCreateEnabled: "cekirdek",
  shipmentUndoSameDayOnly: "cekirdek",
  shippingOrderRequirement: "cekirdek",
  shippingShadeMixPolicy: "cekirdek",
  itemPhaseOutNewOrder: "cekirdek",
  itemPhaseOutLineQty: "cekirdek",
  itemPhaseOutNewPlan: "cekirdek",
  shippingWeighRequiredEnabled: "cekirdek",
  shippingManualWeightRestrictedEnabled: "cekirdek",
  shippingInvoiceMode: "cekirdek",
  shippingDocItemNameMode: "cekirdek",
  shippingDocCekiNameMode: "cekirdek",
  shippingOrderCoverage: "cekirdek",
  shippingDocProductColorSplit: "cekirdek",
  packingGroupsEnabled: "cekirdek",
  packingGroupNumbering: "cekirdek",
  packingGroupMode: "cekirdek",
  packageNoStartsAtZero: "cekirdek",
  packageNoMode: "cekirdek",
  packageNumbering: "cekirdek",
  packingLotRequired: "cekirdek",
  packingLotPartialDispatch: "cekirdek",
  shippingDocPackingLot: "cekirdek",
  shippingSackSeqOnDoc: "cekirdek",
  shippingSackSeqPrefix: "cekirdek",
  shippingSackSeqPrefixLive: "cekirdek",
  shippingReturnFootnote: "cekirdek",
  shippingSackSeqStart: "cekirdek",
  shippingSackSeqShowTotal: "cekirdek",
  packingPoolPackageNo: "cekirdek",
  sackDumpNameMode: "cekirdek",
  shippingAllocWidthToleranceEnabled: "cekirdek",
  shippingAllocWidthToleranceCm: "cekirdek",
  shippingAllowOverAllocation: "cekirdek",
  shippingReadyRule: "cekirdek",
  shippingReadyTolerancePct: "cekirdek",
  shippingReadyScanMinutes: "cekirdek",
  shippingReadyNotifyUnits: "cekirdek",
  shippingSimulatedWeightEnabled: "cekirdek",
  returnGradingEnabled: "cekirdek",
  [SETTING_KEYS.SHIPPING_TOLERANCE_METERS]: "cekirdek",

  // --- ÇEKİRDEK: kimlik · oturum · cihaz · baskı · sistem --------------------
  companyName: "cekirdek",
  demoModeEnabled: "cekirdek",
  patronBulutOlayGudumluEnabled: "cekirdek",
  devicePairingRequired: "cekirdek",
  deviceProofRequired: "cekirdek",
  shortCredentialApprovedDeviceOnly: "cekirdek",
  deviceUnpairedPasswordLogin: "cekirdek",
  deviceAutoReattach: "cekirdek",
  shortCredentialTotpRequired: "cekirdek",
  webTotpPolicy: "cekirdek",
  trustedDeviceDays: "cekirdek",
  sessionDurationMinutes: "cekirdek",
  sessionDurationHours: "cekirdek",
  idleTimeoutMinutes: "cekirdek",
  workSessionIdleTimeoutMinutes: "cekirdek",
  autoLogoutOnExpiry: "cekirdek",
  mobileIdleLockEnabled: "cekirdek",
  mobileIdleLockMinutes: "cekirdek",
  mobileLockOnBackground: "cekirdek",
  mobileOfflineLockDefer: "cekirdek",
  rememberLastUser: "cekirdek",
  absoluteSessionCapDays: "cekirdek",
  pinLockoutEnabled: "cekirdek",
  pinLockoutAttempts: "cekirdek",
  pinLockoutPenaltySec: "cekirdek",
  pinLockoutEscalateAfter: "cekirdek",
  pinLockoutLongPenaltyMin: "cekirdek",
  sameTypeSessionPolicy: "cekirdek",
  labelCopies: "cekirdek",
  labelCopiesSource: "cekirdek",
  labelCustomerCodeMissing: "cekirdek",
  nativeSendEnabled: "cekirdek",
  mobileRasterEnabled: "cekirdek",
  scrapGradeLabelEnabled: "cekirdek",
  backupHour: "cekirdek",
  // bildirim: gelen kutusu davranış bayrağı (modül anahtarı değil — plan Karar Y1).
  bildirimGelenKutusuEnabled: "cekirdek",
  bildirimPatronPushEnabled: "cekirdek",
  notificationStockAgingSource: "cekirdek",
  notificationStockAgingScope: "cekirdek",
  notificationDailySummaryTime: "cekirdek",
  documentDesignerEnabled: "cekirdek",
  documentPublishSodEnabled: "cekirdek",
};

/**
 * Bu satırın GİZLENEBİLİR sahibi (yoksa `null` = çekirdek/planlanan → hep görünür).
 *
 * ⚠️ TANINMAYAN ANAHTARDA FAIL-OPEN. Tablo derleme zamanında tamdır; buraya
 * bilinmeyen bir anahtar ancak elle kurulmuş bir string ile gelir. O durumda
 * satırı GİZLEMEK, çalışan bir davranışın ayarını hiçbir ekranda bırakmamak
 * demektir ("açtım, kapatamıyorum" çıkmazı) — göstermek en kötü ihtimalle
 * fazladan bir satırdır. Yön bilinçli.
 */
export function flagOwnerModule(rowKey: string): HideableModule | null {
  const owner = (FLAG_MODULE as Record<string, FlagOwner | undefined>)[rowKey];
  // ⚠️ TEK TEK KARŞILAŞTIRMA (`startsWith("planlanan:")` DEĞİL): ön ek testi
  // birliği DARALTMAZ, dönüş tipi `HideableModule`e inmez ve derleyici bu
  // fonksiyonu bir daha denetleyemez. Yeni bir `planlanan:*` değeri eklenirse
  // buradaki satır da eklenmek zorunda — istenen budur.
  if (!owner) return null;
  if (owner === "cekirdek" || owner === "planlanan:fason" || owner === "planlanan:kartela") {
    return null;
  }
  return owner;
}
