// =============================================================================
// clientToken YOLLARI — BEYAN (tek kaynak) · bekçi: `test_token_replay_bogaz`
// =============================================================================
// Token yazan (ya da `where: { clientToken }` ile okuyan) her fonksiyon birimi burada TEK satırdır:
//   giris  — boğazdan geçer (`tokenReplay`): anahtar kipi çağıran birim, değer kip (R · K · K′)
//   helper — tek yazar helper'ı; replay kararı çağıranındır (çağıran ayrıca beyanlı)
//   borc   — henüz boğazda değil; dilim adıyla (`docs/design/TOKEN-REPLAY-KILIDI.md` §4). CIRCIR: yalnız düşer.
//   muaf   — KAPALI sınıf kümesi (`MUAF_SINIFLARI`), gerekçeli
// `tokenReplay({ find })` politikası ve politikanın çağırdığı okuyucu kendiliğinden beyanlıdır.
// Kapalı kümenin dördüncü sınıfı ON_KONTROL_OKUYUCUSU (D5a, 4b onayı): token'ı yalnız bir HESAPTAN (aşım toplamı)
// tekrar satırını düşmek için okuyan, replay YANITI ÜRETMEYEN birim. Dar tanım bekçide ölçülür: okuma yalnız
// `clientToken`ı seçer (kayıt içeriği hiçbir yola akamaz) ve birim boğaz çağırmaz.
// =============================================================================

export const MUAF_SINIFLARI = {
  /** Token satırı tx'in İLK yazımı: kaybeden ilk ifadede P2002 alır, arada iş kuralı yok. */
  ILK_YAZIM_TOKEN: "token satırı tx'in ilk yazımı",
  /** Token koşumdan ÖNCE claim edilir (tek satır), iş ona bağlı yürür. */
  TOKEN_CLAIM_ONCE: "token işten önce claim edilir",
  /** Yalnız token'sız yolun dalı (token gelirse satır zaten vardır). */
  TOKENSIZ_DAL: "token'sız dal",
  /** Token'ı yalnız bir hesaptan tekrar satırını düşmek için okur; yanıt üretmez (okuma yalnız `clientToken`ı seçer). */
  ON_KONTROL_OKUYUCUSU: "yanıt üretmeyen ön kontrol okuyucusu",
} as const;

export type Kip = "R" | "K" | "K′";
export type TokenYolu =
  | { giris: Record<string, Kip> }
  | { helper: string }
  | { borc: "D3" | "D5"; not: string }
  | { muaf: keyof typeof MUAF_SINIFLARI; neden: string };

const S = "src/services/";

