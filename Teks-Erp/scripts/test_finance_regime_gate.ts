// =============================================================================
// REJİM KAPISI BEKÇİSİ — ticaret paketinin HER ucu `requireFinanceEnabled`den
// geçiyor mu?
//
// NEDEN VAR: Ticaret paketinin (ön muhasebe + iplik + fiyat + alış siparişi)
// tek ve en önemli sözleşmesi **FABRİKA SIFIR-FARK**tır: `finance.enabled`
// KAPALI bir kurulumda bu kavramların hiçbiri var olmamalı. Bunu iki ayrı kapı
// sağlar ve İKİSİ DE gereklidir:
//
//   • REJİM  (`requireFinanceEnabled`) → "bu KURULUM bu modülü kullanıyor mu"
//   • İZİN   (`requirePermission`)     → "bu KİŞİ bunu yapabilir mi"
//
// İzin kapısı TEK BAŞINA YETMEZ ve sebebi somut: `ADMIN_FULL` şablonu tanımı
// gereği HER izni taşır. Yani rejim kapısı olmayan bir ticaret ucu, fabrikadaki
// admin'e cari deftere / çek portföyüne / iplik stoğuna yazma yolu açardı —
// menüde hiçbir şey görünmese bile, çünkü adres bilmek yeterlidir.
//
// ÖLÇÜM — kapsam TÜRETİLİR, elle listelenmez:
//   ① Ticaret-özel Prisma modellerine (`cheque`, `cariTransaction`, `yarnStock`…)
//      dokunan servis dosyaları AST ile bulunur.
//   ② Bu servisleri (transitif) import eden rota dosyaları bulunur.
//   ③ Her biri için "rejim kapısı var mı" sorulur — kapı dosyanın KENDİSİNDE
//      olabilir ya da onu MOUNT EDEN üst router'dan MİRAS alınabilir
//      (`finance-allocation.routes` → `finance.routes` emsali).
//
// Elle liste tutulsaydı, yeni bir ticaret router'ı eklendiği gün kapsam dışında
// kalırdı ve bekçi "ihlal yok" derdi — yani tam da korkulan anda susardı.
//
// ⚠️ TARAMA TS AST İLE, REGEX DEĞİL. Bu dosya yazılırken düz metin araması
// `reports.routes.ts`i "kapılı" saydı — çünkü orada `requireFinanceEnabled`
// yalnız bir AÇIKLAMA SATIRINDA geçiyor. Regex bekçi, kapısı olmayan bir
// router'ı kapılı ilan ederdi: yanlış YEŞİL, yani en tehlikeli hata.
//
// Salt-okunur: DB'ye dokunmaz, boş CI veritabanında da tam koşar.
// Koşum: npx tsx scripts/test_finance_regime_gate.ts
//
// ⚠️ 2026-09-02 — TARAYICI `scripts/lib/regime-gate-scan.ts`E TAŞINDI. Bu dosya
// artık YALNIZ ön muhasebe için parametre veriyor (model seti + kapı adı +
// muaf listesi); AST mantığı dört modül bekçisiyle ORTAK. Kopyalanmadı çünkü
// kopya bekçi, bekçilerin en kötü cinsidir: biri düzeltilir, diğerleri eski
// mantıkla yeşil kalır. DAVRANIŞ BİREBİR KORUNDU — kontrol adları, eşikler ve
// çıktı satırları taşımadan önceki hâliyle aynıdır (ölçüm: taşımadan önce ve
// sonra "6 geçti, 0 başarısız" + aynı §1b listesi).
//
// ⭐ NEGATİF SONDA (2026-09-06, ölçüldü): `finance.routes.ts`teki
//    `router.use(verifyToken, requireFinanceEnabled)` satırı silindi → §2 KIRMIZI
//    ve KAPISIZ router'ları ADIYLA saydı (finance.routes + finance-allocation.routes).
//    Geri konunca 6/6 yeşil. Bekçi "modül kapalıyken uç açık kalıyor" sınıfını yakalıyor.
// =============================================================================
import * as fs from "node:fs";
import * as path from "node:path";
import { rejimTaramasiKur } from "./lib/regime-gate-scan";

