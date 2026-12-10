// =============================================================================
// TİCARET REJİM KAPISI BEKÇİSİ — `ticaret.enabled` kapalıyken alış siparişi /
// mal kabul / fiyat listesi / stok sayımı ULAŞILAMAZ mı?
// =============================================================================
// NEDEN AYRI BİR DOSYA: 2026-09-02'ye kadar bu dört yüzey ön muhasebenin
// (`finance.enabled`) arkasındaydı ve `test_finance_regime_gate` onları
// ölçüyordu. Modül anahtarları ayrılınca beş model (stockCount ·
// stockCountLine · itemPrice · purchaseOrder · purchaseOrderLine) TİCARET
// modülüne geçti; finans bekçisinde bırakılsalardı o bekçi bu router'larda
// `requireFinanceEnabled` arar ve "KAPISIZ" ilan ederdi — oysa kapıları var,
// yalnız ADI değişti.
//
// İZİN KAPISI TEK BAŞINA YETMEZ: `ADMIN_FULL` tanımı gereği HER izni taşır.
// Rejim kapısı olmayan bir ticaret ucu, fabrikadaki admin'e alış siparişi
// açma / fiyat kartı yazma yolu bırakırdı — menüde hiçbir şey görünmese bile,
// çünkü adres bilmek yeterlidir.
//
// KAPSAM TÜRETİLİR (elle listelenmez): ticaret-özel Prisma modellerine dokunan
// servisler AST ile bulunur, onları transitif import eden router'lar süzülür.
// Tarayıcı ORTAK: `scripts/lib/regime-gate-scan.ts`.
//
// ⚠️ MAL KABUL MODEL TÜRETMESİYLE DEĞİL, ADLA KİLİTLİ (§4). Ölçüldü
// (2026-09-02): `goodsReceipt` modelini sete koymak `InventoryService`
// üzerinden 13 router'ı kapsama alır ve muaf listesini 4'ten 9'a çıkarır —
// yani kapsamı genişletmek koruma DEĞİL gürültü üretirdi. Mal kabulün kapısı
// bu yüzden pozitif bir ad kontrolüyle ölçülür.
//
// Salt-okunur: DB'ye dokunmaz, HTTP atmaz — boş CI veritabanında da tam koşar.
// Koşum: npx tsx scripts/test_ticaret_regime_gate.ts
//
// NEGATİF SONDALAR — hepsi 2026-09-02'de koşuldu (çıkış kodu ölçüldü,
// `git checkout -- <dosya>` ile geri alındı):
//   ① kapı satırı silinirse (stok sayımı):
//      sed -i '' 's/^router.use(verifyToken, requireTicaretEnabled);//' \
//        src/routes/stock-count.routes.ts                      → SONDA-1
//   ② mal kabulün kapısı silinirse (§4 pozitif ad kontrolü):
//      sed -i '' 's/^router.use(verifyToken, requireTicaretEnabled);//' \
//        src/routes/goods-receipt.routes.ts                    → SONDA-2
//   ③ kapı adı jenerikleştirilirse (AST identifier kaybolur):
//      sed -i '' 's/requireTicaretEnabled/requireModule("ticaret")/g' \
//        src/routes/item-price.routes.ts                       → SONDA-3
// SONDA TABLOSU (ölçüldü — hepsi `git checkout`/md5 ile birebir geri alındı):
//   SONDA-1 → çıkış 1 · 1 ❌ · §2 "KAPISIZ: routes/stock-count.routes.ts"
//   SONDA-2 → çıkış 1 · 2 ❌ · §2 + §4 (adla kilitli mal kabul kontrolü de düştü)
//   SONDA-3 → çıkış 1 · 1 ❌ · §2 (jenerik `requireModule("ticaret")` AST'de kapı SAYILMAZ)
//   ④ küme bazlı kapı (§5, V3c 2026-11-13, md5 ile geri): patron-read toplu `router.use`una ticaret kapısı eklenir →
//      SONDA-4 çıkış 1 · 1 ❌ · §5 · haritada `"ticaret.enabled"` başka kapıya bağlanır → SONDA-5 çıkış 1 · 2 ❌ · §2 + §5b
// =============================================================================
import * as fs from "node:fs";
import * as path from "node:path";
import { rejimTaramasiKur, yorumlariSok } from "./lib/regime-gate-scan";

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

