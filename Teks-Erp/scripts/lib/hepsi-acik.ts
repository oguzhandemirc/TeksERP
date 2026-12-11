// =============================================================================
// HEPSİ-AÇIK TABLOSU — `acik` test profilinin TEK kaynağı (TEK-ORTAK-PAKET §6.2)
// =============================================================================
// Her ayar anahtarı (`PATCH /api/feature-flags` şemasının alanı) burada ya bir AÇIK
// değer taşır ya da gerekçeli "varsayılanda kalır" der. Tabloda karşılığı olmayan
// anahtar `test_profil_tamligi`de KIRMIZIDIR: yeni bayrak reçetesi bu satırı ister.
//
// Seçim kuralı: boolean → true; enum → bayrağı en çok işleten değer, ama BİRBİRİNİ
// dışlayan çift varsa (`shippingOrderRequirement=block` ↔ `itemPhaseOutNewOrder=KAPALI`)
// çapraz kapıdan geçen değer; sayı → kuralı DEVREYE sokan, makul bir değer.
// Oturum süresi / kilit cezası gibi güvenlik-ayar sayıları "açılacak" bir şey değildir:
// varsayılanda kalır, böylece matrisin kendi oturumu bayrak yüzünden düşmez.
// =============================================================================

export type AyarDegeri = boolean | number | string | null;

export type AcikGirdisi = { acik: AyarDegeri } | { varsayilan: string };

/** Profil dosyasının taşıyamayacağı alanlar: nesne değerliler, kimlik, belge tasarımı. */
export const PROFIL_DISI_ANAHTARLAR: Readonly<Record<string, string>> = {
  companyName: "firma adı lisanstan gelir (K2), profil kimliği değil",
  loginMethods: "nesne değerli; giriş yöntemi seçimi test akışını değiştirir",
  defaultLabelMedia: "nesne değerli; baskı donanımına bağlı",
  travelerCardConfig: "nesne değerli; belge tasarımı (belge-etiket.md)",
  companyLetterhead: "nesne değerli; belge tasarımı (belge-etiket.md)",
  documentsConfig: "nesne değerli; belge tasarımı (belge-etiket.md)",
  companyLegalIdentity: "nesne değerli; firma KİMLİĞİ (VKN/unvan), profil kimliği değil (E-IRS P1)",
  eIrsaliyeConfig: "nesne değerli; yapılandırma kapısı VERİDİR, bayrak değil (E-IRS P1/K-C) — açmak künye + seri ister",
  reportsClosedKeys: "liste değerli; ticari kapsam kararı, O13b'de ayrıca ele alınır",
  shippingReadyNotifyUnits: "liste değerli; sevke hazır bildirim birimleri (D4-J2 KOSUL'u okur), boş = kapalı",
};

const V = (neden: string): AcikGirdisi => ({ varsayilan: neden });
const A = (acik: AyarDegeri): AcikGirdisi => ({ acik });