export const TOKEN_YOLLARI: Record<string, TokenYolu> = {
  // ── Boğazda ─────────────────────────────────────────────────────────────────
  [`${S}warp-beam-consume.service.ts::consumeBeam`]: { giris: { [`${S}warp-beam-consume.service.ts::consumeBeam`]: "R" } },
  // K4P-MOTOR: muayene panel/tablet yolundan clientToken ile doğar; tek yazar helper'dır (KK1 doğuşu topun token'ıyla çağırır).
  [`${S}quality-inspection.service.ts::createInspectionTx`]: {
    giris: { [`${S}quality-inspection.service.ts::create`]: "R", [`${S}quality-inspection.service.ts::revise`]: "R" },
  },
  // K4P-LAB: lab testi panelden clientToken ile DRAFT doğar; iptal edilmiş testin token'ı 409 (4. durum).
  // Emanet çıkış belgesi (F5): panel/tabletten clientToken ile doğar; iptal edilmiş belgenin token'ı 409 (4. durum).
  [`${S}consignment-dispatch/create.ts::createConsignmentDispatch`]: { giris: { [`${S}consignment-dispatch/create.ts::createConsignmentDispatch`]: "R" } },
  // Fason devere siparişi (D4a): panelden clientToken ile doğar; iptal edilmiş siparişin token'ı 409 (4. durum).
  [`${S}warping-order/create.ts::createWarpingOrder`]: { giris: { [`${S}warping-order/create.ts::createWarpingOrder`]: "R" } },
  // Fason devere iplik sevki (D4b): `SubcontractorDispatch.clientToken`; iptal edilmiş sevkin token'ı 409 (4. durum). Yazar tx helper'ıdır; doğrudan kabul (D4c) token'sız çağırır.
  [`${S}warping-order/dispatch.ts::dispatchClaimedWarpingOrderTx`]: { giris: { [`${S}warping-order/dispatch.ts::dispatchWarpingOrder`]: "R" } },
  [`${S}warping-order/yarn-transfer.ts::transferWarpingYarn`]: { giris: { [`${S}warping-order/yarn-transfer.ts::transferWarpingYarn`]: "R" } },
  // Fason dönüş kabulü: token yazan satır çekirdeği (E1'de receive-core'a ayrıldı); tek sipariş ucu boğazdan geçer, belge kabulü token'ı belgeye yazar (çekirdeğe null).
  [`${S}warping-order/receive.ts::receiveWarpingOrder`]: { giris: { [`${S}warping-order/receive.ts::receiveWarpingOrder`]: "R" } },
  [`${S}warping-order/receive-core.ts::receiveOrderLinesTx`]: { giris: { [`${S}warping-order/receive.ts::receiveWarpingOrder`]: "R" } },
  // Dönüş kabul belgesi (devere ek E1): clientToken belgede; iptal edilmiş sarımlı belgenin token'ı 409 (4. durum).
  [`${S}warping-order/receive-doc.ts::writeReceiveDocTx`]: { giris: { [`${S}warping-order/receive-doc.ts::createWarpingReceiveDoc`]: "R" } },
  // Levent gövdesi kaydı (devere ek B1): panelden clientToken ile doğar; kart silinmez (iptal pasife alır, replay aynı kartı döndürür).
  [`${S}beam-body/write.ts::createBeamBody`]: { giris: { [`${S}beam-body/write.ts::createBeamBody`]: "R" } },
  // Gövde sahibine iade belgesi (devere ek B2): clientToken ile doğar; iptal edilmiş belgenin token'ı 409 (4. durum).
  [`${S}beam-body/returns.ts::createBeamBodyReturn`]: { giris: { [`${S}beam-body/returns.ts::createBeamBodyReturn`]: "R" } },
  // Kusurlu levent ret belgesi (devere ek C1): clientToken ile doğar; iptal edilmiş belgenin token'ı 409 (4. durum).
  [`${S}warping-order/beam-rejection.ts::writeRejectionTx`]: { giris: { [`${S}warping-order/beam-rejection.ts::createWarpingBeamRejection`]: "R" } },
  [`${S}warping-order/settle.ts::settleWarpingOrder`]: { giris: { [`${S}warping-order/settle.ts::settleWarpingOrder`]: "R" } },
  // Devere iade(+fire): token iade hareketine yazılır (returnYarnTx → applyYarnMovementTx); giriş elle iade ucu.
  [`${S}subcontractor-yarn.service.ts::returnYarnTx`]: { giris: { [`${S}warping-order/yarn-return-waste.ts::returnWarpingYarn`]: "R" } },
  [`${S}yarn.service.ts::applyYarnMovementTx`]: { helper: "iplik defteri tek yazarı (token yalnız devere iade ucundan gelir)" },
  [`${S}lab-test.service.ts::createLabTest`]: { giris: { [`${S}lab-test.service.ts::createLabTest`]: "R" } },
  // K29: okutmayla rota — sahada eklenen adım clientToken ile doğar (aynı okutmanın tekrarı ikinci adım eklemez).
  [`${S}workorder-scan-route.service.ts::applyPlanTx`]: { giris: { [`${S}workorder-scan-route.service.ts::applyScanRoute`]: "R" } },
  [`${S}certificate.service.ts::createCertificate`]: { giris: { [`${S}certificate.service.ts::createCertificate`]: "R" } },
  [`${S}certificate.service.ts::renewCertificate`]: { giris: { [`${S}certificate.service.ts::renewCertificate`]: "R" } },
  // Gelen belge (D2): irsaliye taslağı panel/tabletten clientToken ile DRAFT doğar; iptal edilmişin token'ı 409.
  [`${S}gelen-belge-note.service.ts::createDeliveryNote`]: { giris: { [`${S}gelen-belge-note.service.ts::createDeliveryNote`]: "R" } },
  // Toplu satır ekleme: parti kimliği satır başına aynı; başlık satırı `claimDraft` kilidinin ARDINDAN okunur (K′), DB unique yok.
  [`${S}gelen-belge-line.service.ts::addDeliveryNoteLines`]: { giris: { [`${S}gelen-belge-line.service.ts::addDeliveryNoteLines`]: "K′" } },
  [`${S}notification-profile.service.ts::createProfile`]: { giris: { [`${S}notification-profile.service.ts::createProfile`]: "R" } },
  // Kişisel bildirim tercih profili (2026-11-15): panel/telefondan clientToken ile doğar.
  [`${S}notification-preference-profile.service.ts::createProfile`]: { giris: { [`${S}notification-preference-profile.service.ts::createProfile`]: "R" } },
  // Belge tasarımcısı (T1B): şablon + v1 ve yeni sürüm panelden clientToken ile doğar.
  [`${S}document-template/template.service.ts::createTemplate`]: { giris: { [`${S}document-template/template.service.ts::createTemplate`]: "R" } },
  [`${S}document-template/version.service.ts::saveVersion`]: { giris: { [`${S}document-template/version.service.ts::saveVersion`]: "R" } },
  // Kayıtlı raporlar (R1-KAYIT): özel rapor tanımı (+ v1 sürüm) ve anlık görüntü panelden clientToken ile doğar.
  [`${S}rapor-tanimi.service.ts::createDefinition`]: { giris: { [`${S}rapor-tanimi.service.ts::createDefinition`]: "R" } },
  [`${S}rapor-snapshot.service.ts::takeSnapshot`]: { giris: { [`${S}rapor-snapshot.service.ts::takeSnapshot`]: "R" } },
  [`${S}rapor-surum.service.ts::saveNewVersion`]: { giris: { [`${S}rapor-surum.service.ts::saveNewVersion`]: "R" } },
  // Patron raporu (V5a): "Oluştur" koşumu uygulamadan clientToken ile doğar (çift dokunuş tek koşum).
  [`${S}patron-rapor/kosum.service.ts::createPatronReportRun`]: { giris: { [`${S}patron-rapor/kosum.service.ts::createPatronReportRun`]: "R" } },
  // e-İrsaliye hazırla (E5): TASLAK kayıt panelden clientToken ile doğar.
  [`${S}e-irsaliye/e-irsaliye.service.ts::prepare`]: { giris: { [`${S}e-irsaliye/e-irsaliye.service.ts::prepare`]: "R" } },
  [`${S}credential-reset.service.ts::create`]: { giris: { [`${S}credential-reset.service.ts::create`]: "R" } },
  // Lisans sözleşmesi kabulü (Ek-7): kabul satırı panelden clientToken ile doğar; kimliği (kabulId) imzalı belgeye girer.
  [`${S}license-acceptance.service.ts::recordLicenseAcceptance`]: { giris: { [`${S}license-acceptance.service.ts::recordLicenseAcceptance`]: "R" } },
  // Backend güncelleme onayı (Dağıtım v2): karar satırı panelden clientToken ile doğar; kimliği (onayId) niyet dosyasına girer.
  [`${S}update-approval.service.ts::recordUpdateApproval`]: { giris: { [`${S}update-approval.service.ts::recordUpdateApproval`]: "R" } },
  // Patron bulutu gelen kutusu: clientToken = mesajId; 8036 mesajId üzerinde, makbuz replay'i tx'in ilk ifadesi (K).
  // MAL-4: teklif revizyonu yeni teklif satırı doğurur (token = revizyon denemesi); R kipi.
  [`${S}sales-quote-transitions.service.ts::reviseQuote`]: { giris: { [`${S}sales-quote-transitions.service.ts::reviseQuote`]: "R" } },
  // MAL-4 G2: teklif ve fiyat listesi doğuşu + liste revizyonu (token = oluşturma denemesi); R kipi.
  [`${S}sales-quote.service.ts::createQuote`]: { giris: { [`${S}sales-quote.service.ts::createQuote`]: "R" } },
  [`${S}price-list.service.ts::createPriceList`]: { giris: { [`${S}price-list.service.ts::createPriceList`]: "R" } },
  [`${S}price-list.service.ts::revisePriceList`]: { giris: { [`${S}price-list.service.ts::revisePriceList`]: "R" } },
  [`${S}order/create.ts::prepareOrderCreate`]: { giris: { [`${S}order/create.ts::create`]: "R", [`${S}order/quick-order.ts::quickOrderTx`]: "K", [`${S}cloud-inbox.service.ts::createOrderFromMessage`]: "K", [`${S}sales-quote-convert.service.ts::convertQuoteToOrder`]: "K" } },
  [`${S}order/quick-order.ts::quickOrderFromRolls`]: { giris: { [`${S}order/quick-order.ts::quickOrderTx`]: "K" } },
  [`${S}cheque-delivery-note.service.ts::createTx`]: { giris: { [`${S}cheque-delivery-note.service.ts::create`]: "K" } },
  [`${S}subcontractor/receive.ts::receiveInner`]: { giris: { [`${S}subcontractor/receive.ts::receive`]: "R" } },
  [`${S}tambur/warehouse-cut.ts::cutWarehouseRollInner`]: { giris: { [`${S}tambur/warehouse-cut.ts::cutWarehouseRoll`]: "R" } },
  [`${S}tambur/open-fabric-cut.ts::cutOpenFabricInner`]: { giris: { [`${S}tambur/open-fabric-cut.ts::cutOpenFabric`]: "R" } },
  // Gülkesim: belgeden İE formunda hızlı müşteri kaydı tabletten clientToken ile doğar; kimlik = katlanmış ad.
  [`${S}customer.service.ts::createCardInTx`]: {
    giris: { [`${S}customer-quick-create.service.ts::quickCreate`]: "R", [`${S}customer-card-create.service.ts::createCustomerCard`]: "R" },
  },
  [`${S}customer-quick-create.service.ts::quickCreate`]: { giris: { [`${S}customer-quick-create.service.ts::quickCreate`]: "R" } },
  // V4c: kart yolunun (`POST /customers`) opsiyonel token'ı — hızlı kayıtla aynı dikiş, R kipi.
  [`${S}customer-card-create.service.ts::createCustomerCard`]: { giris: { [`${S}customer-card-create.service.ts::createCustomerCard`]: "R" } },
  [`${S}cash-transaction.service.ts::createFresh`]: { giris: { [`${S}cash-transaction.service.ts::create`]: "R" } },
  [`${S}cash-transaction.service.ts::transferFresh`]: { giris: { [`${S}cash-transaction.service.ts::transfer`]: "R" } },
  // Tezgah alarmı kişi eylemleri (A1b): altı eylem tek boğazdan (`runActor` → `actionReplay(...).run`).
  [`${S}loom-alarm.service.ts::ackLoomAlarm`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  [`${S}loom-alarm.service.ts::releaseLoomAlarm`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  [`${S}loom-alarm.service.ts::snoozeLoomAlarm`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  [`${S}loom-alarm.service.ts::unsnoozeLoomAlarm`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  [`${S}loom-alarm.service.ts::noteLoomAlarm`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  [`${S}loom-alarm.service.ts::retractLoomAlarmNote`]: { giris: { [`${S}loom-alarm.service.ts::runActor`]: "R" } },
  // Tezgah alarmı sorumluları (A4): üç tanım yaratma ucu, her biri kendi politikasıyla (R).
  [`${S}loom-alarm-duty.service.ts::createHallShiftResponsible`]: { giris: { [`${S}loom-alarm-duty.service.ts::createHallShiftResponsible`]: "R" } },
  [`${S}loom-alarm-duty.service.ts::createHallShiftDutyOverride`]: { giris: { [`${S}loom-alarm-duty.service.ts::createHallShiftDutyOverride`]: "R" } },
  [`${S}loom-alarm-duty.service.ts::createLoomAlarmTierRule`]: { giris: { [`${S}loom-alarm-duty.service.ts::createLoomAlarmTierRule`]: "R" } },

  // ── Tek yazar helper'ları ───────────────────────────────────────────────────
  [`${S}helpers/cash-ledger.helper.ts::applyCashTxTx`]: { helper: "kasa/banka satırı + bakiye tek yazarı" },
  [`${S}helpers/warp-beam-wind-write.helper.ts::writeWoundTx`]: { helper: "sarım satırı yazarı (raşel kardeşleri token'sız)" },
  [`${S}helpers/beam-body.helper.ts::registerBeamBodyTx`]: { helper: "levent gövdesi doğuş yazarı (kart + REGISTER)" },
  [`${S}shipping/create.ts::createShipmentCoreTx`]: { helper: "sevkiyat çekirdek yazarı" },
  [`${S}batch.service.ts::createBatchTx`]: { helper: "parti yazarı" },
  // Hizmet fiyat tablosu (2026-11-06): token tek yazar `itemPriceService.upsert` → sürüm helper'ına aktarılır; replay `servicePriceService.write`ta.
  [`${S}helpers/item-price-write.helper.ts::writeItemPriceVersionTx`]: { helper: "kalem fiyatı sürüm yazarı" },
  [`${S}item-price.service.ts::upsert`]: { giris: { [`${S}service-price.service.ts::write`]: "R" } },
  // H1: kurşun metre okuması yazarı; replay kararı çağıranın (completeQc2 · recordMeterReading, K kipi `meterReadingReplay.inTx`).
  [`${S}helpers/kursun-meter.helper.ts::writeMeterReadingTx`]: { helper: "kurşun metre okuması yazarı" },
  // D4-B1b: Tambur CUT okuması — token SUNUCU üretir; replay kararı kesim yolunundur (finalize claim · cutReplay · elle top FAZ 2 idempotent dalı).
  [`${S}helpers/meter-reading.helper.ts::writeCutReadingsTx`]: { helper: "Tambur CUT okuması yazarı (sunucu token'ı)" },
  // İptali geri al: iptal damgalı CUT okumasının yeni kopyası — token SUNUCU üretir; replay kararı restore claim'inindir (CANCELLED → hedef).
  [`${S}helpers/meter-reading.helper.ts::reinstateCancelledCutReadingsTx`]: { helper: "Tambur CUT okuması yeniden kurucu (sunucu token'ı)" },
  // D4-F2: Tambur çıkışında seriden müşteri kodu — token SUNUCU üretir; replay kararı finalize'ın claim'inindir.
  [`${S}helpers/customer-code-birth.helper.ts::birthOneTx`]: { helper: "müşteri kodu doğum yazarı (sunucu token'ı)" },
  // D4-B2: süpervizör CUT düzeltmesi — gövdedeki token yeni SUPERVISOR okumasının token'ı; K kipi `cutCorrectionReplay.inTx`.
  [`${S}tambur-meter-correct.service.ts::correctCutReading`]: { giris: { [`${S}tambur-meter-correct.service.ts::correctCutReading`]: "K" } },

  // ── Boğazda: D3 (plan §4 — kalan (a) yolları) ───────────────────────────────
  [`${S}shipping/create.ts::createShipmentInner`]: { giris: { [`${S}shipping/create.ts::createShipment`]: "R" } },
  [`${S}shipping/create-direct.ts::createShipmentFromRollsInner`]: { giris: { [`${S}shipping/create-direct.ts::createShipmentFromRolls`]: "R" } },
  // #15: 8033/8035 yalnız parti ya da "açılışta" modunda — koşullu kilide K′ kurulmaz, yalnız R (4b onayı).
  [`${S}shipping/sack-open.ts::openSackFresh`]: { giris: { [`${S}shipping/sack-open.ts::openSack`]: "R" } },
  // 9.2: PLANLI sevkiyata dökme/araba yükü; token yalnız yeni doğan birimde saklanır (çözülmüş birimin token'ı 409).
  [`${S}shipping/shared.ts::openLoadUnitTx`]: { helper: "yük birimi tek yaratıcısı (çuval/dökme/araba)" },
  [`${S}shipping/load.ts::openUnitInShipmentTx`]: { helper: "planlı sevkiyatta yük birimi açıcı; replay kararı addLooseRollsFresh'indir" },
  [`${S}shipping/load.ts::addLooseRollsFresh`]: { giris: { [`${S}shipping/load.ts::addLooseRollsToShipment`]: "R" } },
  // El terminali v2: açma ve çuval açma boğazda; okutma durum-idempotenttir (K3), dökme token'ı yalnız yeni doğan birimde.
  [`${S}shipping/handheld-open.ts::openHandheldShipment`]: { giris: { [`${S}shipping/handheld-open.ts::openHandheldShipment`]: "R" } },
  [`${S}shipping/handheld-open.ts::openSackInShipment`]: { giris: { [`${S}shipping/handheld-open.ts::openSackInShipment`]: "R" } },
  [`${S}shipping/handheld-load.ts::ensureBulkTx`]: { helper: "okutmada dökme açıcı; okutma durum-idempotent (K3), ölü birimin token'ı P2002 → 409 CLIENT_TOKEN_COLLISION" },
  [`${S}warp-beam-mount.service.ts::mountBeamFresh`]: { giris: { [`${S}warp-beam-mount.service.ts::mountBeam`]: "R" } },
  [`${S}warp-beam-wind.service.ts::windWarpBeamFresh`]: { giris: { [`${S}warp-beam-wind.service.ts::windWarpBeam`]: "R" } },
  [`${S}subcontractor-beam.service.ts::returnWarpBeamFresh`]: { giris: { [`${S}subcontractor-beam.service.ts::returnWarpBeam`]: "R" } },
  // Makine kartı kaydı: replay sırrı YENİDEN DÖNMEZ (tohum DB'de, sır yalnız ilk cevapta) — `secretWithheld`.
  [`${S}machine-collector.service.ts::createCollectorFresh`]: { giris: { [`${S}machine-collector.service.ts::create`]: "R" } },
  // D4-F1: müşteri barkodu bağlama — token satırı tek insert; replay boğazdan (R).
  [`${S}roll-customer-code.service.ts::bindFresh`]: { giris: { [`${S}roll-customer-code.service.ts::bind`]: "R" } },
  // D4-F2: müşteri barkod serisi tanımı — tek insert; ikinci seriyi `customerId @unique` keser, token yarışını boğaz.
  [`${S}customer-barcode-series.service.ts::createFresh`]: { giris: { [`${S}customer-barcode-series.service.ts::create`]: "R" } },
  // D4-I1a: cari kilidi — tek insert; aktif kilit yarışını kısmi unique keser, token yarışını boğaz.
  [`${S}cari-hold.service.ts::placeFresh`]: { giris: { [`${S}cari-hold.service.ts::place`]: "R" } },
  // D4-G1a: makine saat ücreti / sarf normu yaratma + değişim (damga + yeni satır) panelden clientToken ile; damgalı sürümün token'ı 409.
  [`${S}machine-cost-rate.service.ts::createMachineCostRate`]: { giris: { [`${S}machine-cost-rate.service.ts::createMachineCostRate`]: "R" } },
  [`${S}machine-cost-rate.service.ts::changeMachineCostRate`]: { giris: { [`${S}machine-cost-rate.service.ts::changeMachineCostRate`]: "R" } },
  // D4-H3: masraf bağı — yaratma + değişim (damga + yeni satır) K kipi: 8036 → masraf satırı FOR UPDATE → 8028 → Σ pay.
  [`${S}expense-allocation.service.ts::insertExpenseAllocationTx`]: { helper: "masraf bağı satırı tek yazarı" },
  // Kasa masraf formundaki "Bağla": bağ masrafın token'ıyla aynı tx'te yazılır; replay kararı kasa hareketinin (R `cashTxnReplay`).
  [`${S}expense-allocation.service.ts::linkNewExpenseTx`]: { helper: "masraf formu bağ yazarı (masrafın token'ı)" },
  [`${S}expense-allocation.service.ts::createExpenseAllocation`]: { giris: { [`${S}expense-allocation.service.ts::createExpenseAllocation`]: "K" } },
  [`${S}expense-allocation.service.ts::changeExpenseAllocation`]: { giris: { [`${S}expense-allocation.service.ts::changeExpenseAllocation`]: "K" } },
  [`${S}consumable-norm.service.ts::createConsumableNorm`]: { giris: { [`${S}consumable-norm.service.ts::createConsumableNorm`]: "R" } },
  [`${S}consumable-norm.service.ts::changeConsumableNorm`]: { giris: { [`${S}consumable-norm.service.ts::changeConsumableNorm`]: "R" } },
  [`${S}machine-run.service.ts::openMachineRunFresh`]: { giris: { [`${S}machine-run.service.ts::openMachineRun`]: "R" } },
  // #12: quickStart create'i çağırır (iç boğaz) ve kendi boğazıyla sarar; kimlikte top kümesi YOK (kısmi bağlama).
  // SY-M1: yaratma çekirdeği tx gövdesine ayrıldı; üretim önerisi türetilmiş token'ı 8036 kilidinin ARKASINDA okur.
  [`${S}workorder/create.ts::insertPreparedTx`]: { giris: { [`${S}workorder/create.ts::create`]: "R", [`${S}production-proposal.service.ts::readReplaySetTx`]: "K′" } },
  // #13/#14 K′ HIZ YOLUDUR, kapı değil: kaldırılınca R yedeği aynı yarışı kapatır (sonda 2026-09-26) — kaybeden
  // kilitte bekleyip replay'i doğrudan alır, iş kuralını boşa koşmaz.
  [`${S}workorder-batch-add.service.ts::addBatch`]: { giris: { [`${S}workorder-batch-add.service.ts::addBatch`]: "K′" } },
  [`${S}workorder-batch-add.service.ts::addBatchToWorkOrderTx`]: { giris: { [`${S}workorder-batch-add.service.ts::addBatch`]: "K′" } },
  [`${S}packing-group.service.ts::createGroupFresh`]: { giris: { [`${S}packing-group.service.ts::createWithSacks`]: "R", [`${S}packing-group.service.ts::createGroupFresh`]: "K′" } },
  [`${S}warehouse-transfer.service.ts::createFresh`]: { giris: { [`${S}warehouse-transfer.service.ts::create`]: "R" } },
  [`${S}invoice.service.ts::createDraftFresh`]: { giris: { [`${S}invoice.service.ts::createDraft`]: "R", [`${S}service-period-invoice.service.ts::createServicePeriodDraft`]: "R" } },

  // ── Boğazda: D5a (finans) — ön-okuma iş kurallarından ÖNCE; taraf karta çözülmüş hâliyle ────────────────
  [`${S}payment.service.ts::createFresh`]: { giris: { [`${S}payment.service.ts::create`]: "R" } },
  [`${S}cheque.service.ts::createFresh`]: { giris: { [`${S}cheque.service.ts::create`]: "R" } },
  [`${S}purchase-order.service.ts::createFresh`]: { giris: { [`${S}purchase-order.service.ts::create`]: "R" } },
  [`${S}goods-receipt.service.ts::createFresh`]: { giris: { [`${S}goods-receipt.service.ts::create`]: "R" } },

  // ── Boğazda: D5b (üretim nesneleri) — ilk ifade kilidi olanlarda R + K′ (hız yolu) ─────────────────────
  // Levent planı yalnız R. Emanet kapısı 8029'dan önce koşar ama 8029'un koruduğu gün önekli numarayı OKUMAZ (yalnız
  // emanet ayarı + sahip müşteri) → TOCTOU yok, kilit sırası değişmedi (4b kararı; arşiv D5b).
  [`${S}warp-beam.service.ts::insertWarpBeamTx`]: { giris: { [`${S}warp-beam.service.ts::createWarpBeam`]: "R" } },
  // Ana iş emri: plan token'ı tx'in ilk ifadesinde okunur (K); alt belgelerin token'ı ondan uuidv5 ile türer.
  [`${S}production-plan.service.ts::insertPlanTx`]: { giris: { [`${S}production-plan.service.ts::createProductionPlan`]: "K" } },
  [`${S}weaving-order.service.ts::insertWeavingOrderTx`]: {
    giris: { [`${S}weaving-order.service.ts::createWeavingOrder`]: "R", [`${S}weaving-order.service.ts::insertWeavingOrderTx`]: "K′", [`${S}production-proposal.service.ts::readReplaySetTx`]: "K′" },
  },
  [`${S}subcontractor-weaving.service.ts::receiveForWeavingFresh`]: { giris: { [`${S}subcontractor-weaving.service.ts::receiveForWeaving`]: "R", [`${S}subcontractor-weaving.service.ts::receiveForWeavingFresh`]: "K′" } },
  // Top indirme yalnız R: kod sayaç satırından tx'ten ÖNCE (Perf-4 B-03), 8029 kalktı → K′'nin bekleyeceği kilit yok.
  [`${S}machine-doff.service.ts::openDoffFresh`]: { giris: { [`${S}machine-doff.service.ts::openDoff`]: "R" } },

  // ── Boğazda: D5c (top doğumu · çeki) ────────────────────────────────────────────────────────────────────
  // Top doğumunun 8021'i koşullu (yalnız mükerrer kapısı açıkken) → yalnız R. Tambur'un iki yolu token'ı faz 1'e iletir
  // (yazar/okuyucu değil): elle top (a′) bağlı-topta `replayIfAny` erken yolu, kartsız top tepede `run`.
  // D4c (ertelendi): hızlı iş emri telafisi `hardDelete(…, { releaseToken })` token'ı bırakır — D4b'li istemciler sahada
  // yaygınlaşınca kalkar (telafi token'ı tutar, 409 QUICK_START_ROLLED_BACK); plan §4.
  [`${S}inventory/initial-entry.ts::createInitialEntryFresh`]: { giris: { [`${S}inventory/initial-entry.ts::createInitialEntry`]: "R" } },
  [`${S}inventory/open-fabric.ts::createOpenFabricFresh`]: { giris: { [`${S}inventory/open-fabric.ts::createOpenFabric`]: "R", [`${S}inventory/open-fabric.ts::createOpenFabricFresh`]: "K′" } },
  [`${S}helpers/manifest-number.helper.ts::recordSackPickList`]: { helper: "çeki listesi yazarı (içerik tekilliği iş kuralı); replay printPickList'in boğazında" },

  // ── Borç: D5 (4. durum eksikleri · ham P2002 · predicate'siz retry · boğaza taşıma) ─────

  // ── Muaf (kapalı küme) ──────────────────────────────────────────────────────
  [`${S}kartela.service.ts::reduceStock`]: { muaf: "ILK_YAZIM_TOKEN", neden: "SwatchStockReduction satırı tx'in ilk yazımı (plan §1 sınıf dışı)" },
  [`${S}helpers/goods-receipt-preflight.helper.ts::replayedTokens`]: { muaf: "ON_KONTROL_OKUYUCUSU", neden: "aşım toplamından tekrar edilen satırı düşer; satırın cevabı createInitialEntry'den" },
  [`${S}import/import.service.ts::apply`]: { muaf: "TOKEN_CLAIM_ONCE", neden: "ImportRun satırı koşumdan önce claim edilir (plan §1 sınıf dışı)" },
};

// =============================================================================
// TOKEN'SIZ KAYIT YARATAN UÇLAR — beyanlı istisna (kk1.md "Kayıt-yaratan uçlar clientToken taşır")
// =============================================================================
// Token'ı hiç görmeyen birim yukarıdaki taramaya girmez; bu yüzden token'sız doğan her kayıt-yaratan uç burada TEK
// satırdır ve satırın iddiası `test_token_replay_bogaz` §7'de ölçülür: uç var ve gövdesi strict (clientToken 400),
// servis birimi token'a dokunmaz, tx'in İLK await'i beyanlı kilit, tekillik kodu serviste ve istemcide.
// =============================================================================

/** KAPALI sınıf kümesi — yeni sınıf bekçide ve burada birlikte açılır. */
export const TOKENSIZ_UC_SINIFLARI = {
  /** Başarı cevabı o an üretilen ve saklanmayan bir sır taşır → replay 201'i yeniden üretemez; aynı denemenin ikinci
   *  kopyası kilitli tekillik yükleminden 409 alır, istemci sırrı ayrı uçtan yeniden verdirmeye yönlendirir. */
  SIR_DONEN_TEKIL: "cevap tekrar üretilemeyen sır taşır; kilitli tekillik yüklemi ikinci kaydı keser",
} as const;

export interface TokensizUc {
  sinif: keyof typeof TOKENSIZ_UC_SINIFLARI;
  /** `src/routes/…` (Teks-Erp köküne göre) ve `router.post` yolu. */
  rota: string;
  yol: string;
  /** `dosya::birim` — `$transaction` geri çağrısının ilk await'i `kilit` çağrısı, `tekillikKodu` birimde atılır. */
  servis: string;
  kilit: string;
  tekillikKodu: string;
  /** Tekillik kodunu ele alan istemci dosyası (repo köküne göre) — cevabı kaybeden kullanıcıya yolu gösterir. */
  istemci: string;
  neden: string;
}

export const TOKENSIZ_UCLAR: Record<string, TokensizUc> = {
  "POST /api/admin/factory-admin": {
    sinif: "SIR_DONEN_TEKIL",
    rota: "src/routes/admin.routes.ts",
    yol: "/factory-admin",
    servis: `${S}permission-management.service.ts::createFactoryAdmin`,
    kilit: "acquireAdminGuardLock",
    tekillikKodu: "FACTORY_ADMIN_EXISTS",
    istemci: "Electron/src/components/layout/FactoryAdminDialog.tsx",
    neden: "geçici parola yalnız 201'de döner, saklanmaz; cevap kaybolursa 409 → Kullanıcılar › Şifre Sıfırla",
  },
};

/**
 * KİMLİK BEYANI — her `tokenReplay` politikasının gövde kapısındaki alanlar (`identity`in `ad`leri), politikayı kuran
 * birimin adıyla. `test_token_replay_bogaz` §4b iki kümeyi BİREBİR kıyaslar: koddan alan silinir ya da beyansız eklenirse
 * kırmızı. ⚠️ Kimlik beyanından alan ÇIKARMAK 1e onayı ister ve gerekçesi commit mesajında yazılır (muaf listesiyle aynı
 * kural): alanı hem koddan hem beyandan silen değişiklik kapıdan geçer, gözden geçirmede görünür olmalıdır.
 */
export const KIMLIK_BEYANI: Record<string, readonly string[]> = {
  [`${S}helpers/kursun-meter.helper.ts::meterReadingReplay`]: ["rollId", "workOrderStepId", "phase", "meters", "pieceCount"],
  [`${S}tambur-meter-correct.service.ts::cutCorrectionReplay`]: ["rollId", "workOrderStepId", "phase", "meters", "source"],
  [`${S}quality-inspection.service.ts::createReplay`]: ["rollId", "phase"],
  [`${S}quality-inspection.service.ts::reviseReplay`]: ["supersedesId"],
  [`${S}cash-transaction.service.ts::cashTxnReplay`]: ["kind", "amount", "cashBoxId", "bankAccountId"],
  [`${S}cash-transaction.service.ts::transferReplay`]: ["fromCashBoxId", "fromBankAccountId", "toCashBoxId", "toBankAccountId", "amount"],
  [`${S}cheque-delivery-note.service.ts::noteReplay`]: ["chequeIds", "bankAccountId", "cariId", "targetLabel", "notes", "deliveryDate"],
  [`${S}cheque.service.ts::chequeReplay`]: ["kind", "amount", "dueDate", "taraf", "docType", "currency", "serialNo", "exchangeRate", "issueDate", "postingDate"],
  [`${S}gelen-belge-ozel-sablon.service.ts::createUserTemplate`]: ["code"],
  [`${S}goods-receipt.service.ts::receiptReplay`]: ["warehouseId", "purchaseOrderId", "deliveryNoteNo", "rawStockEntry", "directWarpingOrderId", "currency", "taraf"],
  [`${S}inventory/initial-entry.ts::initialEntryReplay`]: ["itemId", "colorId", "initialQty"],
  [`${S}inventory/open-fabric.ts::openFabricReplay`]: ["parentReceiptId", "producedInStepId"],
  [`${S}invoice.service.ts::invoiceReplay`]: ["type", "taraf", "currency", "satırlar"],
  [`${S}service-period-invoice.service.ts::servicePeriodReplay`]: ["type", "cariId", "period"],
  [`${S}machine-collector.service.ts::collectorReplay`]: ["name", "collectorType", "machineIds"],
  [`${S}roll-customer-code.service.ts::bindReplay`]: ["rollId", "code"],
  [`${S}customer-barcode-series.service.ts::createReplay`]: ["customerId", "prefix", "dateSegment", "digits", "separator", "startValue", "maxValue"],
  [`${S}cari-hold.service.ts::placeReplay`]: ["cariId", "kapsam", "reasonCode"],
  // D4-K3e: token kaydı virman bacaklarının `transferGroupId`si; kimlik = birleşmenin yönü (kaynak → hedef).
  [`${S}cari-merge.service.ts::applyReplay`]: ["sourceId", "targetId"],
  [`${S}customer-quick-create.service.ts::quickCreateReplay`]: ["ad"],
  [`${S}customer-card-create.service.ts::cardCreateReplay`]: ["ad", "vergiNo"],
  // V5c: patron telefonu renk/ürün doğuşu — kod fabrikada doğar, kimlik = katlanmış ad (+ ürün türü).
  [`${S}color-item-create.service.ts::colorCreateReplay`]: ["ad"],
  [`${S}color-item-create.service.ts::itemCreateReplay`]: ["ad", "tur"],
  [`${S}expense-allocation.service.ts::allocationReplay`]: ["cashTransactionId", "hedef", "sharePct"],
  [`${S}machine-cost-rate.service.ts::rateReplay`]: ["machineId", "hourRateTry"],
  [`${S}consumable-norm.service.ts::normReplay`]: ["serviceItemId", "consumableItemId", "propertyValueId", "qtyPerM", "basis"],
  [`${S}machine-doff.service.ts::doffReplay`]: ["machineId", "productionLineNo", "pieceCount"],
  [`${S}machine-run.service.ts::runReplay`]: ["machineId", "productionLineNo", "weavingOrderId"],
  [`${S}sales-quote-transitions.service.ts::reviseReplay`]: ["revisionOfId"],
  [`${S}sales-quote.service.ts::createReplay`]: ["customerId"],
  [`${S}price-list.service.ts::createListReplay`]: ["customerId", "currency"],
  [`${S}price-list.service.ts::reviseListReplay`]: ["revisionOfId"],
  [`${S}sales-quote-convert.service.ts::convertReplay`]: ["quoteId"],
  [`${S}order/create.ts::orderReplay`]: ["customerId", "branchId", "satırlar", "orderNumber"],
  [`${S}cloud-inbox.service.ts::inboxReceiptReplay`]: ["tur", "govdeOzeti"],
  [`${S}order/quick-order.ts::quickOrderReplay`]: ["customerId", "branchId", "lines"],
  [`${S}packing-group.service.ts::groupReplay`]: ["customerId", "sackIds"],
  [`${S}payment.service.ts::paymentReplay`]: ["direction", "method", "amount", "cashBoxId", "bankAccountId", "taraf", "currency", "exchangeRate", "paymentDate"],
  [`${S}purchase-order.service.ts::poReplay`]: ["taraf", "satırlar", "currency", "orderDate", "expectedDate"],
  [`${S}sack-search.service.ts::pickListReplay`]: ["çuvallar"],
  [`${S}shipping/sack-open.ts::sackReplay`]: ["customerId", "branchId", "packingGroupId", "packageNo"],
  [`${S}shipping/shared.ts::shipmentReplay`]: ["customerId", "branchId", "toplar", "cuvallar"],
  [`${S}shipping/load.ts::looseUnitReplay`]: ["shipmentId", "unitKind", "unitLabel"],
  [`${S}shipping/handheld-open.ts::handheldShipmentReplay`]: ["customerId", "branchId"],
  [`${S}shipping/handheld-open.ts::sackReplay`]: ["shipmentId", "unitKind"],
  [`${S}subcontractor-beam.service.ts::returnReplay`]: ["kind", "dispatchId", "warpBeamId", "lengthM"],
  [`${S}subcontractor-weaving.service.ts::weavingReceiptReplay`]: ["weavingOrderId", "manifestNo"],
  [`${S}subcontractor/receive.ts::receiptReplay`]: ["workOrderId", "stepId", "subcontractorId", "toplar", "metrajlar", "yeniToplar"],
  [`${S}tambur-manual.service.ts::finishedRollReplay`]: ["itemId", "colorId", "initialQty"],
  [`${S}tambur-manual.service.ts::manualRollAttachedReplay`]: ["initialQty", "itemId", "colorId"],
  [`${S}tambur/shared.ts::cutReplay`]: ["parentRollId", "cutLength"],
  [`${S}warehouse-transfer.service.ts::transferReplay`]: ["fromWarehouseId", "toWarehouseId", "toplar"],
  [`${S}warp-beam-consume.service.ts::consumeReplay`]: ["beamId", "kind", "lengthM"],
  [`${S}helpers/loom-alarm-actor.helper.ts::actionReplay`]: ["alarmId", "kind", "userId", "detay"],
  [`${S}loom-alarm-duty.service.ts::responsibleReplay`]: ["stationId", "shiftDefinitionId", "tier", "userId"],
  [`${S}loom-alarm-duty.service.ts::overrideReplay`]: ["shiftInstanceId", "stationId", "tier", "userId"],
  [`${S}loom-alarm-duty.service.ts::ruleReplay`]: ["tier", "kind", "userId", "permissionCode"],
  [`${S}lab-test.service.ts::replayFor`]: ["rollId", "batchId"],
  [`${S}consignment-dispatch/create.ts::replayFor`]: ["ownerCustomerId", "items"],
  [`${S}warping-order/create.ts::replayFor`]: ["warpSpecId", "subcontractorId", "beamLines", "extraWarpSpecIds", "salesOrderIds", "initialDispatch"],
  [`${S}warping-order/dispatch.ts::dispatchReplay`]: ["warpingOrderId", "lines", "beamBodyIds"],
  [`${S}warping-order/yarn-transfer.ts::transferReplay`]: ["fromWarpingOrderId", "toWarpingOrderId", "lines"],
  [`${S}warping-order/receive.ts::receiveReplay`]: ["warpingOrderId", "deliveryNoteNo", "beams", "reworkOfBeamIds"],
  [`${S}beam-body/write.ts::replayFor`]: ["bodyNo", "owner"],
  [`${S}beam-body/returns.ts::replayFor`]: ["ownerCustomerId", "bodyIds"],
  [`${S}warping-order/beam-rejection.ts::replayFor`]: ["warpingOrderId", "beamIds", "reasonCode", "expectRework"],
  [`${S}warping-order/receive-doc.ts::replayFor`]: ["subcontractorId", "deliveryNoteNo", "orders"],
  [`${S}warping-order/settle.ts::settleReplay`]: ["warpingOrderId", "requestHash"],
  [`${S}warping-order/yarn-return-waste.ts::returnReplay`]: ["dispatchItemId", "requestHash"],
  [`${S}certificate.service.ts::replayFor`]: ["certificateNo", "renewsId"],
  [`${S}workorder-scan-route.service.ts::replayFor`]: ["workOrderId", "stationId"],
  [`${S}gelen-belge-note.service.ts::replayFor`]: ["senderDocNo", "ownerCustomerId"],
  [`${S}gelen-belge-line.service.ts::lineBatchReplay`]: ["noteId"],
  [`${S}gelen-belge-iptal.service.ts::replayFor`]: ["noteId", "reason"],
  [`${S}notification-profile.service.ts::createReplay`]: ["kod"],
  [`${S}notification-preference-profile.service.ts::createReplay`]: ["userId", "ad"],
  [`${S}document-template/template.service.ts::createReplay`]: ["docType", "name", "copiedFrom"],
  [`${S}document-template/version.service.ts::saveReplay`]: ["templateId", "sourceHtml", "css"],
  [`${S}rapor-tanimi.service.ts::createReplay`]: ["ownerId", "govde"],
  [`${S}rapor-snapshot.service.ts::snapshotReplay`]: ["tanimId", "kullanici", "parametreler"],
  [`${S}rapor-surum.service.ts::versionReplay`]: ["definitionId", "createdById", "govde"],
  [`${S}patron-rapor/kosum.service.ts::runReplay`]: ["kullanici", "raporAnahtari", "parametreler"],
  // Hazırla gövdesi yalnız öneriyi ezen alanlardır; deneme kimliği sevkiyattır (alanlar sonradan PATCH'le değişir).
  [`${S}e-irsaliye/e-irsaliye.service.ts::prepareReplay`]: ["shipmentId"],
  [`${S}credential-reset.service.ts::replayFor`]: ["hedef", "tur"],
  [`${S}license-acceptance.service.ts::replayFor`]: ["adSoyad", "unvan", "metinOzeti"],
  [`${S}update-approval.service.ts::replayFor`]: ["surum", "zamanlama", "onaylayan"],
  // Yazdırma geçmişi raporu (izlenebilirlik A1): kim · tür · sonuç · kayıt · çıktı aynı basımı tanımlar.
  [`${S}print-job.service.ts::reportReplay`]: ["kullanici", "tur", "sonuc", "kayit", "cikti"],
  [`${S}warp-beam-mount.service.ts::mountReplay`]: ["beamId", "kind", "machineId", "mountPosition"],
  [`${S}warp-beam-wind.service.ts::windReplay`]: ["beamId", "kind", "lengthM"],
  [`${S}warp-beam.service.ts::warpBeamReplay`]: ["warpSpecId", "originKind", "plannedLengthM", "subcontractorId", "supplierId", "ownerCustomerId", "weavingOrderId", "physicalBeamNo"],
  [`${S}helpers/weaving-order-replay.helper.ts::weavingOrderReplay`]: ["itemId", "executionKind", "subcontractorId", "plannedM", "colorId", "sipariş satırları", "warpSpecId", "weftSpecId", "weaveDesignId", "recipeId"],
  [`${S}workorder-batch-add.service.ts::batchReplay`]: ["workOrderId", "missingRolls"],
  [`${S}workorder/quick-start.ts::quickStartReplay`]: ["targetItemId", "orderLines"],
  [`${S}workorder/create.ts::woReplay`]: ["orderLines", "targetItemId", "type"],
  [`${S}production-plan.service.ts::planReplay`]: ["stages", "beamCount", "weavingItemId"],
  [`${S}service-price.service.ts::writeReplay`]: ["itemId", "customerId", "propertyValueId", "currency", "price", "validFrom"],
};