const SRC = path.resolve(__dirname, "../src");

/**
 * TİCARET-ÖZEL Prisma model erişimcileri.
 *
 * ⚠️ Bu listeye model eklemeden önce sor: "ticaret modülünü KULLANMAYAN bir
 * fabrikada bu tabloya satır yazılması MEŞRU mu?" Meşruysa liste dışıdır.
 * `roll`/`order` burada DEĞİL — onlar üretim tarafının ana tabloları.
 * `goodsReceipt` de burada DEĞİL (yukarıdaki ölçüm; kapısı §4'te adla ölçülür).
 */
const TICARET_MODELLERI = new Set([
  "stockCount",
  "stockCountLine",
  "itemPrice",
  "purchaseOrder",
  "purchaseOrderLine",
]);

const KAPI = "requireTicaretEnabled";

/** Kapısı ADLA ölçülen router'lar (model türetmesinin göremediği/gereksiz yere büyüttüğü). */
const ADLA_BEKLENEN_KAPILI: ReadonlyArray<{ dosya: string; neden: string }> = [
  {
    dosya: "routes/goods-receipt.routes.ts",
    neden:
      "MAL KABUL (karar #4, 2026-09-02). Router 2026-09-02'ye kadar KAPISIZDI ve muaf " +
      "gerekçesi 'fabrikada da kullanılır' diyordu; dosyanın KENDİ başlığı ise tersini " +
      "söylüyor ('üretici fabrikada kullanılmaz — mal KK1'den ham girer') ve ölçüm başlığı " +
      "doğruladı. Artık `router.use(verifyToken, requireTicaretEnabled)` taşıyor. Kapı burada " +
      "MODEL TÜRETMESİYLE ölçülemez: `goodsReceipt`i model setine koymak InventoryService " +
      "üzerinden 13 router'ı kapsama alıp muaf listesini 9'a çıkarıyordu.",
  },
];