let pass = 0,
  fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${extra ? " — " + extra : ""}`);
  } else {
    fail++;
    console.log(`❌ ${label}${extra ? " — " + extra : ""}`);
  }
}

const KOK = path.resolve(__dirname, "..");
const SRC = path.join(KOK, "src");

/**
 * TİCARET-ÖZEL Prisma model erişimcileri.
 *
 * ⚠️ Bu listeye bir model eklemeden önce sor: "fabrika kurulumunda bu tabloya
 * satır yazılması MEŞRU mu?" Meşruysa liste dışıdır. `invoice`/`payment` burada
 * çünkü ön muhasebe fabrikada KAPALI; `roll`/`order` burada DEĞİL çünkü onlar
 * üretim tarafının ana tabloları.
 */
const TICARET_MODELLERI = new Set([
  // Ön muhasebe çekirdeği
  "cariAccount",
  "cariBalance",
  "cariTransaction",
  "invoice",
  "invoiceLine",
  "payment",
  "cashBox",
  "bankAccount",
  "cashTransaction",
  "exchangeRate",
  // Paket C
  "cheque",
  "chequeEvent",
  "paymentAllocation",
  "cariPeriodClose",
  // Resmi ön muhasebe belgeleri (J2 #18). ⚠️ Bunlar OLMASA da kapsam bugün
  // türetiliyor (servisler `cariTransaction`/`cheque` okuyor) — listede
  // durmalarının sebebi İLERİSİ: yalnız bu tablolara dokunan bir servis/router
  // yazıldığı gün kapsam dışında kalmasın.
  "reconciliationLetter",
  "chequeDeliveryNote",
  "chequeDeliveryNoteItem",
  // H7 (2026-10-29): hizmet işi ↔ fatura bağı — fatura tx'inin ikizi, yazarı yalnız fatura yolu.
  "serviceBillingLink",
  // ⚠️ 2026-09-02 — YEDİ MODEL BU SETTEN ÇIKTI, SİLİNMEDİ: `stockCount`,
  // `stockCountLine`, `itemPrice`, `purchaseOrder`, `purchaseOrderLine` artık
  // TİCARET modülünün (`ticaret.enabled` / `requireTicaretEnabled`), `yarnStock`
  // ve `yarnMovement` ise İPLİK modülünün (`iplik.enabled` /
  // `requireIplikEnabled`) kapsamındadır ve kendi bekçilerinde ölçülürler.
  // Burada bırakılsalardı bu bekçi o router'larda `requireFinanceEnabled`
  // arar ve KAPISIZ ilan ederdi — oysa kapıları var, yalnız adı değişti.
  // Bu dosya bundan sonra YALNIZ ön muhasebe defterini (cari · fatura ·
  // tahsilat · kasa/banka · çek) sorar.
]);

// -----------------------------------------------------------------------------
// MUAF LİSTESİ — gerekçeli, iki yönlü denetlenir
// -----------------------------------------------------------------------------
// ⚠️ 2026-09-02 — ÜÇ MUAF BU LİSTEDEN ÇIKTI (demo · boss · inventory) çünkü
// tek bağları `purchaseOrder`dı ve o model artık TİCARET setinde. Burada
// kalsalardı §3b "gereksiz muaf" der ve kırmızı verirdi. SİLİNMEDİLER,
// TAŞINDILAR: üçü de `test_ticaret_regime_gate.ts`in muaf listesinde AYNI
// gerekçelerle duruyor (`InventoryService` üzerinden geçişli dokunuş orada da
// aynen sürüyor). Metinleri geçici olarak burada YORUM hâlinde bekletiliyordu;
// ticaret bekçisi yazılıp doğrulandığı için kopya 2026-09-03'te silindi —
// aynı gerekçenin iki yerde yaşaması, bir gün ayrışıp "hangisi güncel"
// sorusunu doğuracak bir borçtu.

const MUAF: ReadonlyArray<{ dosya: string; neden: string }> = [
  {
    dosya: "routes/patron-rapor.routes.ts",
    neden:
      "PATRON RAPORU (V5a, 2026-11-13). Router finans tablosuna YAZMAZ; dokunuş bulut uzaktan hesap boğazının " +
      "(`cloud-sync/report-requests.ts`) koşucu zinciridir (çek vadesi v1 koşucusu). Kapı RAPOR BAŞINADIR: finans raporu " +
      "(`finance/alacaklar`) `remoteReportAvailability` → `module: finance.enabled` ile 403 MODULE_DISABLED (lisans kapattıysa LICENSE_MODULE); router kapısı bütün " +
      "patron raporlarını kapatırdı (`test_patron_rapor` §5f modül kapısını ölçer).",
  },
  {
    dosya: "routes/service-item.routes.ts",
    neden:
      "HİZMET KARTI (çekirdek, 2026-11-07 service_items ayrımı). Finans dokunuşu SALT-OKUMADIR: Pasif'e geçiş kapısı ve " +
      "yaşam döngüsü önizlemesi (`service-item-lifecycle.helper`) karta bağlı TASLAK fatura satırını canlı referans olarak SAYAR. " +
      "Ön muhasebe kapalı kurulumda `invoice_lines` boştur, sayı 0 döner; router fatura tablosuna yazmaz (`item.routes` emsali).",
  },
  {
    dosya: "routes/item.routes.ts",
    neden:
      "ÜRÜN KARTI (çekirdek). Finans dokunuşu SALT-OKUMA ve GEÇİŞLİDİR: hizmet id'siyle gelen eski istemci çağrısı " +
      "`legacy-service-item.helper` üzerinden hizmet kartı yaşam döngüsüne yönlenir, o da taslak fatura satırını canlı referans olarak SAYAR. " +
      "Ön muhasebe kapalıyken tablo boştur, sayı 0; router fatura tablosuna yazmaz.",
  },
  {
    dosya: "routes/demo.routes.ts",
    neden:
      "DEMO verisi (yalnız demo kipinde) — finans dokunuşu SALT-OKUMADIR ve geçişlidir (H10, 2026-10-29): " +
      "`demo.service` → `helpers/property-revoke.helper` (`applyRollFlagSetTx`) → `helpers/service-billing-gate.helper` " +
      "(`assertFlagWorkNotBilledTx`: faturalı bayrak işinin özelliği geri alınamaz, 409 SERVICE_ALREADY_BILLED). " +
      "Kapı yalnız `serviceBillingLink.findFirst` okur, hiçbir finans tablosuna yazmaz; ön muhasebe kapalı kurulumda " +
      "tablo boştur ve sorgu 0 satır döner. Router'a `requireFinanceEnabled` koymak demo kurulumunu finansa bağlardı.",
  },
  {
    dosya: "routes/shipping.routes.ts",
    neden:
      "SEVKİYAT fabrikanın ana akışıdır → rejim kapısı KONULAMAZ. `serviceBillingLink` izi tek daldan gelir (H7, 2026-10-29): " +
      "`shipping.service` → `helpers/service-billing-gate.helper` (`listShipmentServiceBilledDocNos`) sevk geri alma önizlemesinde " +
      "ve kapısında 'bu sevkin hizmet işi faturalı mı' sorusunu SALT-OKUMA sorar. Bağ yazan tek yol fatura tx'idir " +
      "(`service-billing.helper`, kanca `await import` ile yüklenir, kapılı fatura yolu); ön muhasebe kapalı kurulumda tablo boştur, " +
      "sorgu 0 satır döner, davranış bayt-bayt aynı. Yazma yüzeyi sıfır (`return.routes` emsali). " +
      "D4-I2 (2026-10-30): sevk risk kapısı (`helpers/risk-exposure.helper`) `cariAccount` + `cari_balances`ı SALT-OKUMA sorar (`order.routes` emsali).",
  },
  {
    dosya: "routes/consignment-dispatch.routes.ts",
    neden:
      "EMANET ÇIKIŞ belgesi emanet modülünün akışıdır (finansa bağlı değil) → rejim kapısı KONULAMAZ. `serviceBillingLink` izi tek " +
      "daldan gelir (F5, 2026-11-08): iptal, levent sarım bağlarını okur (DRAFT dışı faturalı bağ 409) ve DRAFT bağları " +
      "`helpers/service-winding-link.helper` (`revokeWindingLinksForConsignmentTx`, F4 ile TEK yol) ile yalnız DAMGALAR (revokedAt). Yeni bağ, fatura ya da " +
      "cari satırı yazmaz; ön muhasebe kapalı kurulumda tablo boştur, okuma 0 satır, damga 0 satır (`tambur.routes` emsali).",
  },
  {
    dosya: "routes/reports/production.routes.ts",
    neden:
      "ÜRETİM RAPORLARI fabrikanın ana yüzeyidir → rejim kapısı KONULAMAZ. `serviceBillingLink` izi tek daldan gelir (F9, 2026-11-08): " +
      "`helpers/roll-movement.helper` (`revokeRollMovements`/`reopenClosedMovementsTx`) → `helpers/service-billing-gate.helper` " +
      "(`assertMovementWorksNotBilledTx`: faturalı ADIM işinin hareketi geri alınamaz, 409) — 'bu hareketin adım işi faturalı mı' sorusunu " +
      "SALT-OKUMA sorar. Ön muhasebe kapalı kurulumda tablo boştur, sorgu 0 satır döner; router hiçbir ticaret tablosuna yazmaz (`tambur.routes` emsali).",
  },
  {
    dosya: "routes/tambur.routes.ts",
    neden:
      "TAMBUR üretimin ana akışıdır → rejim kapısı KONULAMAZ. `serviceBillingLink` izi tek daldan gelir (D4-B2, 2026-10-30): " +
      "`tambur-meter-correct.service` → `helpers/service-billing-gate.helper` (`findActiveBillingTx`) kesim metresi düzeltmesinde " +
      "'bu okuma faturalı mı' sorusunu SALT-OKUMA sorar (faturalıysa 409). Ön muhasebe kapalı kurulumda tablo boştur, sorgu 0 satır " +
      "döner; router hiçbir ticaret tablosuna yazmaz (`shipping.routes` emsali).",
  },
  {
    dosya: "routes/order.routes.ts",
    neden:
      "SİPARİŞ fabrikanın ana akışıdır → rejim kapısı KONULAMAZ. `cariAccount` izi tek daldan gelir (D4-I2, 2026-10-30): " +
      "`order.service` → `helpers/risk-exposure.helper` (`assertCustomerRiskLimitTx`) yeni iş kabulünde 'carinin riski limiti aşıyor mu' " +
      "sorusunu SALT-OKUMA sorar (`finance.riskLimitBlock.intake` varsayılan kapalı → kapalıyken tek ayar okuması). Ön muhasebe " +
      "kapalı kurulumda `cari_balances` boştur, risk 0 döner, hiçbir sipariş kesilmez; router hiçbir ticaret tablosuna yazmaz.",
  },
  {
    dosya: "routes/operations-center.routes.ts",
    neden:
      "OPERASYON MERKEZİ sipariş akışının SALT-OKUMA izleme ekranıdır (2026-12-11) → rejim kapısı KONULAMAZ (ön muhasebe kapalı " +
      "kurulumda da açık). `cariAccount` izi sipariş servis ağacından gelir (kalem sevkiyatı + serbest depo motoru `order/*`; " +
      "`order.routes` emsali); router YALNIZ GET'tir, hiçbir ticaret tablosuna yazmaz.",
  },
  {
    dosya: "routes/master-data-merge.routes.ts",
    neden:
      "MÜKERRER ANA VERİ birleştirmesi müşteri kartının çekirdek akışıdır → rejim kapısı KONULAMAZ (ön muhasebe kapalı fabrikada da kart " +
      "birleşir). `cariAccount` izi tek daldan gelir (PR #417, 2026-11-01): `master-data-merge.service` → " +
      "`helpers/merge-keep-on-source.helper` (`mergeFollowUps`) mezar taşında kalan hesabın bakiyesini panel takibi için SALT-OKUMA " +
      "sorar; kapanış yazıcısı rejim kapılı cari birleştirme ucudur. Ön muhasebe kapalı kurulumda tablo boştur, takip listesi boş döner.",
  },
  {
    dosya: "routes/gelen-belge.routes.ts",
    neden:
      "GELEN BELGE (emanet mal kabulü) hizmet fabrikasının ana akışıdır → rejim kapısı KONULAMAZ. `cariAccount` izi tek daldan gelir " +
      "(D4-I2, 2026-10-30): `gelen-belge-onay.service` precheck → `helpers/risk-exposure.helper` (`assertCustomerRiskLimitTx`) onayda risk " +
      "limitini SALT-OKUMA sorar (`finance.riskLimitBlock.intake` varsayılan kapalı). Ön muhasebe kapalı kurulumda `cari_balances` boştur, " +
      "risk 0 döner; router hiçbir ticaret tablosuna yazmaz (`order.routes` emsali).",
  },
  {
    dosya: "routes/customer.routes.ts",
    neden:
      "CARİ KART (çekirdek, her kurulumda). Finans dokunuşu SALT-OKUMADIR: cari kart arşiv kapısı (URUN-YASAM-DONGUSU.md §6) sıfırdan farklı cari bakiyeyi canlı referans olarak SAYAR (cari.service'teki bakiye kapısının kart ikizi). Ön muhasebe kapalı kurulumda `cari_balances` boştur, sayı 0 döner; router satır yazmaz. Kapı takılsaydı müşteri kartı ön muhasebesiz fabrikada yönetilemezdi.",
  },
  {
    dosya: "routes/cost.routes.ts",
    neden:
      "MALİYET kendi rejim kapısını taşır (`requireMaliyetEnabled`), ön muhasebeye bağlanamaz. `invoice` izi tek daldan gelir " +
      "(SY-E2, 2026-11-01): `dispatch-finishing-check.service` fason sevk kg kontrolünde bağlı ALIŞ faturasını SALT-OKUMA sorar ve " +
      "bu okuma uç İÇİNDE finans kapılıdır: yalnız `finance:read` izni ∧ `readFinanceEnabled()` doğruysa sorgu atılır, aksi hâlde " +
      "`invoice` null (`test_fason_kg_kontrol` §4f/§4g ölçer). Router hiçbir ticaret tablosuna yazmaz (`return.routes` emsali).",
  },
  {
    dosya: "routes/station-capability.routes.ts",
    neden:
      "İSTASYON YETENEĞİ üretimin çekirdeğidir (`requireProductionEnabled`) → rejim kapısı KONULAMAZ. `cariAccount` izi tek daldan gelir " +
      "(K22, 2026-11-03): `default-targets` → `helpers/station-default-targets.helper` → `kursun-customer-default.service` müşterinin " +
      "varsayılan kurşun gramajını SALT-OKUMA sorar ve okuma uç İÇİNDE finans kapılıdır (`readFinanceEnabled()` yanlışsa sorgu atılmaz, " +
      "istasyon varsayılanına düşer). Router hiçbir ticaret tablosuna yazmaz (`cost.routes` emsali).",
  },
  {
    dosya: "routes/scan-route.routes.ts",
    neden:
      "OKUTMAYLA ROTA üretimin çekirdeğidir (`requireProductionEnabled`) → rejim kapısı KONULAMAZ. `cariAccount` izi tek daldan gelir " +
      "(K29, 2026-11-03): `workorder-scan-route.service` → `helpers/station-default-targets.helper` → `kursun-customer-default.service` " +
      "eklenen adımın varsayılan hedefini SALT-OKUMA sorar ve okuma uç İÇİNDE finans kapılıdır (`station-capability.routes` emsali). " +
      "Router hiçbir ticaret tablosuna yazmaz.",
  },
  {
    dosya: "routes/e-irsaliye.routes.ts",
    neden:
      "E-İRSALİYE sevkin belge yüzüdür, ön muhasebeye bağlanamaz → rejim kapısı KONULAMAZ. `cariAccount` izi tek daldan gelir: " +
      "`e-irsaliye.service` `export { generate } from \"./e-irsaliye-generate.helper\"` → `helpers/finance.helper` " +
      "(`findCariAccountForCardTx`) alıcının vergi dairesini SALT-OKUMA sorar; hesap yoksa `taxOffice` null düşer. Router hiçbir ticaret " +
      "tablosuna yazmaz. Kenar 2026-11-08'e dek görünmüyordu: tarayıcı `export … from` yeniden dışa aktarımını izlemiyordu.",
  },
  {
    dosya: "routes/return.routes.ts",
    neden:
      "İade FABRİKANIN ana akışıdır (mobil iade ekranı + RollReturn) → rejim kapısı KONULAMAZ. " +
      "invoice izi tek daldan gelir (H8, 2026-08-14): `attachReturnInvoices` sayfadaki iade " +
      "gruplarına faturalanmışlık bilgisini SALT-OKUMA tek sorguyla ekler (panelin 'Satış İade " +
      "Faturası' düğmesi alana bakar). Fabrikada `returnGroupId`li fatura VAR OLAMAZ (fatura " +
      "yazan tüm uçlar rejim kapılı) → sorgu 0 satır döner, alan null kalır, davranış bayt-bayt " +
      "aynı. Yazma yüzeyi sıfır: dal hiçbir ticaret tablosuna INSERT/UPDATE üretmez. Bu muaf " +
      "2026-08-14 gecesi J1 dikişinde eklendi — kenar H8'den beri vardı ve o günkü taramada " +
      "gözden kaçmıştı (shipping.service'in statik invoice importu kaldırılınca tek başına " +
      "görünür oldu).",
  },
  // ⚠️ `routes/goods-receipt.routes.ts` MUAFI 2026-09-02'de KALDIRILDI ve bu bir
  // gerekçe değişikliğidir, temizlik değil. Eski metin "Mal kabul FABRİKADA DA
  // kullanılır → rejim kapısı KONULAMAZ" diyordu; dosyanın KENDİ başlığı ise
  // tersini söylüyor ("üretici fabrikada kullanılmaz — mal KK1'den ham girer")
  // ve ölçüm başlığı doğruladı (fabrikada bu uçlara istek yok, izinler hiçbir
  // rol şablonunda tanımlı değil). Mal kabul artık `requireTicaretEnabled`
  // taşıyor; pozitif beklenti ticaret bekçisinde ADLA yazılıdır (model
  // türetmesiyle DEĞİL: `goodsReceipt`i model setine koymak `InventoryService`
  // üzerinden 13 router'ı kapsama alıp muaf listesini 9'a çıkarıyordu).
  {
    dosya: "routes/goods-receipt.routes.ts",
    neden:
      "MAL KABUL — GEREKÇE 2026-09-02'de DEĞİŞTİ (muaf kaldırılıp yeniden yazıldı). " +
      "Eski gerekçe 'fabrikada da kullanılır, kapı KONULAMAZ' idi ve YANLIŞTI: router " +
      "artık `router.use(verifyToken, requireTicaretEnabled)` taşıyor, yani KAPISIZ DEĞİL. " +
      "Burada muaf olmasının sebebi kapısızlık değil, FİNANS modeline dokunuşunun SALT-OKUMA " +
      "olması: tek iz `invoice.findFirst` — fiş iptalinde 'bu fişten kesilmiş canlı fatura " +
      "var mı' kontrolü (`return.routes` ile aynı sınıf). Hiçbir finans tablosuna " +
      "INSERT/UPDATE üretmez; ön muhasebe kapalıyken sorgu 0 satır döner. " +
      "⚠️ Bu bekçi `kapiliMi`yi BİLEREK yalnız `requireFinanceEnabled`e bakacak şekilde " +
      "tutuyor (yüklem bir ad KÜMESİNE genelleştirilirse bu satır §3b'de 'gereksiz' olur ve " +
      "SİLİNMELİDİR — o gün ölçüm zaten 'kapılı' diyecektir). Mal kabulün kapısı ADLA, " +
      "ticaret bekçisinde pozitif kontrol olarak ölçülür.",
  },
  {
    dosya: "routes/subcontractor.routes.ts",
    neden:
      "FASON KABUL İPTALİ (çekirdek, F6 inceleme 2026-11-08). Finans dokunuşu SALT-OKUMADIR: kabul iptali ve önizlemesi " +
      "(`subcontractor/receipt-cancel` → SubcontractorService) kabulün iptal edilmemiş alış faturasını ENGEL olarak SORAR (409 " +
      "`SUBCONTRACTOR_RECEIPT_INVOICED`). Ön muhasebe kapalıyken `invoices` boştur, engel doğmaz; router fatura tablosuna yazmaz.",
  },
  {
    dosya: "routes/subcontractor-weaving.routes.ts",
    neden:
      "FASON KABUL İPTALİ (çekirdek, F6 inceleme 2026-11-08). Finans dokunuşu SALT-OKUMADIR: kabul iptali ve önizlemesi " +
      "(`subcontractor/receipt-cancel` → SubcontractorService) kabulün iptal edilmemiş alış faturasını ENGEL olarak SORAR (409 " +
      "`SUBCONTRACTOR_RECEIPT_INVOICED`). Ön muhasebe kapalıyken `invoices` boştur, engel doğmaz; router fatura tablosuna yazmaz.",
  },
  {
    dosya: "routes/reports/dokuma.report.routes.ts",
    neden:
      "DEVERECİ KARNESİ (devere-levent S2, 2026-11-22). Finans dokunuşu GEÇİŞLİDİR: karne servisi teslim süresi/termin/kapanış " +
      "tek kaynaklarını `warping-order/*` ailesinden (`lead-time`, `delays`, `settle-record`) okur; tarama aileyi tek düğüm saydığı için " +
      "aynı ailedeki ücret faturası dosyasına ulaşır. Router hiçbir finans tablosuna yazmaz ne okur; dokuma raporlarını ön muhasebeye " +
      "bağlamak bütün dokuma raporlarını finanssız kurulumda kapatırdı.",
  },
  {
    dosya: "routes/warping-order.routes.ts",
    neden:
      "FASON DEVERE SİPARİŞİ (D4b-1, 2026-11-17). Finans dokunuşu GEÇİŞLİ ve YANILTICIDIR: sevk belge numarası " +
      "`subcontractor/shared` (`nextSubcontractorDocNoTx`) üzerinden alınır, o dosya `receipt-cancel`i yalnız TİP için import eder. " +
      "Router fatura tablosuna ne yazar ne okur; kapı konulamaz (devere fasonu ön muhasebe olmadan meşrudur).",
  },
  {
    dosya: "routes/warping-order-yarn.routes.ts",
    neden:
      "FASON DEVERE İADE/AKTARMA alt router'ı (D4b-2, 2026-11-18; `warping-order.routes.ts` içine mount). Finans dokunuşu " +
      "GEÇİŞLİDİR: aktarma kapıları `warping-order/dispatch` (lot kuralı/tek sahip yüklemleri) üzerinden `subcontractor/shared`a " +
      "uzanır, o da `receipt-cancel`i yalnız TİP için import eder. Router fatura tablosuna ne yazar ne okur.",
  },
  {
    dosya: "routes/workorder.routes.ts",
    neden:
      "FASON KABUL İPTALİ (çekirdek, F6 inceleme 2026-11-08). Finans dokunuşu SALT-OKUMADIR: kabul iptali ve önizlemesi " +
      "(`subcontractor/receipt-cancel` → SubcontractorService) kabulün iptal edilmemiş alış faturasını ENGEL olarak SORAR (409 " +
      "`SUBCONTRACTOR_RECEIPT_INVOICED`). Ön muhasebe kapalıyken `invoices` boştur, engel doğmaz; router fatura tablosuna yazmaz.",
  },
  {
    dosya: "routes/production-plan.routes.ts",
    neden:
      "ANA İŞ EMRİ (çekirdek, 2026-12-11). Finans dokunuşu GEÇİŞLİDİR: terbiye aşaması iş emri çekirdeğini " +
      "(`workorder.service` ailesi, `workorder.routes.ts` ile aynı zincir) çağırır; plan yalnız PLANNED belge doğurur ve " +
      "başlamamış belgeyi iptal eder — fatura/cari tablosuna YAZMAZ. Kapı aşama başına serviste (modül + izin).",
  },
  {
    dosya: "routes/production-proposal.routes.ts",
    neden:
      "FASON KABUL İPTALİ (çekirdek, F6 inceleme 2026-11-08). Finans dokunuşu SALT-OKUMADIR: kabul iptali ve önizlemesi " +
      "(`subcontractor/receipt-cancel` → SubcontractorService) kabulün iptal edilmemiş alış faturasını ENGEL olarak SORAR (409 " +
      "`SUBCONTRACTOR_RECEIPT_INVOICED`). Ön muhasebe kapalıyken `invoices` boştur, engel doğmaz; router fatura tablosuna yazmaz.",
  },
  {
    dosya: "routes/dashboard.routes.ts",
    neden:
      "AÇILIŞ PANOSU (çekirdek, pano kutu mimarisi 2026-11). Router SALT-OKUMADIR (CUD yok). Tahsilat ve nakit akışı kutuları kasa/banka hareketini OKUR (pano-kutu-satis.ts:43), yalnız `nakit` kapısı açıkken (pano-kutu-katalog.ts:50,66). " +
      "Kapı KUTU düzeyinde sunucudadır: `nakit` = report:finance izni + financeEnabled (pano-kaynak.ts:85); kapalı modülde kutu katalogda yoktur, veri ucu `null` döner " +
      "(pano-kutular.service.ts:50). Router kapısı KONULAMAZ: pano her kurulumun açılış ekranıdır, modülden bağımsızdır.",
  },
  {
    dosya: "routes/patron-pano.routes.ts",
    neden:
      "PATRON PANOSU (2026-11-14). Router SALT-OKUMADIR ve açılış panosu kutu servisini (`pano-kutular.service`) AYNEN sarar; finans dokunuşu " +
      "`routes/dashboard.routes.ts` muafıyla aynı kutu zinciridir (nakit/tahsilat kutuları yalnız `nakit` kapısı açıkken). Kapı KUTU düzeyinde sunucudadır; " +
      "router kapısı patronun bütün panosunu kapatırdı (`test_patron_pano_ucu` §1b veri kaynağını ölçer).",
  },
  {
    dosya: "routes/customer-period-summary.routes.ts",
    neden:
      "MÜŞTERİ DÖNEM ÖZETİ (cari-be madde 3, 2026-11-12). Router SALT-OKUMADIR (CUD yok); finans dokunuşu yalnız GEÇİŞLİ importtur: kapı tek kaynağı " +
      "`panoGates` (pano-kaynak.ts) pano kutularının kaynak grafını taşır. Uç kasa/banka ya da cari tablosu OKUMAZ: brüt sevk (`_shipped`), ciro (sevk günü fiyatı, " +
      "`collectMoneyRows`) ve sipariş karnesi üretim çekirdeğidir. Router kapısı KONULAMAZ: sevk/sipariş kartları ön muhasebe kapalı kurulumda da görünür.",
  },
  {
    dosya: "routes/workorder-finish.routes.ts",
    neden:
      "İŞ EMRİNİ BİTİR sihirbazı (çekirdek, `workorder.routes.ts` içine mount, 2026-12-07). Finans dokunuşu GEÇİŞLİDİR: fason kalanı içeri alma " +
      "`SubcontractorService` cephesinden geçer, cephe `subcontractor/receipt-cancel`i import eder (kabulün alış faturasını ENGEL olarak SORAR). " +
      "Bitir akışı fatura tablosuna ne yazar ne okur; router kapısı KONULAMAZ: üretim kapanışı ön muhasebe kapalı kurulumda da çalışır.",
  },
];

// ⚠️ AST yardımcıları (`oku` · `yerelImportlar` · `mountEdilenler` ·
// `ticaretModeliKullaniyor` · `ticaretDokunuyorTransitif` · `rejimKapisiVar` ·
// `tumRouterlar`) 2026-09-02'de `scripts/lib/regime-gate-scan.ts`e taşındı.
// Buradaki tek fark PARAMETRELERDİR: model seti yukarıda, kapı adı aşağıda.

async function main(): Promise<void> {
  console.log("=== REJİM KAPISI BEKÇİSİ (fabrika sıfır-fark) ===\n");

  // ⚠️ `kapiAdlari` BİLEREK TEK ELEMANLI: mal kabul muafının gerekçesi bu
  // daralığa dayanıyor (aşağıdaki `goods-receipt` satırının uyarısına bak).
  const tarama = rejimTaramasiKur({
    src: SRC,
    modeller: TICARET_MODELLERI,
    kapiAdlari: ["requireFinanceEnabled"],
  });
  const routerlar = tarama.routerlar;
  const kapiliMi = tarama.kapiliMi;
  const ticaretDokunuyorTransitif = tarama.modelDokunusu;
  const ticaretRouterlari = tarama.ilgiliRouterlar();

  // ── §1 KÖRLÜK ZEMİNİ ──────────────────────────────────────────────────────
  // Türetme boşa düşerse ("hiç ticaret router'ı bulunamadı") sonuç "ihlal yok"
  // ile AYNI yeşile çıkardı — model adları değişir ya da tarayıcı kırılırsa.
  check("§1a Körlük zemini: router dosyaları tarandı", routerlar.length >= 40, `router=${routerlar.length}`);
  check(
    "§1b Körlük zemini: ticaret-özel router'lar TÜRETİLEBİLDİ",
    ticaretRouterlari.length >= 5,
    `bulunan=${ticaretRouterlari.length} → ${ticaretRouterlari.map((x) => path.basename(x.f)).join(", ")}`,
  );

  // ── §2 ⭐ ASIL KONTROL ────────────────────────────────────────────────────
  const muafSet = new Set(MUAF.map((m) => path.join(SRC, m.dosya)));
  const kapisiz = ticaretRouterlari.filter((x) => !muafSet.has(x.f) && !kapiliMi(x.f));
  check(
    "§2 ⭐ Ticaret modeline dokunan HER router rejim kapısı taşıyor",
    kapisiz.length === 0,
    kapisiz.length === 0
      ? `${ticaretRouterlari.length - muafSet.size} router kapılı`
      : `KAPISIZ: ${kapisiz.map((x) => `${path.relative(SRC, x.f)} (→ ${x.model})`).join(", ")} — ` +
        `router'a \`router.use(verifyToken, requireFinanceEnabled)\` ekle ya da rejim kapısı ` +
        `taşıyan bir üst router'ın İÇİNE mount et`,
  );

  // ── §3 MUAF LİSTESİ BAYATLIK DENETİMİ (iki yönlü) ─────────────────────────
  const olu = MUAF.filter((m) => !fs.existsSync(path.join(SRC, m.dosya)));
  check("§3a Muaf listesinde ölü satır yok", olu.length === 0, olu.map((m) => m.dosya).join(", "));
  const gereksiz = MUAF.filter((m) => {
    const f = path.join(SRC, m.dosya);
    return fs.existsSync(f) && (kapiliMi(f) || ticaretDokunuyorTransitif(f) === null);
  });
  check(
    "§3b Muaf listesinde gereksiz satır yok (artık kapılı ya da ticarete dokunmuyor)",
    gereksiz.length === 0,
    gereksiz.map((m) => m.dosya).join(", "),
  );
  const gerekcesiz = MUAF.filter((m) => !m.neden || m.neden.trim().length < 20);
  check("§3c Her muafın GEREKÇESİ yazılı", gerekcesiz.length === 0, gerekcesiz.map((m) => m.dosya).join(", "));
  for (const m of MUAF) console.log(`   ℹ️  muaf: ${m.dosya} — ${m.neden}`);

  // ── §4 ÇEKİRDEK KAPI HELPER'LARI FİNANS GRAFINA BAĞLANMAZ ────────────────────
  // Cari kilidi kapısı (D4-I1) kapısız çekirdek boğazlardan (gelen belge, sipariş, sevk) çağrılır. Helper ticaret
  // modeline (transitif) dokunursa o router'ların hepsi §2'de kapısız sayılır ya da muaf yağmuruna döner.
  // ⭐ NEGATİF SONDA (2026-10-30): helper'a `import "../cari.service"` eklendi → §4 ❌ (→ cariAccount); geri alınınca yeşil.
  const CEKIRDEK_KAPI_HELPERLARI = ["services/helpers/cari-hold.helper.ts", "services/helpers/cari-card-where.helper.ts"];
  for (const rel of CEKIRDEK_KAPI_HELPERLARI) {
    const f = path.join(SRC, rel);
    const var_ = fs.existsSync(f);
    const dokunus = var_ ? ticaretDokunuyorTransitif(f) : "dosya yok";
    check(`§4 ${rel} ticaret modeline (transitif) dokunmuyor`, var_ && dokunus === null, dokunus ? `→ ${dokunus}` : "temiz");
  }

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  if (fail > 0) {
    console.log(
      "\nDÜŞTÜYSE: kapısız bir ticaret ucu, FABRİKADAKİ ADMİN'e (ADMIN_FULL tanımı\n" +
        "gereği her izni taşır) cari deftere / çek portföyüne / iplik stoğuna yazma\n" +
        "yolu açar — menüde hiçbir şey görünmese bile, çünkü adres bilmek yeterlidir.\n" +
        "Doğru tepki muaf listesine satır eklemek DEĞİL, kapıyı takmaktır.",
    );
  }
  process.exitCode = fail > 0 ? 1 : 0;
}

void main();