export const HEPSI_ACIK: Readonly<Record<string, AcikGirdisi>> = {
  // ── modül şalterleri ───────────────────────────────────────────────────────
  productionEnabled: A(true),
  financeEnabled: A(true),
  ticaretEnabled: A(true),
  iplikEnabled: A(true),
  depoMultiEnabled: A(true),
  kumasTeknikEnabled: A(true),
  tezgahEnabled: A(true),
  devereEnabled: A(true),
  dokumaEnabled: A(true),
  emanetEnabled: A(true),
  kaliteGuvenceEnabled: A(true),
  maliyetEnabled: A(true),
  gelenBelgeEnabled: A(true),
  // ── ön muhasebe / ticaret ──────────────────────────────────────────────────
  pricingEnabled: A(true),
  financeBlockNegativeCashEnabled: A(true),
  financeDefaultVatRate: V("KDV ön-dolum oranı; açılacak bir şey değil"),
  // D4-V1k: açık profilde genel tevkifat 5/10 (kural devrede); açıkken oran zorunlu olduğundan üçü birlikte.
  financeWithholdingEnabled: A(true),
  financeWithholdingNumerator: A(5),
  financeWithholdingDenominator: A(10),
  // F7: fason alış tevkifatı açık profilde 7/10 (kural devrede); açıkken oran zorunlu → üçü birlikte.
  financePurchaseWithholdingEnabled: A(true),
  financePurchaseWithholdingNumerator: A(7),
  financePurchaseWithholdingDenominator: A(10),
  financeInvoiceMatchTolerance: A(true),
  financeInvoiceQtyTolerancePct: A(5),
  financeInvoicePriceTolerancePct: A(5),
  financeChequeNoteMovementEnabled: A(true),
  financeRiskLimitBlockEnabled: A(true),
  financeRiskLimitBlockIntake: A(true),
  financeRiskLimitBlockShipment: A(true),
  financeRiskLimitCurrencyMode: V("risk karşılaştırma kipi; TRY_CONVERTED dövizli bakiyede kur ister (yoksa 409 FX_MISSING), varsayılan her para birimini ayrı ölçer"),
  financeAutoDraftFromShipmentEnabled: A(true),
  financeServiceBillingEnabled: A(true),
  financeServiceBillingStepWorks: A(true),
  financeServiceBillingWeavingWorks: A(true),
  financeServiceBillingMeterBasis: V("metre tabanı; dört değer de geçerli, varsayılan OUT okuma yolunu işletir"),
  financeServiceBillingBrodeUnit: V("brode fiyat birimi; METER bugünkü yol, ADET/VURUŞ adet girişi ister (bekçi test_brode_fiyat_birimi ölçer)"),
  financeServiceBillingMissingMeter: V("eksik ölçüm davranışı; varsayılan satırı uyarıyla yazar (yolu işletir)"),
  financeServiceBillingTrigger: V("tetik; PER_SHIPMENT sevk taslağı yolunu işletir, PERIOD_END dönem sonu ucunu bekletir (iki yol da geçerli)"),
  financeExpenseCategorySuggestions: A("ON"), // öneri ucu sorgu yolunu işletir
  financeExpenseAllocationField: A("OPTIONAL"), // formda Bağla yolunu işletir (REQUIRED seçilemez)
  financeExpenseAllocationClosedWorkOrder: A("DENY"), // kapanmış iş emri kapısının dalını işletir
  costProfitSubcontractSource: V("yalnız kârlılık okumasının kaynağı; hiçbir kapıyı açıp kapamaz"),
  costProfitConsumablePriceSource: V("yalnız kârlılık okumasının kaynağı; hiçbir kapıyı açıp kapamaz"),
  costWeavingStandardMethod: V("yalnız standart maliyetin dokuma satır yöntemi; hiçbir kapıyı açıp kapamaz"),
  costWasteMethod: V("yalnız maliyette firenin bölme/çarpma uygulanışı; hiçbir kapıyı açıp kapamaz"),
  orderDeliveryTolerancePct: A(3), // planlanan pay durumunda ±%3 bandı devreye sokar (yalnız görünüm)
  orderProductionProposal: A("ONIZLEME"), // önizleme + uygula uçlarını açar; ONAYDA_TASLAK yalnız panelde kendiliğinden açar
  costProfitMachineTime: V("yalnız kârlılık okumasının kaynağı; hiçbir kapıyı açıp kapamaz"),
  costProfitOverheadKey: V("yalnız kârlılık okumasının dağıtım anahtarı; hiçbir kapıyı açıp kapamaz"),
  costProfitDefaultScope: V("yalnız Kârlılık ekranının açılış kapsamı; hiçbir kapıyı açıp kapamaz"),
  costProfitCategoryClasses: V("yalnız kârlılık okumasının masraf sınıfları; hiçbir kapıyı açıp kapamaz"),
  financeCariHoldDefaultScope: V("yalnız form ön seçimi; kapsamı kilit koyan seçer, hiçbir kapıyı açıp kapamaz"),
  financeCariHoldReleaseBySamePerson: A("DENY"), // açma ucunun "koyan kişi" dalını işletir
  financeCariHoldEmanetShipment: A("PROCESSED_HELD"), // "işlenmiş" yüklemini işletir; işlenmemiş emanet yine geçer
  costPresentationCurrency: A("USD"), // sunum alanlarını (kur + döviz tutarı) yanıta yazdırır
  costFinishingKgBasis: V("yalnız KG tabanlı terbiye tarifesinin kg kaynağı; hiçbir kapıyı açıp kapamaz"),
  financeServiceBillingPriceDate: V("fiyat tarihi; iki değer de geçerli, varsayılan hizmet anı"),
  financeKursunGramPriceBasis: V("gram fiyatı anı; iki değer de geçerli, varsayılan iş anı (K14 kullanıcı kararı)"),
  financeAutoAllocateOnPaymentEnabled: A(true),
  financeAllowZeroPriceLineEnabled: A(true),
  financeFutureDatedDocumentBlockEnabled: A(true),
  financeYarnOutOnInvoiceEnabled: A(true),
  yarnBlockNegativeBalanceEnabled: A(true),
  purchaseBlockOverReceiptEnabled: A(true),
  goodsReceiptRequirePriceEnabled: A(true),
  consumableStockEnabled: A(true),
  goodsReceiptYarnQualityHoldEnabled: A(true),
  // ── üretim ─────────────────────────────────────────────────────────────────
  productionCancelReasonRequired: A(true),
  targetQuantityEnabled: A(true),
  targetWidthEnabled: A(true),
  workOrderChainEnabled: A(true), // çok aşamalı ana iş emri ucunu açar
  workOrderChainAutoBatchEnabled: A(true), // dokumadan doğan topu bağlı terbiye iş emrine ekler
  rawWidthEnabled: A(true),
  kursunBypassEnabled: A(true),
  kursunMeterCapture: A("IN_OUT"), // giriş + çıkış: iki okuma yolunu da işletir
  kursunSimulatedMeterEnabled: A(true),
  kursunMeterVarianceThresholdM: A(2), // sapma yolunu işletir (eşik 2 m)
  kursunMeterVarianceThresholdPct: A(1),
  kursunMeterVarianceBasis: V("taban seçimi; ikisi de geçerli, sapma hesabı her ikisinde koşar"),
  scanCustomerCodeLookupEnabled: A(true), // müşteri kodu yolunu işletir; iç barkod yine önce
  kursunMeterStockMode: V("stok kipi; APPLY topun metrajını okumayla değiştirir — RECORD ile APPLY ikisi de geçerli iş kuralı, ayrı bekçi (test_kursun_metre_stok) işletir"),
  kursunMachineAssignMode: V("atanan makine kipi; ASSIGNED_ONLY_WARN yalnız oturum makinesi farklı planlı işte süzer/uyarır — iki değer de geçerli iş kuralı, ayrı bekçi (test_kursun_machine_assign) işletir"),
  productionRouteMode: V("rota uygulaması; SCAN yalnız okutmayla rota bekçisinin (test_okutmayla_rota) kurduğu senaryoda anlamlı — SEQUENTIAL bugünkü sözleşmedir, iki değer de ayrı bekçide işler"),
  productionScanRouteStations: V("okutmayla rota kapsamı; yalnız productionRouteMode=SCAN iken okunur — test_okutmayla_rota iki değeri de işletir"),
  kursunMeterVarianceApproval: V("onay kipi; OFFICE panel ekranı (H4) gelene dek seçilemez, NONE işareti üretir"),
  tamburOverQuantityEnabled: A(true),
  tamburUndoFullSameDayOnly: A(true),
  tamburSimulatedMeterEnabled: A(true),
  tamburCalibrationCheck: A("UYAR"), // süresi geçmiş sayaç uyarı yolunu işletir (ölçüm engellenmez)
  tamburMeasureSourceRequired: V("çıkışsız kapı: measure göndermeyen istemci 400 alır; kural test_tambur_olcum_kaynagi'nde sınanır"),
  tamburShortCutA1Enabled: A(true),
  tamburShortCutA1ThresholdM: A(5),
  tamburPlanGateWidthToleranceCm: A(5),
  tamburPlanGateWidthCheck: A("ENFORCE"),
  tamburChildWidthSource: A("MEASURED_FIRST"),
  tamburLabelPrintTiming: A("END"),
  labelCustomerCodeAt: A("TAMBUR_OUTPUT"), // seriden doğum yolunu işletir; serisiz müşteride etkisiz
  tamburListByStationEnabled: A(true),
  machineStopTrackingEnabled: A(true),
  machineStopOpenWarningEnabled: A(true),
  qualityGradeRequiredEnabled: A(true),
  batchShortNumberEnabled: A(true),
  batchLastNumberHintEnabled: A(true),
  batchAutoCreateEnabled: A(true),
  partyCodeAuto: A(true),
  returnGradingEnabled: A(true),
  kartelaMeasurementEnabled: A(true),
  fasonNoteMobileEntry: A(true),
  fasonShrinkWarnEnabled: A(true),
  fasonReceiptApplyTargetVariant: A(true),
  fasonShrinkTolerancePct: V("eşik yüzdesi; uyarı bayrağı açıkken varsayılan eşik geçerli"),
  fasonExpectedReturnDays: A(5),
  // ── devere / dokuma ────────────────────────────────────────────────────────
  devereLotRequired: A(true),
  devereMountTracking: A(true),
  devereMountTrackingRequired: A(true),
  devereAutoConsume: A(true),
  devereWarpFixedWasteM: A(20), // sabit fireyi devreye sokan değer: çözgü hesabının fireli önerisi büyür
  devereDefaultLeadDays: A(7), // geçmişsiz kartta "devereye ver" günü hesabını devreye sokan değer
  devereStaleFullBeamDays: V("bilgi eşiği (özet şeridi + hücre rengi); her değer aynı yolu işletir, bekçi sayıyı fikstürle sabitler"),
  devereStaleOutBodyDays: V("bilgi eşiği (özet şeridi + hücre rengi); her değer aynı yolu işletir, bekçi sayıyı fikstürle sabitler"),
  devereBeamBodyMode: A("OPTIONAL"), // gövde yüzeyini açar; REQUIRED gövdesiz eski kabul fikstürlerini düşürür
  devereBeamBodyMachineFit: A("WARN"), // takmayı engellemeden uyumsuzluğu görünür kılar (varsayılan)
  devereFasonLotPolicy: A("WARN"), // üç kip de iş görür; WARN sevki engellemeden karışımı görünür kılar (varsayılan)
  devereSettleDefault: A("WASTE_UP_TO_PLAN"), // varsayılan = bugünkü A1-a; diğer kipler yalnız gövdesiz kapanış önerisini değiştirir
  devereBeamCardAutoPrint: A("ASK"), // panel kabulünden sonra kart önerisini açar; ALWAYS baskı penceresini zorla açardı
  devereReworkBillable: A(true), // yeniden sarımı beklenen ücrete katan değer (varsayılan)
  devereRejectPhotoRequired: A(true), // fotoğraf kapısını devreye sokan değer: fotoğrafsız ret 400 (C1)
  devereBodyNoLooseMatch: A(true), // birebir yoksa normalize eşleşme devreye girer (S3)
  devereResidualTareFromBody: A(true), // darasız tartılı bitişte gövde darası kullanılır (S3)
  devereDuplicateDeliveryNote: A("WARN"), // tekrarı görünür kılar, eski fikstürlerin aynı irsaliyesini engellemez (varsayılan)
  devereReceiveWeighing: A("OPTIONAL"), // REQUIRED tartısız eski kabul fikstürlerini düşürür; varsayılan = bugün
  devereDenierSuggestMinBeams: A(3), // yalnız rapor önerisi; varsayılan (kullanıcı kararı)
  devereDenierSuggestThresholdPct: A(2), // yalnız rapor önerisi; varsayılan (kullanıcı kararı)
  devereFasonWasteTolerancePct: A(3), // tolerans denetimini devreye sokan değer: kapamada %3 üstü fire uyarır (D5)
  devereBeamWeavingLinkRequired: A(true),
  dokumaRunWeavingOrderRequired: A(true),
  dokumaOrderLineLinkRequired: A(true),
  dokumaYarnReservationEnabled: A(true),
  dokumaMechanismCamEnabled: A(true), // K10: üç mekanizma da açık = her desen kartı seçeneği (varsayılan)
  dokumaMechanismDobbyEnabled: A(true),
  dokumaMechanismJacquardEnabled: A(true),
  devereReedNumberUnit: A("DENTS_PER_CM"), // K9: çeviri yolunu devreye sokan değer (gösterim ÷10); saklama değişmez
  dokumaDrawingInMaxFrames: A(16), // T1: en geniş tahar planı (DB CHECK tavanı) — kapı en az daraltır
  dokumaWeavingWastePct: A(5), // fireyi devreye sokan değer: öneri/iplik ihtiyacı ham metresi büyür
  dokumaRollBirth: A("KK1_LABEL_OR_ORDER"), // KK1_LABEL_ONLY A yolunu kapatır; en çok işleten değer iki yolu da açar
  tezgahEscalationGraceMinutes: A(5),
  tezgahAlarmEnabled: A(true),
  tezgahAlarmUnclassifiedTargetMinutes: A(15),
  tezgahAlarmRenotifyMinutes: A(10),
  tezgahMaxOpenStopHours: A(12),
  tezgahCollectorSilenceMinutes: A(10),
  tezgahAlarmUnclassifiedEnabled: A(true),
  tezgahAlarmEscalateWhenAcked: A(true),
  tezgahAlarmNoShiftMode: A("ALWAYS"), // REQUIRE_SHIFT vardiyasız matris DB'sinde alarmı açtırmaz
  // ── KK1 ────────────────────────────────────────────────────────────────────
  kk1WeightEntryEnabled: A(true),
  kk1DuplicateGuardEnabled: A(true),
  workOrderQuickOwnOnlyEnabled: A(true),
  patronBulutOlayGudumluEnabled: A(true),
  kk1OnlineOnlyEnabled: A(true),
  kk1LabelScanVerifyEnabled: A(true),
  kk1HistoryAllEntriesEnabled: A(true),
  // ── sevkiyat ───────────────────────────────────────────────────────────────
  shippingSimulatedWeightEnabled: A(true),
  shipmentConfirmationEnabled: A(true),
  shipmentManualSackCountEnabled: A(true),
  shipmentLooseLoadEnabled: A(true),
  shipmentHandheldCreateEnabled: A(true),
  shipmentUndoSameDayOnly: A(true),
  shippingOrderRequirement: A("block"),
  shippingShadeMixPolicy: A("block"), // tonsuz top engellemez; yalnız ≥2 farklı harf 409
  shippingOrderCoverage: A("block"),
  itemPhaseOutNewOrder: A("OKUTULAN_TOPLAR"), // KAPALI ↔ block çapraz kapıdan geçmez
  itemPhaseOutLineQty: A("KILITLI"),
  itemPhaseOutNewPlan: A(true),
  shippingWeighRequiredEnabled: A(true),
  shippingManualWeightRestrictedEnabled: A(true),
  shippingInvoiceMode: A("ikisi"),
  shippingDocItemNameMode: A("ikisi"),
  shippingDocCekiNameMode: A("ikisi"),
  shippingDocProductColorSplit: A(true),
  shippingDocPackingLot: A(true),
  shippingSackSeqOnDoc: A(true),
  shippingSackSeqPrefix: A("SQ"),
  shippingReturnFootnote: A("İade, sevk irsaliyesini iptal etmez."),
  shippingSackSeqPrefixLive: A(true),
  shippingSackSeqStart: A(1),
  shippingSackSeqShowTotal: A(true),
  shippingAllocWidthToleranceEnabled: A(true),
  shippingAllocWidthToleranceCm: A(2),
  shippingReadyRule: A("METER_THRESHOLD"),
  shippingReadyTolerancePct: A(2),
  shippingReadyScanMinutes: A(5),
  shippingAllowOverAllocation: A(true),
  customerBranchesEnabled: A(true),
  packingGroupsEnabled: A(true),
  packingGroupNumbering: A("bosluk-doldur"),
  packingGroupMode: A("sevk-partisi"),
  packageNoStartsAtZero: A(true),
  packageNoMode: A("otomatik-ezilebilir"), // "elle" matrisin üretim akışını numara girişine bağlar
  packageNumbering: A("bosluk-doldur"),
  packingLotRequired: A(true),
  packingLotPartialDispatch: A(true),
  packingPoolPackageNo: A("acilista"),
  sackDumpNameMode: A("ikisi"),
  // ── mükerrer / demo ────────────────────────────────────────────────────────
  duplicatesFuzzyEnabled: A(true),
  duplicatesFuzzyThresholdPct: V("eşik yüzdesi; bayrak açıkken varsayılan eşik geçerli"),
  demoModeEnabled: V("demo kipi simüle veri üretir; 'hepsi açık' bir gerçek-fabrika düzenidir, demo değil"),
  // ── oturum / kilit / cihaz ─────────────────────────────────────────────────
  sessionDurationMinutes: V("güvenlik süresi; matrisin kendi oturumunu etkiler"),
  sessionDurationHours: V("güvenlik süresi; dakika alanı öncelikli"),
  idleTimeoutMinutes: V("güvenlik süresi"),
  workSessionIdleTimeoutMinutes: V("güvenlik süresi"),
  sameTypeSessionPolicy: A("notify"), // "kick" matrisin ikinci girişini düşürür
  autoLogoutOnExpiry: A(true),
  mobileIdleLockEnabled: A(true),
  mobileIdleLockMinutes: V("güvenlik süresi"),
  mobileLockOnBackground: A(true),
  mobileOfflineLockDefer: A(true),
  rememberLastUser: A(true),
  absoluteSessionCapDays: V("güvenlik süresi"),
  pinLockoutEnabled: A(true),
  pinLockoutAttempts: V("güvenlik sayısı"),
  pinLockoutPenaltySec: V("güvenlik sayısı"),
  pinLockoutEscalateAfter: V("güvenlik sayısı"),
  pinLockoutLongPenaltyMin: V("güvenlik sayısı"),
  devicePairingRequired: A(true),
  deviceProofRequired: A(true),
  deviceAutoReattach: A(true),
  deviceUnpairedPasswordLogin: V("adı sır desenine (password) düşer, profil doğrulayıcısı reddeder; davranışı test_onaysiz_parola_girisi ölçer"),
  shortCredentialApprovedDeviceOnly: A(true),
  shortCredentialTotpRequired: V("adı sır desenine (totp) düşer, profil doğrulayıcısı reddeder; davranışı test_kimlik_kisa_yol_totp ölçer"),
  webTotpPolicy: V("yalnız süperadmin yazar (SUPERADMIN_ONLY_FLAG_KEYS); adı sır desenine (totp) düşer; davranışı test_web_cerez_oturumu ölçer"),
  trustedDeviceDays: V("yalnız süperadmin yazar (SUPERADMIN_ONLY_FLAG_KEYS); güvenlik gevşetmesi, hepsi-açık profilde açılmaz; davranışı test_guvenilir_cihaz ölçer"),
  backupHour: V("yedek saati; açılacak bir şey değil"),
  // ── etiket ─────────────────────────────────────────────────────────────────
  labelCopies: V("kopya adedi; açılacak bir şey değil"),
  labelCopiesSource: A("STATION"), // istasyon kaynağı çözücünün tüm dallarını işletir (istek · istasyon · genel)
  labelCustomerCodeMissing: V("yalnız CUSTOMER_CODE kaynaklı şablonda etkili; varsayılan BLOCK kapısı da işletir, ROLL_BARCODE kapıyı yumuşatır"),
  nativeSendEnabled: A(true),
  mobileRasterEnabled: A(true),
  scrapGradeLabelEnabled: A(true),
  // ── bildirim ───────────────────────────────────────────────────────────────
  bildirimGelenKutusuEnabled: A(true),
  bildirimPatronPushEnabled: A(true),
  notificationStockAgingScope: V("varsayılan raf: rapor tek kaynağını (shelfRollSql + emanet bölmesi) işletir; depodaki-her-top PR #723'ün eski kümesi"),
  notificationDailySummaryTime: V("varsayılan 00:00: biten fabrika günü penceresi (diğer gün sonu özetleriyle aynı); saatli pencere bekçide sınanır"),
  notificationStockAgingSource: V("varsayılan depo-giris en çok dalı işletir (defter çıpası + durum tarihine düşüş); durum-degisimi onun alt kümesi"),
  // ── belge-sablon ───────────────────────────────────────────────────────────
  documentDesignerEnabled: A(true),
  documentPublishSodEnabled: A(true),
};

/** `acik` profilinin `ayarlar`ı: tablodaki AÇIK değerler (varsayılanda kalanlar yazılmaz). */
export function hepsiAcikAyarlar(): Record<string, AyarDegeri> {
  const sonuc: Record<string, AyarDegeri> = {};
  for (const [anahtar, g] of Object.entries(HEPSI_ACIK)) {
    if ("acik" in g) sonuc[anahtar] = g.acik;
  }
  return sonuc;
}