// -----------------------------------------------------------------------------
// MUAF LİSTESİ — gerekçeli, iki yönlü denetlenir (§3)
// -----------------------------------------------------------------------------
// ⚠️ İLK ÜÇÜ `test_finance_regime_gate`ten TAŞINDI, silinmedi: `purchaseOrder`
// modeli TİCARET setine geçtiği için finans bekçisinde "gereksiz muaf" olmuştu.
// Geçişli dokunuş (InventoryService) orada da burada da AYNI olgudur.
const MUAF: ReadonlyArray<{ dosya: string; neden: string }> = [
  {
    dosya: "routes/consigned-work.routes.ts",
    neden:
      "EMANET EKSTRESİ (fason F2, 2026-11-08). Ticaret dokunuşu SALT-OKUMADIR: ekstre satırının belge etiketi " +
      "sayım numarasını (`stock_counts.countNo`) çözer. Router sayıma yazmaz; ticaret kapalı kurulumda sayım satırı " +
      "doğmaz, etiket boş kalır. Kapı KONULAMAZ: emanet/fason ticaret modülü olmadan meşrudur.",
  },
  {
    dosya: "routes/service-item.routes.ts",
    neden:
      "HİZMET KARTI (çekirdek, 2026-11-07 service_items ayrımı). Ticaret dokunuşu SALT-OKUMADIR: Pasif'e geçiş kapısı " +
      "(`service-item-lifecycle.helper`) karta bağlı aktif müşteri fiyatını (`item_prices`) canlı referans olarak SAYAR. " +
      "Ticaret kapalı kurulumda fiyat doğamaz, sayı 0; router fiyat tablosuna yazmaz (`item.routes` emsali).",
  },
  {
    dosya: "routes/gelen-belge.routes.ts",
    neden:
      "GELEN BELGE (Gülkesim D4, 2026-10-29). Kendi modül kapısını taşır (`requireGelenBelgeEnabled`, emanete bağlı); " +
      "ticaret dokunuşu GEÇİŞLİ ve YANILTICIDIR: onay ucu `createInitialEntry` (inventory zinciri) üzerinden emanet topu doğurur. " +
      "Bu yüzey alış siparişine/faturaya (purchaseOrder) YAZMAZ; route kapısı KONULAMAZ: fason emanet girişi ticaret modülü olmadan meşrudur.",
  },
  {
    dosya: "routes/customer.routes.ts",
    neden:
      "CARİ KART (çekirdek, her kurulumda). Ticaret dokunuşu SALT-OKUMADIR: cari kart arşiv kapısı (URUN-YASAM-DONGUSU.md §6) açık alış siparişini canlı referans olarak SAYAR. Ticaret kapalı kurulumda `purchase_orders` boştur, sayı 0 döner; router satır yazmaz. Kapı takılsaydı müşteri kartı ticaretsiz fabrikada yönetilemezdi.",
  },
  {
    dosya: "routes/subcontractor-management.routes.ts",
    neden:
      "FASON PROFİLİ (çekirdek). Ticaret dokunuşu SALT-OKUMADIR: fasoncu arşiv kapısı (URUN-YASAM-DONGUSU.md §6) açık alış siparişini canlı referans olarak SAYAR. Ticaret kapalı kurulumda tablo boştur, sayı 0 döner; router satır yazmaz.",
  },
  {
    dosya: "routes/master-data-merge.routes.ts",
    neden:
      "ANA VERİ BİRLEŞTİRME (çekirdek). Ticaret dokunuşu birleştirmenin kendi işidir: MERGE_MAP müşteri/fasoncu kaynağının alış siparişi satırlarını survivor'a TAŞIR (ham SQL ile — tarayıcı 2026-09-25'e dek görmüyordu, fasoncu arşiv kapısının içe aktarılmasıyla görünür oldu). Ticaret kapalı kurulumda tablo boştur, taşınacak satır yoktur; birleştirme ticaretsiz fabrikada da çalışmak zorunda.",
  },
  {
    dosya: "routes/item.routes.ts",
    neden:
      "ÜRÜN KARTI (çekirdek, her kurulumda). Ticaret dokunuşu SALT-OKUMADIR: yaşam döngüsü önizlemesi ve " +
      "Pasif'e geçiş kapısı (URUN-YASAM-DONGUSU.md D1) kartın canlı referanslarını SAYAR — purchase_order_lines (açık alış kalemi) " +
      "bunlardan biri. ticaret kapalı kurulumda tablo boştur, sayı 0 döner; router bu tabloya hiçbir satır yazmaz. " +
      "Kapı takılsaydı ürün kartı ticaretsiz fabrikada yönetilemezdi.",
  },
  {
    dosya: "routes/subcontractor-weaving.routes.ts",
    neden:
      "FASON DOKUMA (G2, 2026-09-14). Kendi rejim kapısını taşır (`requireDokumaEnabled`); ticaret dokunuşu " +
      "GEÇİŞLİ ve YANILTICIDIR: `createInitialEntry` (inventory zinciri) ve `nextPrefixedSequenceTx` " +
      "(subcontractor.service) üzerinden. Bu yüzey alış siparişine/faturaya YAZMAZ; levent kalemi F1 defterine yazar, iplik kalemi G1'de " +
      "kendi kapısıyla gelir. Route kapısı KONULAMAZ: dokuma fasonu iplik/ticaret modülü olmadan meşrudur.",
  },
  {
    dosya: "routes/demo.routes.ts",
    neden:
      "DEMO senaryo üreticileri (2026-09-01). Ticaret modeline dokunuş GEÇİŞLİDİR ve " +
      "YANILTICI: router hiçbir ticaret işi yapmaz, `InventoryService`i yalnız top/etiket " +
      "senaryosu için (`applyManualProperties`) import eder — o servis kocaman olduğu için " +
      "transitif tarama `purchaseOrder`a kadar uzanıyor. Rejim kapısı KONULAMAZ: senaryo " +
      "ticaretle ilgisizdir ve ticaret kapalı bir kurulumda da çalışmalıdır. Router'ın KENDİ " +
      "kapısı vardır ve daha DARdır: `requireDemoMode` — fabrikada (demo modu kapalı) tüm " +
      "uçlar 403 döner, yani yazma yüzeyi SIFIRDIR. ⚠️ Buraya bir TİCARET senaryosu " +
      "eklenirse bu muaf YENİDEN DEĞERLENDİRİLMELİ.",
  },
  {
    dosya: "routes/inventory.routes.ts",
    neden:
      "Envanter FABRİKANIN ana router'ıdır → rejim kapısı KONULAMAZ. purchaseOrder izi tek " +
      "daldan gelir (G2, 2026-08-14): `softDelete`, iptal edilen top bir mal kabul fişinden " +
      "doğduysa (`Roll.goodsReceiptId` dolu) PO rollup senkronunu tetikler. Fabrikada " +
      "goodsReceiptId'li top VAR OLAMAZ (fişi yazan tek yol goods-receipt akışı ve o artık " +
      "`requireTicaretEnabled` kapılı) → dal tek sorgu bile koşmaz, fabrika yolu bayt-bayt " +
      "aynı kalır. Bekçi: test_purchase_order.ts §T (negatif sondalı).",
  },
  {
    dosya: "routes/finance.routes.ts",
    neden:
      "ÖN MUHASEBE (2026-09-02'de eklendi). Ticaret dokunuşu TEK ve SALT-OKUMA: fatura " +
      "satırının varsayılan birim fiyatı `item-price.service` üzerinden çözülüyor " +
      "(`resolveItemPrice` — 'müşteri istisnası > kart varsayılanı > null'). Fiyat KARTINI " +
      "yazan yüzey `item-price.routes` ve o KAPILI. Router kapısız değildir, kendi rejim " +
      "kapısını taşır (`requireFinanceEnabled`); ticaret kapısı EKLENEMEZ çünkü ön muhasebe " +
      "ticaretten bağımsız açılabilen bir modüldür (MODULE_DEPENDENCIES'te böyle bir bağ " +
      "YOK) ve fatura kesmek fiyat kartı olmadan da mümkündür (birim fiyat elle girilir).",
  },
  {
    dosya: "routes/finance-warping-fee.routes.ts",
    neden:
      "DEVERECİ FATURASI (devere A1, 2026-11-20). Router `finance.routes.ts`in ALT router'ıdır (kendi başına mount edilmez), `verifyToken` + `requireFinanceEnabled` kapısını miras alır, aday/taslak uçları ayrıca `requireDevereEnabled`. " +
      "Ticaret dokunuşu GEÇİŞLİ ve finance.routes ile AYNIDIR: taslak `invoiceService.createDraft` üzerinden fatura satırı " +
      "fiyat çözümüne (item-price) değer; alış siparişine/fiyat kartına YAZMAZ. Ticaret kapısı EKLENEMEZ: ön muhasebe ticaretten bağımsızdır.",
  },
  {
    dosya: "routes/dashboard.routes.ts",
    neden:
      "AÇILIŞ PANOSU (çekirdek, pano kutu mimarisi 2026-11). Router SALT-OKUMADIR (CUD yok). Ajanda kutusu açık alış siparişlerinin teslim tarihini OKUR (pano-kutu-ajanda.ts:48), yalnız `can.alis` doğruyken (pano-kutu-ajanda.ts:129). " +
      "Kapı KUTU düzeyinde sunucudadır: `alis` = purchase-order:read izni + ticaretEnabled (pano-kaynak.ts:87); kapalı modülde kutu katalogda yoktur, veri ucu `null` döner " +
      "(pano-kutular.service.ts:50). Router kapısı KONULAMAZ: pano her kurulumun açılış ekranıdır, modülden bağımsızdır.",
  },
  {
    dosya: "routes/patron-pano.routes.ts",
    neden:
      "PATRON PANOSU (2026-11-14). Router SALT-OKUMADIR ve açılış panosu kutu servisini (`pano-kutular.service`) AYNEN sarar; ticaret dokunuşu " +
      "`routes/dashboard.routes.ts` muafıyla aynı kutu zinciridir (ajanda alış teslimleri yalnız `can.alis` doğruyken). Kapı KUTU düzeyinde sunucudadır; " +
      "router kapısı patronun bütün panosunu kapatırdı (`test_patron_pano_ucu` §1b veri kaynağını ölçer).",
  },
  {
    dosya: "routes/customer-period-summary.routes.ts",
    neden:
      "MÜŞTERİ DÖNEM ÖZETİ (cari-be madde 3, 2026-11-12). Router SALT-OKUMADIR (CUD yok); ticaret dokunuşu yalnız GEÇİŞLİ importtur: kapı tek kaynağı " +
      "`panoGates` (pano-kaynak.ts) pano kutularının kaynak grafını taşır. Uç alış siparişi/mal kabul OKUMAZ: brüt sevk (`_shipped`), ciro (`collectMoneyRows`) " +
      "ve sipariş karnesi satış çekirdeğidir. Router kapısı KONULAMAZ: kartlar ticaret modülü kapalı kurulumda da görünür.",
  },
  {
    dosya: "routes/workorder-finish.routes.ts",
    neden:
      "İŞ EMRİNİ BİTİR sihirbazı (çekirdek, `workorder.routes.ts` içine mount, 2026-12-07). purchaseOrder izi `routes/inventory.routes.ts` muafıyla " +
      "AYNI daldır: depodan sevk edilmiş topun fire kararı `InventoryService.softDelete`e gider; PO rollup senkronu yalnız `Roll.goodsReceiptId` doluysa " +
      "koşar ve o fişi yazan tek yol `requireTicaretEnabled` kapılıdır. Router kapısı KONULAMAZ: üretim kapanışı ticaret kapalı kurulumda da çalışır.",
  },
];

/**
 * KÜME BAZLI kapılı router'lar: kapı tanımlayıcısı dosyada VAR (tarayıcı "kapılı" sayar) ama router'a değil, yalnız
 * ticaret tablosu okuyan kümeye bağlıdır. "Kapılı" sayımı burada yanıltıcı olurdu → §5 kapının YERİNİ ölçer, ısırdığını
 * HTTP ile `olcen` bekçi ölçer (üretim bekçisinin `KUME_BAZLI` emsali).
 */
const KUME_BAZLI: ReadonlyArray<{ dosya: string; mount: string; olcen: string; neden: string }> = [
  {
    dosya: "routes/patron-read.routes.ts",
    mount: "/api/patron/v1",
    olcen: "scripts/test_patron_okuma_ucu.ts",
    neden:
      "PATRON OKUMA UCU (V3a/V3c, 2026-11-13). Salt-okunur (test_patron_okuma_ucu §1b). Ticaret tablosu okuyan tek küme fiyat kartıdır " +
      "(`fiyat`): `TICARET_SETS` → `MODULE_GATES[\"ticaret.enabled\"]`; diğer kümeler (geçişli `DashboardService` importu dahil) ticaret " +
      "okumaz — §1h/§1i ölçer, ticaret kapalıyken `fiyat` 403 (§8e), diğerleri açık (§6d/§8f). Router kapısı KONULAMAZ: ticaret " +
      "kapalı kurulumda patronun bütün ekranı kapanırdı.",
  },
];

function main(): void {
  console.log("=== TİCARET REJİM KAPISI BEKÇİSİ (ticaret.enabled) ===\n");

  const tarama = rejimTaramasiKur({
    src: SRC,
    modeller: TICARET_MODELLERI,
    kapiAdlari: [KAPI],
  });
  const ilgili = tarama.ilgiliRouterlar();

  // ── §1 KÖRLÜK ZEMİNİ ──────────────────────────────────────────────────────
  // Türetme boşa düşerse ("hiç ticaret router'ı bulunamadı") sonuç "ihlal yok"
  // ile AYNI yeşile çıkardı — model adları değişir ya da tarayıcı kırılırsa.
  check(
    "§1a Körlük zemini: router dosyaları tarandı",
    tarama.routerlar.length >= 40,
    `router=${tarama.routerlar.length}`,
  );
  check(
    "§1b Körlük zemini: ticaret-özel router'lar TÜRETİLEBİLDİ",
    ilgili.length >= 5,
    `bulunan=${ilgili.length} → ${ilgili.map((x) => path.basename(x.f)).join(", ")}`,
  );

  // ── §2 ⭐ ASIL KONTROL ────────────────────────────────────────────────────
  const muafSet = new Set(MUAF.map((m) => path.join(SRC, m.dosya)));
  const kapisiz = ilgili.filter((x) => !muafSet.has(x.f) && !tarama.kapiliMi(x.f));
  check(
    "§2 ⭐ Ticaret modeline dokunan HER router rejim kapısı taşıyor",
    kapisiz.length === 0,
    kapisiz.length === 0
      ? `${ilgili.length - muafSet.size} router kapılı`
      : `KAPISIZ: ${kapisiz.map((x) => `${path.relative(SRC, x.f)} (→ ${x.model})`).join(", ")} — ` +
        `router'a \`router.use(verifyToken, ${KAPI})\` ekle`,
  );

  // ── §3 MUAF LİSTESİ BAYATLIK DENETİMİ (iki yönlü) ─────────────────────────
  const olu = MUAF.filter((m) => !fs.existsSync(path.join(SRC, m.dosya)));
  check("§3a Muaf listesinde ölü satır yok", olu.length === 0, olu.map((m) => m.dosya).join(", "));
  const gereksiz = MUAF.filter((m) => {
    const f = path.join(SRC, m.dosya);
    return fs.existsSync(f) && (tarama.kapiliMi(f) || tarama.modelDokunusu(f) === null);
  });
  check(
    "§3b Muaf listesinde gereksiz satır yok (artık kapılı ya da ticarete dokunmuyor)",
    gereksiz.length === 0,
    gereksiz.map((m) => m.dosya).join(", "),
  );
  const gerekcesiz = MUAF.filter((m) => !m.neden || m.neden.trim().length < 20);
  check(
    "§3c Her muafın GEREKÇESİ yazılı",
    gerekcesiz.length === 0,
    gerekcesiz.map((m) => m.dosya).join(", "),
  );

  // ── §4 ⭐ ADLA BEKLENEN KAPILAR (model türetmesinin dışı) ──────────────────
  for (const b of ADLA_BEKLENEN_KAPILI) {
    const f = path.join(SRC, b.dosya);
    check(`§4 ⭐ ${b.dosya} rejim kapısı taşıyor (adla kilitli)`, fs.existsSync(f) && tarama.kapiliMi(f));
    check(`§4b ${b.dosya} gerekçesi yazılı`, b.neden.trim().length >= 20);
  }

  // ── §5 ⭐ KÜME BAZLI KAPI — yerini ölç (router düzeyinde değil, haritada) ────
  for (const k of KUME_BAZLI) {
    const f = path.join(SRC, k.dosya);
    const src = fs.existsSync(f) ? yorumlariSok(fs.readFileSync(f, "utf8")) : "";
    check(`§5 ⭐ ${k.mount} router seviyesinde ticaret kapısı YOK`, src.length > 0 && !new RegExp(`router\\.use\\([^;]*\\b${KAPI}\\b`).test(src));
    check(`§5b ⭐ ${k.mount} MODULE_GATES ticaret anahtarını \`${KAPI}\`a bağlıyor`, new RegExp(`"ticaret\\.enabled"\\s*:\\s*${KAPI}\\b`).test(src));
    check(`§5c ${k.mount} ölçen bekçi mevcut ve gerekçe yazılı`, fs.existsSync(path.resolve(__dirname, "..", k.olcen)) && k.neden.trim().length >= 20, k.olcen);
  }

  for (const m of MUAF) console.log(`   ℹ️  muaf: ${m.dosya} — ${m.neden}`);
  for (const k of KUME_BAZLI) console.log(`   ℹ️  küme bazlı: ${k.dosya} — ${k.neden}`);
  for (const b of ADLA_BEKLENEN_KAPILI) console.log(`   ℹ️  adla beklenen: ${b.dosya} — ${b.neden}`);

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  if (fail > 0) {
    console.log(
      "\nDÜŞTÜYSE: kapısız bir ticaret ucu, FABRİKADAKİ ADMİN'e (ADMIN_FULL tanımı gereği\n" +
        "her izni taşır) alış siparişi açma / mal kabul fişi yazma / fiyat kartı düzenleme\n" +
        "yolu açar — menüde hiçbir şey görünmese bile, çünkü adres bilmek yeterlidir.\n" +
        "Doğru tepki muaf listesine satır eklemek DEĞİL, kapıyı takmaktır.",
    );
  }
  process.exitCode = fail > 0 ? 1 : 0;
}

main();
