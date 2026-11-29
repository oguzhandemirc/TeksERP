// =============================================================================
// Şema-DIŞI DB invariant guard'ı — `schema.prisma`'nın temsil EDEMEDİĞİ
// PostgreSQL nesnelerinin canlı DB'de gerçekten durduğunu doğrular.
//
// NEDEN VAR: Prisma şema dili partial index predicate'i, CHECK constraint,
// DEFERRABLE composite FK ve extended statistics ifade edemez. Bu nesneler raw
// SQL migration ile kurulur ve `schema.prisma` onların varlığını BİLMEZ. Sonuç:
// Prisma'nın ürettiği bir migration onları sessizce yok edebilir.
//
// Bu tam olarak bir kez OLDU: `20260611084953_native_uuid_pk_fk` FK kolonlarını
// DROP COLUMN + ADD COLUMN ile yeniden yarattı; bağımlı 9 partial index düştü ve
// Prisma onları TAM index olarak yeniden yazdı. `20260612100000_repartialize_
// after_native_uuid` elle onardı. O onarımı tetikleyen şey bir insanın fark
// etmesiydi — mekanik hiçbir koruma yoktu:
//   • CI (`.github/workflows/ci.yml`) `migrate deploy`'u BOŞ DB'de doğrular →
//     index tanımı bozulsa bile yeşil kalır.
//   • `prisma migrate diff` hiçbir otomasyonda koşmuyor.
//   • Kural yalnız migration başlıklarındaki yorumlarda + schema comment'lerinde.
// Bu dosya o boşluğu kapatır: predicate kaybolursa test DÜŞER.
//
// Baseline canlı `adnansahin_db`'den `pg_get_expr`/`pg_constraint` ile birebir
// alındı (2026-07-30) ve kaynak envanteriyle örtüştü. Beklenen listeyi elle
// güncellemek bilinçli: yeni bir partial index eklendiğinde bu dosyaya da
// yazılmalı — böylece envanter TEK ve DOĞRULANAN yerde yaşar (bayatlayan
// dokümantasyon tablosu yerine).
//
// KAPI İKİ YÖNLÜDÜR (2026-08-01): beklenen nesnenin KAYBI kadar, envanterde
// OLMAYAN bir nesnenin VARLIĞI da testi düşürür. Beş bölümün beşinde de
// `checkNoExtras()` koşar. Tek yönlü olsaydı envanter sessizce eksik kalırdı ve
// "envanter tek ve doğrulanan yerde yaşar" iddiası kâğıt üstünde kalırdı — nitekim
// eski sürümde tespit yalnız 2 bölümde vardı ve o ikisi de `exit 0`'lı ⚠️ basıyordu.
//
// 2026-09-03'te ONUNCU bölüm eklendi: satıcı (sistem) hesabı TEKİLLİĞİ. O bir
// DB invariantı ama şema onu ifade edemez (bir bayrak kolonunda "yalnız bir
// satır true" kısıtı) — yani tam da bu dosyanın konusu.
//
// Salt-okunur: hiçbir yazma/fixture yok, herhangi bir ortamda güvenle koşar.
// Koşum: npx tsx scripts/test_db_invariants.ts
// =============================================================================
import prisma from "../src/lib/prisma";
import { readUnvalidatedConstraints } from "../src/lib/constraint-health";
import { SYNC_ROOT_TABLES } from "../src/cloud-sync/projections";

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

/**
 * ENVANTER-DIŞI NESNE TESPİTİ — beş bölümün ortak kapısı.
 *
 * NEDEN `check()` ve NEDEN UYARI DEĞİL (2026-08-01 denetim düzeltmesi): bu tespit
 * eskiden `warnLine()` ile ⚠️ basıyordu ve süreç yine `exit 0` veriyordu. İki kat
 * sessizdi:
 *   1. Uyarı çıkış kodunu düşürmediği için `npm test` YEŞİL kalıyordu.
 *   2. `run-all-tests.ts` özet satırını yalnız "N geçti, M başarısız" regex'inden
 *      kazıdığı için uyarı metni toplu koşum çıktısında HİÇ görünmüyordu — yani
 *      uyarıyı okuyacak bir insan bile yoktu.
 * Sonuç: beklenen listede olmayan bir partial index / CHECK sessizce geçiyordu ve
 * bu dosyanın var oluş sebebi ("envanter TEK ve DOĞRULANAN yerde yaşasın") fiilen
 * çürüyordu. Artık envanter-dışı nesne = KIRMIZI.
 *
 * Bu bilinçli olarak "gürültülü" bir kapıdır: yeni bir partial index / CHECK /
 * DEFERRABLE FK / statistics eklediğinde test DÜŞER ve seni bu dosyaya yazmaya
 * zorlar. Doğru tepki nesneyi SİLMEK değil, beklenen listeye EKLEMEKtir.
 */
function checkNoExtras(
  sectionLabel: string,
  liveNames: string[],
  expectedNames: Set<string>,
  describe: (name: string) => string
): void {
  const extras = liveNames.filter((n) => !expectedNames.has(n));
  check(
    `${sectionLabel}: envanter-dışı nesne yok`,
    extras.length === 0,
    extras.length === 0
      ? `${liveNames.length} canlı nesnenin tamamı beklenen listede`
      : `${extras.length} nesne bu dosyadaki beklenen listede YOK → ekle (silme!): ` +
        extras.map(describe).join(" · ")
  );
}

/** Predicate karşılaştırması: PG sürüm/parantez farkına dayanıklı normalize. */
function norm(s: string): string {
  return s.replace(/\s+/g, "").toLowerCase();
}

// ─────────────────────────────────────────────────────────────────────────────
// 1) PARTIAL INDEXLER — ad + predicate + uniqueness (sayı dizinin uzunluğu; başlığa yazılmaz, bayatlar)
//    uniq alanı KRİTİK: `schema.prisma:1603-1605` predicate farkını drift
//    saymaz ama index↔unique farkını SAYAR ("aksi halde migrate dev sonsuz
//    CREATE üretir"). Bu yüzden ikisi ayrı ayrı doğrulanır.
// ─────────────────────────────────────────────────────────────────────────────
const PARTIAL_INDEXES: Array<{
  table: string;
  index: string;
  uniq: boolean;
  predicate: string;
  why: string;
}> = [
  // roll_operations — defter doktrini (2026-09-11): iz artık silinmiyor, `revokedAt`
  // ile damgalanıyor. Tam unique, geri alınmış satır dururken aynı üçlünün YENİDEN
  // yazılmasını engellerdi (top adımı bir daha işleyemezdi) → PARTIAL.
  {
    table: "roll_operations",
    index: "roll_operations_active_triple_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "geri alınmış iz dururken aynı (top, adım, tip) yeniden yazılabilsin",
  },
  // fabric_properties — KQ-D4 (migration 20261024073000): bir bayrağın TEK çeşidi.
  {
    table: "fabric_properties",
    index: "fabric_properties_variant_of_uq",
    uniq: true,
    predicate: `("variantOfPropertyId" IS NOT NULL)`,
    why: "bir bayrağın en fazla bir çeşidi (Kurşunlu → Kurşun gramajı)",
  },
  // sack_allocations — K2 (2026-09-14): tahsis sil-yaz'dan damgaya döndü; tam unique
  // damgalı satır dururken aynı (çuval, satır)ın yeniden tahsisini engellerdi → PARTIAL.
  {
    table: "sack_allocations",
    index: "sack_allocations_active_uq",
    uniq: true,
    predicate: `("clearedAt" IS NULL)`,
    why: "damgalı eski tahsis dururken aynı (çuval, sipariş satırı) yeniden tahsis edilebilsin",
  },
  // ③a iş emri ↔ sipariş kalemi bağı — damga (migration 20260914031000, WOTOL-BAG-DAMGA-PLAN)
  {
    table: "work_order_to_order_lines",
    index: "work_order_to_order_lines_active_pair_uq",
    uniq: true,
    predicate: `("unlinkedAt" IS NULL)`,
    why: "koparılmış bağ dururken aynı (iş emri, sipariş satırı) yeniden bağlanabilsin; AÇIK çift tekil",
  },
  // ③a özellik pivotu — sürümleme (migration 20260914030000, OZELLIK-PIVOT-SURUMLEME-PLAN)
  {
    table: "roll_properties",
    index: "roll_properties_active_pair_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "damgalı özellik satırı dururken aynı (top, özellik) yeniden yazılabilsin; AKTİF çift tekil",
  },
  {
    table: "work_order_target_properties",
    index: "work_order_target_properties_active_pair_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "damgalı hedef dururken aynı (iş emri, özellik) yeniden yazılabilsin; AKTİF çift tekil",
  },
  // KQ-D6 (migration 20261024140855): İE hedef çeşit değeri — damga ile sürümlenir.
  {
    table: "work_order_target_values",
    index: "work_order_target_values_active_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "damgalı hedef değer dururken aynı (iş emri, çeşit özelliği) yeniden yazılabilsin; AKTİF hedef tekil",
  },
  // rolls — null-yoğun FK'lar (migration 20260606001717 → 20260612100000 onarımı)
  { table: "rolls", index: "rolls_sackId_idx", uniq: false, predicate: `("sackId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "rolls", index: "rolls_shipmentId_idx", uniq: false, predicate: `("shipmentId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "rolls", index: "rolls_parentReceiptId_idx", uniq: false, predicate: `("parentReceiptId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "rolls", index: "rolls_batchId_idx", uniq: false, predicate: `("batchId" IS NOT NULL)`, why: "null-yoğun FK (parti modeli)" },
  { table: "rolls", index: "rolls_markedForKartela_idx", uniq: false, predicate: `("markedForKartela" = true)`, why: "kartela adayı seyrek" },
  { table: "rolls", index: "rolls_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  { table: "rolls", index: "rolls_labelCustomerId_idx", uniq: false, predicate: `("labelCustomerId" IS NOT NULL)`, why: "null-yoğun FK (stok etiketi yaygın); sorgu yolu hep 'şu müşterinin topları'" },
  { table: "rolls", index: "rolls_directShipmentId_idx", uniq: false, predicate: `("directShipmentId" IS NOT NULL)`, why: "null-yoğun FK — fason doğrudan sevk izi (K7c, 2026-08-29)" },
  { table: "rolls", index: "rolls_goodsReceiptId_idx", uniq: false, predicate: `("goodsReceiptId" IS NOT NULL)`, why: "null-yoğun FK: yalnız mal kabulle doğmuş toplarda dolu (migration 20260813090000)" },
  { table: "rolls", index: "rolls_purchaseOrderLineId_idx", uniq: false, predicate: `("purchaseOrderLineId" IS NOT NULL)`, why: "null-yoğun FK: yalnız PO'lu mal kabulle doğmuş toplarda dolu (migration 20260814210000)" },
  {
    table: "rolls",
    index: "rolls_finalizedAt_idx",
    uniq: false,
    predicate: `("finalizedAt" IS NOT NULL)`,
    why: "kalite/fire/fason karnelerinin dönem taraması; yalnız üretimi bitmiş toplar damgalı (migration 20260809090000)",
  },
  // Envanter sekmelerinin VARSAYILAN SIRALAMASI (perf turu 2026-09-05, migration
  // 20260905171000). Predicate'lerdeki statü kümelerinin TEK KAYNAĞI
  // `inventory.service.ts` → buildRollWhere rollScope dalları; küme orada değişirse
  // bu satırlar da yeni bir migration'la güncellenmeli (sonuç yanlış olmaz, kazanç
  // kaybolur — sorgu index'i tutmaz ve seq scan'e döner).
  {
    table: "rolls",
    index: "rolls_depo_updatedAt_idx",
    uniq: false,
    predicate: `(status = ANY (ARRAY['WAREHOUSE'::"RollStatus", 'A1_STOCK'::"RollStatus"]))`,
    why: "Envanter 'Bitmiş Depo' sekmesi: iki değerli ScalarArrayOp btree'de sıralı sayılmaz → (status, updatedAt) ordering veremiyordu (ÖLÇÜM: 140 → 15 buffer)",
  },
  {
    table: "rolls",
    index: "rolls_uretim_updatedAt_idx",
    uniq: false,
    predicate: `(("currentStepId" IS NOT NULL) AND (status <> ALL (ARRAY['WAREHOUSE'::"RollStatus", 'A1_STOCK'::"RollStatus", 'SCRAP'::"RollStatus", 'CANCELLED'::"RollStatus", 'TAMBUR_CONSUMED'::"RollStatus", 'SUBCONTRACTOR_CONSUMED'::"RollStatus", 'RETURNED_FROM_SUBCONTRACTOR'::"RollStatus"])))`,
    why: "Envanter 'Üretimde' sekmesi: kapsam bir NEGASYON, hiçbir düz btree karşılayamaz (ÖLÇÜM: 134 → 46 buffer, plan Seq Scan+Sort → Index Scan Backward)",
  },
  // swatches
  { table: "swatches", index: "swatches_createdAt_idx", uniq: false, predicate: `("cancelledAt" IS NULL)`, why: "iptal edilmemiş kartela listesi" },
  { table: "swatches", index: "swatches_parentReceiptId_idx", uniq: false, predicate: `("parentReceiptId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "swatches", index: "swatches_shipmentId_idx", uniq: false, predicate: `("shipmentId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "swatches", index: "swatches_sackId_idx", uniq: false, predicate: `("sackId" IS NOT NULL)`, why: "null-yoğun FK" },
  // work_orders / work_order_steps
  { table: "work_orders", index: "work_orders_splitFromId_idx", uniq: false, predicate: `("splitFromId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "work_orders", index: "work_orders_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency" },
  {
    table: "work_order_steps",
    index: "work_order_steps_stationId_status_isUrgent_priority_started_idx",
    uniq: false,
    predicate: `(status <> 'COMPLETED'::"StepStatus")`,
    why: "açık-kart kuyruğu; COMPLETED yığını indekslenmez",
  },
  // kursun_bypass_assignments — LOAD-BEARING unique (migration 20260731120000_add_kursun_bypass_assignment)
  {
    table: "kursun_bypass_assignments",
    index: "kursun_bypass_one_pending_per_step_uq",
    uniq: true,
    predicate: `(("completedAt" IS NULL) AND ("cancelledAt" IS NULL))`,
    why: "adım başına TEK AÇIK bypass ataması — düz @unique DEĞİL, çünkü fason çok-partide aynı adıma yeni atama gerekir",
  },
  // roll_movements — biri LOAD-BEARING unique
  { table: "roll_movements", index: "roll_movements_exitedAt_idx", uniq: false, predicate: `("exitedAt" IS NOT NULL)`, why: "kapanmış movement raporu" },
  {
    table: "roll_movements",
    index: "roll_movements_one_open_per_roll_step_uq",
    uniq: true,
    predicate: `(("exitedAt" IS NULL) AND ("revokedAt" IS NULL))`,
    why: "TEK AKTİF açık movement seddi — eşzamanlı çift ilerletmeyi DB'de bloklar; geri alınmış açık satır yer işgal etmez",
  },
  // roll_errors
  { table: "roll_errors", index: "roll_errors_isProcessed_idx", uniq: false, predicate: `("isProcessed" = false)`, why: "açık hata kuyruğu" },
  // K4P-SEMA: predicate'e `origin = PROCESS` — muayene revizyonu aynı üçlüyü yeniden yazar.
  { table: "roll_errors", index: "roll_errors_roll_meter_defect_uq", uniq: true, predicate: `(("defectTypeId" IS NOT NULL) AND (origin = 'PROCESS'::"RollErrorOrigin"))`, why: "aynı metrede mükerrer SAHA hatası seddi" },
  // K4P-SEMA (migration 20261024170759): tek aktif muayene + kural seti tekillikleri.
  { table: "roll_inspections", index: "roll_inspections_one_active_uq", uniq: true, predicate: `(("supersededAt" IS NULL) AND ("voidedAt" IS NULL))`, why: "(top, faz) başına tek aktif muayene — eşzamanlı ikinci ilk muayenenin seddi" },
  { table: "four_point_rule_sets", index: "four_point_rule_sets_one_factory_uq", uniq: true, predicate: `((scope = 'FACTORY'::"RuleScope") AND ("isActive" = true))`, why: "tek aktif fabrika kural seti" },
  { table: "four_point_rule_sets", index: "four_point_rule_sets_customer_uq", uniq: true, predicate: `(("isActive" = true) AND ("customerId" IS NOT NULL) AND ("itemId" IS NULL))`, why: "müşteri başına tek aktif genel kural seti" },
  { table: "four_point_rule_sets", index: "four_point_rule_sets_customer_item_uq", uniq: true, predicate: `(("isActive" = true) AND ("itemId" IS NOT NULL))`, why: "(müşteri, ürün) başına tek aktif kural seti" },
  { table: "customer_lab_specs", index: "customer_lab_specs_customer_uq", uniq: true, predicate: `(("isActive" = true) AND ("itemId" IS NULL))`, why: "(müşteri, test türü) başına tek aktif genel lab spesifikasyonu (K4P-SERT)" },
  { table: "customer_lab_specs", index: "customer_lab_specs_customer_item_uq", uniq: true, predicate: `(("isActive" = true) AND ("itemId" IS NOT NULL))`, why: "(müşteri, ürün, test türü) başına tek aktif lab spesifikasyonu (K4P-SERT)" },
  // customer_delivery_notes (sahip, gönderen belge no) partial UNIQUE K27'de (migration 20261103093156) DÜZ index'e döndü —
  // tekillik fabrika ayarı `gelenBelge.duplicateDocNo` (BLOCK: 8044 kilidi + kontrol; bekçi test_gelen_belge_mukerrer_belge_no).
  // Parti satırı müşteri parti no araması (migration 20261109121734): kolon yalnız özet/parti satırında dolu.
  { table: "customer_delivery_note_lines", index: "customer_delivery_note_lines_customer_batch_idx", uniq: false, predicate: `("customerBatchNo" IS NOT NULL)`, why: "null-yoğun: Gelen Belgeler araması yalnız parti satırlarını tarar (EXPLAIN 300k: 72 → 2 ms)" },
  // H1 kurşun metre defteri (migration 20261029005529) — top × adım × evre ve okuma başına TEK aktif satır; damgalı geçmiş serbest.
  { table: "roll_meter_readings", index: "roll_meter_readings_active_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "düzeltme = damga + yeni satır; ikinci aktif okuma/onay seddi (bekçi test_kursun_metre §8)" },
  { table: "roll_meter_acks", index: "roll_meter_acks_active_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "okuma başına tek aktif sapma onayı (H2)" },
  { table: "roll_customer_codes", index: "roll_customer_codes_customer_code_active_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "müşteride aktif kod tekil; değiştirme = damga + yeni satır (D4-F1, bekçi test_musteri_barkodu)" },
  { table: "roll_customer_codes", index: "roll_customer_codes_roll_active_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "topta tek aktif müşteri kodu (D4-F1)" },
  { table: "cari_holds", index: "cari_holds_active_cariId_key", uniq: true, predicate: `("releasedAt" IS NULL)`, why: "hesap başına tek AKTİF cari kilidi; açmak damga, yeniden kilit yeni satır (D4-I1a, bekçi test_cari_kilit)" },
  { table: "machine_cost_rates", index: "machine_cost_rates_active_machine_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "makine başına TEK AKTİF saat ücreti; değişim damga + yeni satır (D4-G1a, bekçi test_makine_ucreti_sarf_normu)" },
  { table: "expense_allocations", index: "expense_allocations_active_txn_idx", uniq: false, predicate: `("revokedAt" IS NULL)`, why: "masrafın AKTİF bağları (Σ pay ≤ 100 kilitli okuması + as-of); damgalı satır tarihçe (D4-H3)" },
  { table: "service_consumable_norms", index: "service_consumable_norms_active_pair_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "(hizmet, sarf, çeşit) NULLS NOT DISTINCT başına TEK AKTİF norm (D4-G1a; çeşit 2026-11-10 sarf tüketimi; bekçiler test_makine_ucreti_sarf_normu, test_sarf_tuketim_taban)" },
  // H7 hizmet faturası bağı (migration 20261029140000) — iş (top × kalem × adım, NULLS NOT DISTINCT) başına TEK aktif bağ.
  { table: "service_billing_links", index: "service_billing_links_active_uq", uniq: true, predicate: `("revokedAt" IS NULL)`, why: "aynı iş iki faturaya bağlanamaz; iptal damgası yeri boşaltır (bekçi test_hizmet_fatura)" },
  // roll_returns — çok kalemli iade grubu (migration 20260805100000)
  { table: "roll_returns", index: "roll_returns_returnGroupId_idx", uniq: false, predicate: `("returnGroupId" IS NOT NULL)`, why: "null-yoğun: tekil iadelerde NULL" },
  // roll_returns — iade belge no KOLONA alındı (migration 20260922210000).
  // ⚠️ Tekillik BELGE başınadır: üye satırlar liderin numarasının KOPYASINI
  // taşır ve yüklemin dışında kalır. Yüklem `documentSourceId = returnGroupId ??
  // id` ifadesinin sed karşılığıdır; yalnız `IS NULL` demek grupların TAMAMINI
  // (lideri dahil) dışarıda bırakırdı — lider kendi id'sini taşıyor.
  { table: "roll_returns", index: "roll_returns_returnNo_doc_key", uniq: true, predicate: `(("returnNo" IS NOT NULL) AND (("returnGroupId" IS NULL) OR ("returnGroupId" = id)))`, why: "belge başına tekillik: tekil iade ya da grup lideri" },
  // ticaret paketi — çoklu depo + mal kabul (migration 20260813090000)
  {
    table: "warehouses",
    index: "warehouses_isDefault_key",
    uniq: true,
    predicate: `("isDefault" = true)`,
    why: "sistemde TEK varsayılan depo — düz unique olsaydı toplam İKİ depo tutulabilirdi (traveler_card_templates_one_default emsali)",
  },
  { table: "warehouse_transfers", index: "warehouse_transfers_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  { table: "goods_receipts", index: "goods_receipts_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  { table: "warehouse_movements", index: "warehouse_movements_transferId_idx", uniq: false, predicate: `("transferId" IS NOT NULL)`, why: "null-yoğun belge bağı (KK1/tambur girişleri belgesiz)" },
  { table: "warehouse_movements", index: "warehouse_movements_goodsReceiptId_idx", uniq: false, predicate: `("goodsReceiptId" IS NOT NULL)`, why: "null-yoğun belge bağı" },
  // ticaret paketi — çuval-bütün transfer (migration 20260813212341)
  { table: "warehouse_movements", index: "warehouse_movements_sackId_idx", uniq: false, predicate: `("sackId" IS NOT NULL)`, why: "null-yoğun: yalnız çuval-bütün transfer satırları taşır" },
  // index'siz domain FK kapanışı (migration 20260905140000) — kardeşleriyle simetrik
  { table: "warehouse_movements", index: "warehouse_movements_shipmentId_idx", uniq: false, predicate: `("shipmentId" IS NOT NULL)`, why: "null-yoğun belge bağı: yalnız SHIPMENT* olayları taşır" },
  { table: "warehouse_movements", index: "warehouse_movements_rollReturnId_idx", uniq: false, predicate: `("rollReturnId" IS NOT NULL)`, why: "null-yoğun belge bağı: yalnız RETURN olayları taşır" },
  { table: "sacks", index: "sacks_warehouseId_idx", uniq: false, predicate: `("warehouseId" IS NOT NULL)`, why: "eski çuvallar NULL (lazy adoption) — dolu satırlar 'bu depoda hangi çuvallar' sorgusunun yolu" },
  // Çuvalsız sevk (20261106120000_sack_load_unit): sevkiyat başına bir canlı dökme; araba no sevkiyat içinde tekil.
  { table: "sacks", index: "sacks_bulk_per_shipment_uq", uniq: true, predicate: `(("unitKind" = 'BULK'::"LoadUnitKind") AND ("dissolvedAt" IS NULL))`, why: "dökme yük sevkiyat başına TEK birim — ikinci dökme okutması var olana eklenir" },
  { table: "sacks", index: "sacks_cart_label_per_shipment_uq", uniq: true, predicate: `(("unitKind" = 'CART'::"LoadUnitKind") AND ("dissolvedAt" IS NULL))`, why: "araba no kimlik değil etiket: tekillik yalnız sevkiyat içinde, çözülen birim saymaz" },
  { table: "sacks", index: "sacks_branchId_idx", uniq: false, predicate: `("branchId" IS NOT NULL)`, why: "null-yoğun: müşteri şubesi opsiyonel (migration 20260905140000)" },
  { table: "direct_shipments", index: "direct_shipments_branchId_idx", uniq: false, predicate: `("branchId" IS NOT NULL)`, why: "null-yoğun: müşteri şubesi opsiyonel (migration 20260905140000)" },
  // ticaret paketi — ön muhasebe (migration 20260813201311)
  // ⚠️ "BİR KAYNAK → EN ÇOK BİR AKTİF FATURA". Uygulama katmanındaki
  // findFirst→if→create yarışa açıktır; yapısal engel partial unique'tir. Aynı
  // sevkiyat iki kez faturalanırsa cari bakiyesi sessizce İKİ KATINA çıkar ve
  // fark ay sonunda müşteriyle yüzleşince anlaşılır.
  // `status <> 'CANCELLED'`: iptal edilmiş fatura yerinde kalır (donmuş belge
  // silinmez) ama yeni fatura kesilmesini ENGELLEMEMELİDİR — storno'nun amacı bu.
  { table: "invoices", index: "invoices_one_active_per_shipment", uniq: true, predicate: `(("shipmentId" IS NOT NULL) AND (status <> 'CANCELLED'::"InvoiceStatus"))`, why: "bir sevkiyat → tek aktif fatura" },
  { table: "invoices", index: "invoices_one_active_per_direct_shipment", uniq: true, predicate: `(("directShipmentId" IS NOT NULL) AND (status <> 'CANCELLED'::"InvoiceStatus"))`, why: "bir doğrudan sevk → tek aktif fatura" },
  { table: "invoices", index: "invoices_one_active_per_return_group", uniq: true, predicate: `(("returnGroupId" IS NOT NULL) AND (status <> 'CANCELLED'::"InvoiceStatus"))`, why: "bir iade grubu → tek aktif fatura" },
  { table: "invoices", index: "invoices_one_active_per_subcon_receipt", uniq: true, predicate: `(("subcontractorReceiptId" IS NOT NULL) AND (status <> 'CANCELLED'::"InvoiceStatus"))`, why: "bir fason kabul → tek aktif fatura" },
  { table: "invoices", index: "invoices_one_active_per_goods_receipt", uniq: true, predicate: `(("goodsReceiptId" IS NOT NULL) AND (status <> 'CANCELLED'::"InvoiceStatus"))`, why: "bir mal kabul fişi → tek aktif alış faturası" },
  { table: "invoices", index: "invoices_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  { table: "payments", index: "payments_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  // ticaret paketi — carisiz kasa hareketi (migration 20260813230932)
  { table: "cash_transactions", index: "cash_transactions_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  // ⚠️ AÇILIŞ HESAP BAŞINA TEK: ikinci devir satırı "hangisi gerçek açılış"
  // sorusunu cevapsız bırakır ve bakiyeyi sessizce şişirir. İptal edilmiş
  // açılış yenisini ENGELLEMEZ (yanlış devir düzeltilebilmeli).
  { table: "cash_transactions", index: "cash_txn_one_opening_per_cashbox", uniq: true, predicate: `((kind = 'OPENING'::"CashTxnKind") AND ("cashBoxId" IS NOT NULL) AND (status <> 'CANCELLED'::"PaymentStatus"))`, why: "kasa başına tek açılış" },
  { table: "cash_transactions", index: "cash_txn_one_opening_per_bank", uniq: true, predicate: `((kind = 'OPENING'::"CashTxnKind") AND ("bankAccountId" IS NOT NULL) AND (status <> 'CANCELLED'::"PaymentStatus"))`, why: "banka hesabı başına tek açılış" },
  { table: "cari_accounts", index: "cari_accounts_customerId_key", uniq: true, predicate: `("customerId" IS NOT NULL)`, why: "müşteri başına tek cari; NULL'lar (fason cariler) girmez" },
  { table: "cari_accounts", index: "cari_accounts_subcontractorId_key", uniq: true, predicate: `("subcontractorId" IS NOT NULL)`, why: "fason başına tek cari; NULL'lar (müşteri cariler) girmez" },
  // ticaret paketi — çek/senet portföyü (migration 20260814101000)
  { table: "cheques", index: "cheques_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency: NULL'lar unique'e girmez" },
  // ticaret paketi — fatura kapama (migration 20260814102000)
  // ⚠️ AÇIK FATURA yolu. Predicate LOAD-BEARING ve iki işi var: (1) kapanmış +
  // iptal edilmiş faturalar indekse hiç girmez → index cironun değil AÇIK
  // BAKİYENİN büyüklüğünde kalır; (2) predicate düşerse yaşlandırma raporu
  // sessizce tüm fatura geçmişini tarar (sonuç doğru, sorgu yıllar içinde
  // yavaşlar — hata da log da yok).
  {
    table: "invoices",
    index: "invoices_open",
    uniq: false,
    predicate: `((status = 'CONFIRMED'::"InvoiceStatus") AND ("paidTotal" < "grandTotal"))`,
    why: "açık fatura taraması (yaşlandırma + kapama ekranı) — kapanan satırlar indeksten düşer",
  },
  // ticaret paketi — cari dönem kapanışı (migration 20260814103000)
  // ⚠️ PARTIAL olması ZORUNLU: reopen satırı SİLMEZ, işaretler. Düz unique
  // olsaydı yeniden açılan dönem BİR DAHA kapatılamazdı (eski satır anahtarı
  // tutmaya devam eder, ikinci kapanış P2002 alırdı).
  {
    table: "cari_period_closes",
    index: "cari_period_close_active_uq",
    uniq: true,
    predicate: `("reopenedAt" IS NULL)`,
    why: "cari+para birimi+dönem başına TEK AKTİF kapanış; yeniden açılanlar anahtarı bırakır",
  },
  // 2026-08-14 — Paket D fiyatlama (migration 20260814072115_paket_d_...).
  // ⚠️ İKİ partial unique, çünkü `customerId IS NULL` = KART VARSAYILANI ve
  // Postgres NULL'ları birbirine eşit SAYMAZ: düz unique aynı kaleme iki
  // "varsayılan fiyat" satırı doğmasına izin verirdi ve `resolveItemPrice`
  // hangisini seçtiğini kimse söyleyemezdi (hata çıkmaz, fiyat SALINIR).
  // item_price_default_uq + item_price_customer_uq → 5) EXPRESSION_UNIQUES (hizmet fiyat tablosu, 2026-11-06).
  // 2026-10-25 — MAL-1 maliyet girdileri (migration 20261025140000_maliyet_girdileri); şema-dışı.
  {
    table: "cost_parameter_sets",
    index: "cost_parameter_sets_live_uq",
    uniq: true,
    predicate: `(status = ANY (ARRAY['DRAFT'::"CostParamStatus", 'ACTIVE'::"CostParamStatus"]))`,
    why: "tek index iki tekillik: en fazla BİR taslak ve BİR aktif parametre seti",
  },
  // standard_cost_versions_active_uq → 5) EXPRESSION_UNIQUES (SEYİTOĞLU MİG-2b varyant genişlemesi).
  {
    // SEYİTOĞLU MİG-1 (20261031200000_desen_karti_varyant) — kodsuz reçeteler serbest.
    table: "product_recipes",
    index: "product_recipes_item_variant_uq",
    uniq: true,
    predicate: `("variantCode" IS NOT NULL)`,
    why: "ürün başına varyant kodu (V01) tekil; kodsuz (renk) reçeteleri kısıta girmez",
  },
  {
    table: "yarn_cost_prices",
    index: "yarn_cost_prices_active_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "iplik başına TEK AKTİF maliyet fiyatı (damgalı geçmiş kısıta girmez)",
  },
  {
    table: "finishing_rates",
    index: "finishing_rates_active_code_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "apre tarifesi kodu başına TEK AKTİF sürüm (damgalı geçmiş kısıta girmez)",
  },
  {
    table: "cost_formulas",
    index: "cost_formulas_active_code_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "ek maliyet formülü kodu başına TEK AKTİF sürüm (damgalı geçmiş kısıta girmez)",
  },
  // 2026-08-14 — sağlamlık paketi (migration 20260814110200_saglamlik_paketi).
  // Storno bağı: bir defter satırı EN FAZLA BİR KEZ terslenebilir.
  {
    table: "cari_transactions",
    index: "cari_transactions_reversesTxnId_key",
    uniq: true,
    predicate: `("reversesTxnId" IS NOT NULL)`,
    why: "çift storno P2002→409; null-yoğun kolon → partial",
  },
  // Kasa/banka dönem kapanışı — cari_period_close_active_uq'nun hesap-bazlı
  // ikizleri. `reopenedAt IS NULL`: yeniden açılan dönem anahtarı bırakır;
  // hesap kolonu predicate'te: XOR gereği yarısı NULL, index kendi tarafını taşır.
  {
    table: "cash_period_closes",
    index: "cash_period_close_box_active_uq",
    uniq: true,
    predicate: `(("reopenedAt" IS NULL) AND ("cashBoxId" IS NOT NULL))`,
    why: "kasa+dönem başına TEK AKTİF kapanış",
  },
  {
    table: "cash_period_closes",
    index: "cash_period_close_bank_active_uq",
    uniq: true,
    predicate: `(("reopenedAt" IS NULL) AND ("bankAccountId" IS NOT NULL))`,
    why: "banka+dönem başına TEK AKTİF kapanış",
  },
  // orders
  { table: "orders", index: "orders_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "idempotency" },
  // system_logs — audit defterinin en çok yazılan tablosu (n_tup_ins=68.800).
  // Perf turu 2026-09-05 (migration 20260905170000): index (category, createdAt)
  // olarak KALDI, yalnız PARTIAL'a daraltıldı. DOMAIN satırları toplamın %97,5'i
  // ve o yolda index ZATEN seçilmiyordu (createdAt index'i kazanıyor) → 3.600 kB
  // → 56 kB ve DOMAIN insert'leri artık bu ağaca hiç yazmıyor.
  // ⚠️ `SystemLogCategory` KAPALI enum (DOMAIN/AUTH/SYSTEM); dördüncü bir değer
  // eklenirse predicate onu dışarıda bırakır — enum reçetesi buraya da uğramalı.
  { table: "system_logs", index: "system_logs_category_createdAt_idx", uniq: false, predicate: `(category = ANY (ARRAY['AUTH'::"SystemLogCategory", 'SYSTEM'::"SystemLogCategory"]))`, why: "Sistem Kayıtları sayfası yalnız AUTH/SYSTEM sorar; DOMAIN %97,5'lik ölü ağırlıktı (ÖLÇÜM: 3.600 kB → 56 kB, AUTH sorgusu 57 → 47 buffer)" },
  { table: "orders", index: "orders_active_createdAt_idx", uniq: false, predicate: `(status <> 'CANCELLED'::"OrderStatus")`, why: "varsayılan liste sıralaması: panel iptalleri gizler (hideCancelled), o yüzden (status, createdAt) bileşiği ordering veremez — 30 günlük tarih penceresi kaldırıldıktan sonra tek koruma bu" },
  // swatch_stock_reductions
  { table: "swatch_stock_reductions", index: "swatch_stock_reductions_clientToken_key", uniq: true, predicate: `("clientToken" IS NOT NULL)`, why: "kartela stok-düşüm idempotency" },
  // batches
  { table: "batches", index: "batches_splitFromId_idx", uniq: false, predicate: `("splitFromId" IS NOT NULL)`, why: "null-yoğun FK" },
  { table: "batches", index: "batches_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK" },
  // ana veri birleştirme soy bağı (migration 20260819210000) — Batch emsalinin
  // dört ana-veri varlığına taşınması. Birleşmiş kayıt İSTİSNADIR (binlerce
  // satırda bir avuç) ve sorgu yolu daima "şu survivor'ın çocukları".
  { table: "customers", index: "customers_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK (birleştirme tombstone'u seyrek)" },
  { table: "items", index: "items_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK (birleştirme tombstone'u seyrek)" },
  { table: "items", index: "items_warpSpecId_idx", uniq: false, predicate: `("warpSpecId" IS NOT NULL)`, why: "null-yoğun FK (çözgü kartı bağı Faz 1b'de yazılacak; devere kapalıyken kalıcı olarak boş)" },
  { table: "colors", index: "colors_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK (birleştirme tombstone'u seyrek)" },
  { table: "subcontractors", index: "subcontractors_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK (birleştirme tombstone'u seyrek)" },
  // AD MÜKERRERİ DB SEDDİ (D3/B6, 2026-08-21 — migration 20260821150000_name_fold_unique_live):
  // şemada `@@unique([nameFold])` (index↔unique farkı drift sayılır), DB'de PARTIAL —
  // tombstone (mergedIntoId IS NOT NULL) aynı katlanmış adı meşru olarak taşır, predicate onu
  // dışarıda bırakır. RENK BİLİNÇLİ YOK (foldColorNameForCompare, JS guard). `uniq` düşerse
  // "SED KAYBOLDU" — uygulama bekçisi (check-then-act) yarış/atlama yollarını kapatmaz.
  // ⚠️ YUMUŞAK KAPI (2026-08-22): migration mükerrer varken bu index'leri ATLAR. PROD'da
  // temizlik bitene dek bu üç satır KIRMIZI olabilir ve bu BİLEREK böyle — "enforce bekliyor"
  // sinyali (çözüm: mükerrerleri birleştir → migration dosyasını yeniden koş). Dev/CI temiz.
  { table: "customers", index: "customers_nameFold_key", uniq: true, predicate: `("mergedIntoId" IS NULL)`, why: "ad mükerreri DB seddi — tombstone hariç (prod'da eksikse: temizlik + enforce bekliyor)" },
  { table: "items", index: "items_nameFold_key", uniq: true, predicate: `("mergedIntoId" IS NULL)`, why: "ad mükerreri DB seddi — tombstone hariç (prod'da eksikse: temizlik + enforce bekliyor)" },
  // Hizmet kartı ayrımı (20261107202906_service_items_split): items emsali, taşınan mezar taşları hariç.
  { table: "service_items", index: "service_items_nameFold_key", uniq: true, predicate: `("mergedIntoId" IS NULL)`, why: "hizmet adı mükerreri DB seddi — tombstone hariç" },
  { table: "service_items", index: "service_items_mergedIntoId_idx", uniq: false, predicate: `("mergedIntoId" IS NOT NULL)`, why: "null-yoğun FK (taşınan birleşme soyu seyrek)" },
  { table: "subcontractors", index: "subcontractors_nameFold_key", uniq: true, predicate: `("mergedIntoId" IS NULL)`, why: "ad mükerreri DB seddi — tombstone hariç (prod'da eksikse: temizlik + enforce bekliyor)" },
  // Alıcı kataloğu (20261110150000): sahip başına katlanmış ad tekil, mezar taşı hariç (customers emsali).
  { table: "customer_consignees", index: "customer_consignees_customerId_nameFold_key", uniq: true, predicate: `("mergedIntoId" IS NULL)`, why: "alıcı adı mükerreri DB seddi (sahip başına) — tombstone hariç; ensure ON CONFLICT bu index'e dayanır" },
  // quality_grades — üretim rolü seddi (2026-09-13, karar ①, migration
  // 20260913120000). PREDICATE'te `isActive` VAR: pasif satır rolünü TARİH
  // olarak taşır, yoksa "1.KALITE'yi pasifleştirip 1K koy" geçişi önce eski
  // rolü null'lamayı zorunlu kılardı. YUMUŞAK KAPI: mükerrer aktif rol varsa
  // migration index'i atlar → burası kırmızı verir ve "enforce bekliyor" der.
  {
    table: "quality_grades",
    index: "quality_grades_role_key",
    uniq: true,
    predicate: `((role IS NOT NULL) AND "isActive")`,
    why: "rol başına tek AKTİF kalite — 'fire yaz' dendiğinde hangi satır yazılacağı tekil olsun",
  },
  // label_templates / variants — şema-DIŞI unique'ler
  { table: "label_templates", index: "label_templates_one_default_per_kind", uniq: true, predicate: `("isDefault" = true)`, why: "kind başına TEK varsayılan şablon" },
  { table: "label_template_variants", index: "label_template_variants_one_primary", uniq: true, predicate: `("isPrimary" = true)`, why: "şablon başına TEK primary varyant" },
  // defect_types — şema-DIŞI partial unique (migration 20260914096000): kurulumda TEK varsayılan hata tipi;
  // tipsiz hata girişi ona düşer, düz unique olsaydı `false` satırları çakışırdı (karar A, 2026-09-14).
  { table: "defect_types", index: "defect_types_one_default", uniq: true, predicate: `("isDefault" = true)`, why: "kurulumda TEK varsayılan hata tipi" },
  // fabric_property_values — oie-a (2026-11-02): kurşun gramaj tablosunda çeşit başına TEK varsayılan.
  { table: "fabric_property_values", index: "fabric_property_values_default_uq", uniq: true, predicate: `"isDefault"`, why: "çeşit başına TEK varsayılan değer" },
  // traveler_card_templates — şema-DIŞI unique. PARTIAL olması ZORUNLU: düz unique
  // olsaydı `isDefault=false` de benzersiz sayılır, sistemde toplam iki şablon tutulabilirdi.
  { table: "traveler_card_templates", index: "traveler_card_templates_isDefault_key", uniq: true, predicate: `("isDefault" = true)`, why: "sistemde TEK varsayılan refakat kartı şablonu" },
  // work_sessions — şema-DIŞI unique'ler
  { table: "work_sessions", index: "work_sessions_active_machine_uq", uniq: true, predicate: `(("endedAt" IS NULL) AND ("machineId" IS NOT NULL))`, why: "makine başına TEK aktif oturum" },
  { table: "work_sessions", index: "work_sessions_active_device_uq", uniq: true, predicate: `("endedAt" IS NULL)`, why: "cihaz başına TEK aktif oturum" },
  // machine_runs — şema-DIŞI iki unique (2026-09-13, dokuma P2, migration
  // 20260913220000). ⚠️ Anahtar `machineId` YALNIZ DEĞİL: çift enli tezgah yan
  // yana iki ayrı kumaş koşar. Tek hatlı makinede `productionLineNo` sabit 1'dir
  // ⇒ reddedilen küme `work_sessions` emsaliyle aynı şekli korur.
  // ⚠️ `revokedAt IS NULL` yüklemi İKİSİNDE DE ŞART — geri alınmış koşum sedde
  //    yer işgal etmemeli. Silme guard'ındaki TERS yön bilinçlidir (ayrı soru);
  //    gerekçeler `guarded-hard-remove.ts` → `machineRunCount`ta yan yana.
  {
    table: "machine_runs",
    index: "machine_runs_one_open_per_prod_line_uq",
    uniq: true,
    predicate: `(("endedAt" IS NULL) AND ("revokedAt" IS NULL))`,
    why: "üretim hattı başına TEK açık koşum — randımanın paydası tekil olsun",
  },
  {
    table: "machine_runs",
    index: "machine_runs_natural_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "doğal anahtar: aynı hatta aynı anda iki koşum açılırsa karnenin donmuş paydasının hangisinden geldiği belirsizleşir",
  },
  // machine_stop_events — şema-dışı üç partial (2026-09-13, dokuma P2b-1,
  // migration 20260913240000). ⚠️ `revokedAt IS NULL` yüklemi İKİ SEDDE DE ŞART:
  // geri alınmış duruş yer işgal etmez, yoksa yeni duruş açılamaz ve yeniden
  // gönderim sonsuza dek reddedilirdi. Silme guard'larındaki ters yönle
  // çelişmez — sed "şu an açık mı", guard "iş yapıldı mı" diye sorar.
  // warp_beam_events — devere 1b (2026-09-14, migration 20260914125000): bir levent bir kez doğar;
  // yüklem "aktif" TAŞIMAZ — iptal edilen yeniden sarılmaz, YENİ levent açılır.
  {
    table: "warp_beam_events",
    index: "warp_beam_events_one_wound_uq",
    uniq: true,
    predicate: `((kind)::text = 'WOUND'::text)`,
    why: "levent başına TEK WOUND — doğuş gerçekleri bir kez yazılır",
  },
  // F1 (2026-09-14, migration 20260914171000): fason sevk kalemi bir kez çıkar; iptali sevk iptalidir,
  // kalem yeniden çıkmaz — dönüş (RETURNED_IN) tekrarlanabilir olduğundan yüklem YALNIZ SHIP_OUT'tur.
  {
    table: "warp_beam_events",
    index: "warp_beam_events_ship_out_item_uq",
    uniq: true,
    predicate: `((kind)::text = 'SHIP_OUT'::text)`,
    why: "kalem başına TEK SHIP_OUT — aynı levent aynı sevkten iki kez çıkamaz",
  },
  // Devere ek C1 (migration 20261121090100): reddedilen sarımın en çok BİR canlı yeniden sarımı; iptal edilen sarım bağı serbest bırakır.
  {
    table: "warp_beams",
    index: "warp_beams_rework_of_live_uq",
    uniq: true,
    predicate: `(("reworkOfBeamId" IS NOT NULL) AND (status <> 'CANCELLED'::"WarpBeamStatus"))`,
    why: "reddedilen sarım başına TEK canlı yeniden sarım — eşzamanlı iki kabulün seddi (receive-rework.ts)",
  },
  // G1 (2026-09-15, migration 20260915023000): iplik kalemi bir kez çıkar; dönüş (SUBCONTRACT_RETURN) kısmi ve
  // tekrarlanabilir olduğundan yüklem YALNIZ SUBCONTRACT_OUT'tur (F1 ship_out_item_uq ikizi).
  {
    table: "yarn_movements",
    index: "yarn_movements_subcontract_out_uq",
    uniq: true,
    predicate: `(kind = 'SUBCONTRACT_OUT'::"YarnMovementKind")`,
    why: "kalem başına TEK fason iplik çıkışı — yarış/replay ikinci çıkışı DB'de düşer",
  },
  // Genel fason F5 (2026-11-08, migration 20261108101550): emanet çıkış kalemi bir kez çıkar (ship_out_item_uq ikizi).
  {
    table: "warp_beam_events",
    index: "warp_beam_events_ship_to_owner_item_uq",
    uniq: true,
    predicate: `((kind)::text = 'SHIP_TO_OWNER'::text)`,
    why: "emanet çıkış kalemi başına TEK SHIP_TO_OWNER — aynı levent aynı belgeden iki kez çıkamaz",
  },
  {
    table: "yarn_movements",
    index: "yarn_movements_consignment_out_uq",
    uniq: true,
    predicate: `(kind = 'CONSIGNMENT_OUT'::"YarnMovementKind")`,
    why: "emanet çıkış kalemi başına TEK iplik çıkışı — yarış/replay ikinci çıkışı DB'de düşer",
  },
  // Faz 3 (2026-09-14, migration 20260914180200): bir yuvada tek BAĞLI levent; yüklem yalnız MOUNTED
  // (sökülen levent yuvayı bırakır, kolonlar NULL'lanır — `warp_beams_mounted_ck` ikiliyi bağlar).
  {
    table: "warp_beams",
    index: "warp_beams_machine_position_uq",
    uniq: true,
    predicate: `(status = 'MOUNTED'::"WarpBeamStatus")`,
    why: "makine × yuva başına TEK bağlı levent — yarışta P2002 → 409 WARP_SLOT_BUSY (ikinci hat)",
  },
  {
    table: "machine_stop_events",
    index: "machine_stops_one_open_per_machine_uq",
    uniq: true,
    predicate: `(("endedAt" IS NULL) AND ("revokedAt" IS NULL))`,
    why: "makine başına TEK açık duruş — süre iki kez sayılmasın",
  },
  {
    table: "machine_stop_events",
    index: "machine_stops_key_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "replay seddi: anahtar ajan üretimi TOKEN'dır, saat değil — aynı duruş saat kaysa da TEK satır",
  },
  {
    table: "machine_stop_events",
    index: "machine_stops_signal_key_uq",
    uniq: true,
    predicate: `(("signalStopKey" IS NOT NULL) AND ("revokedAt" IS NULL))`,
    why: "sahiplenme replay seddi (K1): kartın anahtarı makine başına tek canlı satırı gösterir",
  },
  {
    table: "machine_stop_events",
    index: "machine_stops_duty_idx",
    uniq: false,
    predicate: `("requiresReason" AND ("reasonCode" IS NULL) AND ("revokedAt" IS NULL))`,
    why: "sınıflandırma kuyruğu — sebebi bekleyen duruşlar taraması",
  },
  // Perf-1 B1 (migration 20261012200000): şemada düz @@index, DB'de partial (drift-free desen).
  {
    table: "machine_stop_events",
    index: "machine_stop_events_open_window_idx",
    uniq: false,
    predicate: `("revokedAt" IS NULL)`,
    why: "salon canlı duruş penceresi (endedAt IS NULL OR > gün başı) — 5 sn'lik yoklama tabloyu taramasın",
  },
  // Dokuma alarm motoru (Faz A1, migration 20261011090000): motorun iki eşzamanlı turu aynı
  // kademeyi İKİ KEZ çaldıramaz (ON CONFLICT DO NOTHING).
  {
    table: "loom_alarm_events",
    index: "loom_alarm_events_tier_uq",
    uniq: true,
    predicate: `(kind = ANY (ARRAY['RAISED'::"LoomAlarmEventKind", 'TIER_SKIPPED'::"LoomAlarmEventKind"]))`,
    why: "alarm başına her kademe en çok bir kez çalar/atlanır — çift bildirim seddi",
  },
  // Dokuma alarm sorumluları (A4, migration 20261011200000): kaldırılmamış tanım tekildir (kilit gerekmez).
  {
    table: "hall_shift_responsibles",
    index: "hall_shift_responsibles_live_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "hol × vardiya × kademe × kişi için tek canlı sorumlu ataması — çift atama seddi",
  },
  {
    table: "hall_shift_duty_overrides",
    index: "hall_shift_duty_overrides_live_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "vardiya penceresi × hol × kademe × kişi için tek canlı nöbet değişikliği",
  },
  {
    table: "loom_alarm_tier_rules",
    index: "loom_alarm_tier_rules_live_uq",
    uniq: true,
    predicate: `("revokedAt" IS NULL)`,
    why: "kademe başına aynı alıcı kuralı tek (NULLS NOT DISTINCT)",
  },
  {
    table: "machine_stop_code_maps",
    index: "machine_stop_code_maps_live_uq",
    uniq: true,
    predicate: `"isActive"`,
    why: "kart tipi × ham kod × tezgah (NULL = genel) için tek canlı eşleme (NULLS NOT DISTINCT); pasif satır yer işgal etmez",
  },
  // Cihaz eşleme v2 (D1, migration 20261024025530_cihaz_baglama): bir donanım tek CANLI satıra bağlı;
  // birleşmiş kopya (mergedIntoId dolu) aynı özeti taşıyabilir.
  {
    table: "devices",
    index: "devices_hw_digest_live_uq",
    uniq: true,
    predicate: `(("hwDigest" IS NOT NULL) AND ("mergedIntoId" IS NULL))`,
    why: "aynı donanımdan eşzamanlı iki announce iki canlı satır açamasın; birleşmiş kopyalar özeti korusun",
  },
  // print_jobs (izlenebilirlik A1): hata süzgeci + "en çok hata veren yazıcı" yalnız HATA satırlarını tarar.
  {
    table: "print_jobs",
    index: "print_jobs_hata_createdAt_idx",
    uniq: false,
    predicate: `((status)::text = 'HATA'::text)`,
    why: "yazdırma geçmişinde hata süzgeci ve özet şeridinin hata sayımı tüm telemetriyi taramasın",
  },
  // request_traces (izlenebilirlik B1, migration 20261024091047): "reddedilen istekler" süzgeci yalnız hata satırlarını tarar.
  {
    table: "request_traces",
    index: "request_traces_hata_createdAt_idx",
    uniq: false,
    predicate: `(status >= 400)`,
    why: "istek başlığında reddedilen istek süzgeci tüm telemetriyi taramasın",
  },
  // Bildirim çekirdeği (N1-SEMA, migration 20261024023840): dağıtıcının birleştirme hedefi ve koşul açma seddi.
  {
    table: "notification_inbox",
    index: "notification_inbox_open_group_uq",
    uniq: true,
    predicate: `("resolvedAt" IS NULL)`,
    why: "açık satırda kişi × konu tek — dağıtıcının ON CONFLICT birleştirme hedefi; düşerse aynı konu çoğalır, sayaç kaybolur",
  },
  {
    table: "notification_conditions",
    index: "notification_conditions_open_uq",
    uniq: true,
    predicate: `("resolvedAt" IS NULL)`,
    why: "açık koşul tür × konu başına tek — tarayıcının ON CONFLICT DO NOTHING seddi, çift ACILDI yok",
  },
  // Push köprüsü P3 (migration 20261113170000): kutu satırı başına tek canlı dürt.
  {
    table: "patron_push_nudges",
    index: "patron_push_nudges_live_inbox_uq",
    uniq: true,
    predicate: `((state)::text = ANY ((ARRAY['BEKLIYOR'::character varying, 'GONDERILIYOR'::character varying])::text[]))`,
    why: "kutu satırı başına en çok bir canlı dürt — dağıtıcının ON CONFLICT DO NOTHING hedefi; düşerse birleşen her olay ayrı dürt doğurur",
  },
  {
    table: "notification_outbox",
    index: "notification_outbox_pending_idx",
    uniq: false,
    predicate: `("processedAt" IS NULL)`,
    why: "dağıtıcı süpürmesi yalnız işlenmemiş kuyruğu tarasın (işlenmiş satırlar indekse girmez)",
  },
  // e-İrsaliye (E1-SEMA, migration 20261024081108): kaynak başına tek canlı kayıt.
  {
    table: "e_irsaliyeler",
    index: "e_irsaliyeler_kaynak_canli_key",
    uniq: true,
    predicate: `(status <> ALL (ARRAY['IPTAL'::"EIrsaliyeStatus", 'REDDEDILDI'::"EIrsaliyeStatus"]))`,
    why: "kaynak (sevkiyat) başına TEK canlı e-İrsaliye — düşerse aynı sevke iki numara/ETTN doğar; IPTAL/REDDEDILDI yer işgal etmez",
  },
  // Rapor v2 çekirdeği (R1-SEMA, migration 20261024135624): "varsayılan ön ayar" seddi.
  {
    table: "report_presets",
    index: "report_presets_one_default_uq",
    uniq: true,
    predicate: `("isDefault" = true)`,
    why: "kullanıcı başına rapor başına tek varsayılan ön ayar — düşerse iki varsayılan yarışır, rapor hangi parametreyle açılacağını dizi sırasına bırakır",
  },
  // bildirim: tercih katmanı (N4-SEMA, migration 20261025160000) — kişi × kayıt başına tek takip satırı.
  {
    table: "record_follows",
    index: "record_follows_user_order_uq",
    uniq: true,
    predicate: `("orderId" IS NOT NULL)`,
    why: "kişi × sipariş tek takip — oluşturanın otomatik takibi ON CONFLICT DO NOTHING ile BIRAKTI'yı ezmez; düşerse çift satır, çift bildirim",
  },
  {
    table: "record_follows",
    index: "record_follows_user_work_order_uq",
    uniq: true,
    predicate: `("workOrderId" IS NOT NULL)`,
    why: "kişi × iş emri tek takip — aynı ON CONFLICT hedefi",
  },
  {
    table: "record_follows",
    index: "record_follows_user_weaving_order_uq",
    uniq: true,
    predicate: `("weavingOrderId" IS NOT NULL)`,
    why: "kişi × dokuma işi tek takip — aynı ON CONFLICT hedefi",
  },
  // bildirim: kişisel tercih profilleri (migration 20261115120000) — kişi başına canlı ad tekil, harf duyarsız.
  {
    table: "notification_preference_profiles",
    index: "notification_preference_profiles_user_name_live_uq",
    uniq: true,
    predicate: `("archivedAt" IS NULL)`,
    why: "kişi başına aynı adla tek canlı profil (\"Gece\" iki kez kaydedilip hangisi uygulanacağı belirsiz kalmasın); silinen ad yeniden kullanılabilir",
  },
  // ⚠️ `machine_runs_clientToken_key` BURAYA GİRMEZ — o düz (partial olmayan) bir
  //    unique ve şemadaki `@unique`ten doğuyor; `weaving_orders_clientToken_key`
  //    emsali. PG düz unique'te de çok sayıda NULL'a izin verir.
];

// ─────────────────────────────────────────────────────────────────────────────
// 2) CHECK CONSTRAINTLER (7) — migration 20260708120000_faz4_db_constraint_hardening
//    `NOT VALID` eklenip sonra VALIDATE edildiler → `convalidated` da doğrulanır
//    (validate edilmemiş bir CHECK eski satırları korumaz).
// ─────────────────────────────────────────────────────────────────────────────
// `notValid` = BİLİNÇLİ yumuşak kapı: kısıt YENİ ve GÜNCELLENEN satırları zorlar
// ama eski ihlalleri geçmişte bırakır. Gerekçesi ZORUNLU (`why`) — çünkü "NOT
// VALID kalmış, VALIDATE etmeyi unutmuşuz" ile "bilerek yumuşak" arasındaki fark
// yalnız burada yazılıdır. Temizlik bitince girdiyi sil, `VALIDATE` et.
const CHECK_CONSTRAINTS: Array<{ table: string; name: string; notValid?: string; onarim?: string }> = [
  { table: "rolls", name: "rolls_currentQty_nonneg" },
  // Varsayılan süperadmin (2026-10-11): ortak parolayla doğuş yalnız sistem hesabında; değişim doğuştan önce olamaz.
  { table: "users", name: "users_default_password_system_only" },
  { table: "users", name: "users_default_password_change_order" },
  // G1: mühür yalnız sistem hesabında durabilir (bayrak düşerse mühür de düşer).
  { table: "users", name: "users_system_account_seal_only_system" },
  // Web 2FA iki katman (2026-11-01): sistem hesabı web girişi kodunu kapatamaz.
  { table: "users", name: "users_web_totp_opt_out_not_system_check" },
  // Güvenilir cihaz (2026-11-01): yalnız HMAC özeti · iptal çifti + kapalı sebep · süre doğuştan sonra.
  { table: "trusted_devices", name: "trusted_devices_token_hash_format_check" },
  { table: "trusted_devices", name: "trusted_devices_revoke_pair_check" },
  { table: "trusted_devices", name: "trusted_devices_revoke_reason_check" },
  { table: "trusted_devices", name: "trusted_devices_expiry_check" },
  // K-A3b (2026-09-25): göç satırının kaynağı yalnız preEpoch satırında ve kapalı kümeden.
  { table: "roll_status_events", name: "roll_status_events_pre_epoch_source_check" },
  { table: "rolls", name: "rolls_initialQty_nonneg" },
  { table: "rolls", name: "rolls_weightKg_nonneg" },
  // S1 (2026-10-21, D11): doff bağı ∧ iş bağı aynı anda olamaz — `weavingOrderId` yalnız doff'suz A-yolunda dolar.
  { table: "rolls", name: "rolls_weaving_order_xor_ck" },
  // 2026-10-24: istasyonun varsayılan etiket adedi 1–5 ya da NULL (`label-copies.helper.ts`).
  { table: "stations", name: "stations_default_label_copies_range" },
  { table: "order_lines", name: "order_lines_quantity_pos" },
  { table: "order_lines", name: "order_lines_shippedQty_nonneg" },
  // 2026-11-11 (K4): satır sevk toleransı NULL ya da 0..50 (`order-status.helper.ts`).
  { table: "order_lines", name: "order_lines_tolerance_pct_range" },
  { table: "manifests", name: "manifests_source_shape" },
  { table: "sacks", name: "sacks_weightKg_nonneg" },
  // Çuvalsız sevk: SACK-dışı birim tartı/parti taşımaz, araba no yalnız CART'ta, SACK çözülmez.
  { table: "sacks", name: "sacks_load_unit_shape" },
  { table: "sacks", name: "sacks_retired_shape" },
  { table: "work_order_steps", name: "work_order_steps_time_order" },
  // K29 (2026-11-03): adım kökeni yalnız NULL (plan) ya da 'SCAN' (okutmayla sahada eklendi).
  { table: "work_order_steps", name: "work_order_steps_addedVia_check" },
  // 2026-07-31 denetimi (A6+G-9) — migration 20260731120000_audit_check_hardening:
  { table: "roll_movements", name: "roll_movements_qtyIn_nonneg" },
  { table: "roll_movements", name: "roll_movements_qtyOut_nonneg" },
  { table: "roll_movements", name: "roll_movements_weightIn_nonneg" },
  { table: "roll_movements", name: "roll_movements_weightOut_nonneg" },
  // Depo defteri STOK defterine dönüştü (2026-09-12): anlamsız satır artık
  // helper'ın sessiz atlamasına değil DB seddine takılır (tasarım §D7).
  { table: "warehouse_movements", name: "warehouse_movements_qty_positive" },
  { table: "warehouse_movements", name: "warehouse_movements_direction_present" },
  { table: "roll_errors", name: "roll_errors_startMeter_nonneg" },
  { table: "sack_allocations", name: "sack_allocations_qty_pos" },
  { table: "subcontractor_direct_ship_allocations", name: "subcontractor_direct_ship_allocations_qty_pos" },
  { table: "work_order_to_order_lines", name: "work_order_to_order_lines_allocatedQty_nonneg" },
  // 2026-09-12 (devere Faz 1a) — migration 20260912120100_devere_warp_spec:
  // tel adedi devere formülünün ilk çarpanıdır (`kg = tel × denye × metre / 9e6`);
  // sıfır/negatif tel sessizce sıfır kg üretirdi.
  // devere 1b (2026-09-14, migration 20260914125000): levent + olay defteri + iplik bağı.
  { table: "warp_beams", name: "warp_beams_planned_length_positive" },
  { table: "warp_beams", name: "warp_beams_origin_party_ck" },
  // devere ek B1 (2026-11-20, migration 20261120165100): levent gövdesi sahip/ölçü/yer + olay türü/ters bağı.
  { table: "beam_bodies", name: "beam_bodies_owner_ck" },
  { table: "beam_bodies", name: "beam_bodies_dims_ck" },
  { table: "beam_bodies", name: "beam_bodies_location_ck" },
  { table: "beam_body_events", name: "beam_body_events_kind_ck" },
  { table: "beam_body_events", name: "beam_body_events_from_ck" },
  { table: "beam_body_events", name: "beam_body_events_reverses_ck" },
  // Devere ek B2: sevk bağı yalnız SHIP_EMPTY · iade belgesi iptal üçlüsü.
  { table: "beam_body_events", name: "beam_body_events_dispatch_ck" },
  { table: "beam_body_returns", name: "beam_body_returns_cancel_ck" },
  // Devere ek C1 (migration 20261121090100): yeniden sarım bağı · ret belgesi iptal üçlüsü/sebep · foto boyu.
  { table: "warp_beams", name: "warp_beams_rework_ck" },
  { table: "warp_beams", name: "warp_beams_receive_doc_ck" }, // devere ek E1: belgeye bağlı sarım kabul anahtarı taşır
  { table: "warping_beam_rejections", name: "warping_beam_rejections_cancel_ck" },
  { table: "warping_beam_rejections", name: "warping_beam_rejections_reason_ck" },
  { table: "warping_beam_rejection_photos", name: "warping_beam_rejection_photos_size_ck" },
  // Devere ek B3: gövde durumu ↔ üstündeki sarım · sarım bağı yalnız sarım türlü olaylarda.
  { table: "beam_bodies", name: "beam_bodies_current_warp_ck" },
  { table: "beam_body_events", name: "beam_body_events_warp_ck" },
  { table: "beam_body_events", name: "beam_body_events_warp_allowed_ck" }, // devere ek P: sarım dolu ⇒ sarım türü ∨ RETURN_EMPTY
  { table: "warp_beam_events", name: "warp_beam_events_kind_ck" },
  { table: "warp_beam_events", name: "warp_beam_events_length_positive" },
  { table: "warp_beam_events", name: "warp_beam_events_cancel_link_ck" },
  { table: "warp_beam_events", name: "warp_beam_events_wound_facts_ck" },
  // F1 (2026-09-14, migration 20260914171000): fason türü ⇔ kalem bağı (iki yönlü) · kalem tür ⇔ bağ XOR'u.
  { table: "warp_beam_events", name: "warp_beam_events_fason_item_ck" },
  // Faz 3 (2026-09-14, migration 20260914180200): MOUNTED ⇔ (makine ∧ yuva) durum kolonunda ve olayda; yuva ≥ 1; kurulum dk ≥ 0.
  { table: "warp_beams", name: "warp_beams_mounted_ck" },
  { table: "warp_beam_events", name: "warp_beam_events_mounted_ck" },
  { table: "warp_beam_events", name: "warp_beam_events_mount_position_positive" },
  { table: "warp_beam_events", name: "warp_beam_events_setup_minutes_nonneg" },
  // Faz 4 (2026-09-15, migration 20260915030000): take-up 0 ≤ x < 100 (çözgü = kumaş ÷ (1 − x/100) bölen sıfırlanamaz).
  { table: "warp_specs", name: "warp_specs_take_up_pct_range" },
  // oie-a (2026-11-02): kurşun gram fiyatı para birimiyle birlikte, >= 0; gramaj > 0; varsayılan değer aktif.
  { table: "cari_accounts", name: "cari_accounts_kursun_gram_price_ck" },
  { table: "stations", name: "stations_kursun_gram_price_ck" },
  // K14: gram fiyatı sürümü — sahip tam biri (istasyon XOR cari) · fiyat >= 0 ve para birimiyle birlikte.
  { table: "kursun_gram_price_versions", name: "kursun_gram_price_versions_owner_ck" },
  { table: "kursun_gram_price_versions", name: "kursun_gram_price_versions_price_ck" },
  { table: "fabric_property_values", name: "fabric_property_values_amount_ck" },
  { table: "fabric_property_values", name: "fabric_property_values_default_active_ck" },
  { table: "subcontractor_dispatch_items", name: "subcontractor_dispatch_items_kind_ref_ck" },
  // G2 fason dokuma (2026-09-14): başlık iş emri adımı XOR dokuma işi; D4b (2026-11-17) üçüncü kol devere siparişi — tam biri, birincil kapı serviste
  { table: "subcontractor_dispatches", name: "subcontractor_dispatches_header_ck" },
  // D4c (2026-11-18): kaynak mal kabul fişi bağı yalnız devere başlığında (doğrudan devere kabulü)
  { table: "subcontractor_dispatches", name: "subcontractor_dispatches_receipt_warping_ck" },
  { table: "subcontractor_receipts", name: "subcontractor_receipts_header_ck" },
  { table: "yarn_movements", name: "yarn_movements_warp_link_ck" },
  { table: "yarn_movements", name: "yarn_movements_warp_return_reason_ck" },
  // G1 fason iplik (2026-09-15): SUBCONTRACT_* ⇔ kalem bağı (warp_link ikizi) · dönüşte sebep zorunlu.
  { table: "yarn_movements", name: "yarn_movements_fason_link_ck" },
  // Genel fason dalga-2 şema öncüsü (migration 20261108101550): emanet çıkış defter bağları.
  { table: "yarn_movements", name: "yarn_movements_consignment_link_ck" },
  { table: "warp_beam_events", name: "warp_beam_events_consignment_item_ck" },
  { table: "consignment_dispatches", name: "consignment_dispatches_cancel_ck" },
  { table: "consignment_dispatch_items", name: "consignment_dispatch_items_kind_ref_ck" },
  { table: "consignment_dispatch_items", name: "consignment_dispatch_items_qty_ck" },
  { table: "yarn_movements", name: "yarn_movements_fason_return_reason_ck" },
  // Devere Faz 2 (lot): bobin adedi bilgi alanı, null ya da pozitif.
  { table: "yarn_movements", name: "yarn_movements_bobbin_positive" },
  // Devere H1 (migration 20261120170850): koli/bobin adedi bilgi alanları, null ya da pozitif.
  { table: "yarn_movements", name: "yarn_movements_package_positive" },
  { table: "subcontractor_dispatch_items", name: "subcontractor_dispatch_items_package_positive" },
  { table: "subcontractor_dispatch_items", name: "subcontractor_dispatch_items_bobbin_positive" },
  // Vardiya karnesi (dokuma raporları Dilim 1, 2026-09-14, migration 20260914130000):
  // terimler saniye/atkı sayacı (negatif olamaz) · eşik pozitif · SEALED ⇒ kuşak ≥ 1 ∧
  // sealedAt dolu (claim atlanarak yazılmış satırın imzası) · kırılım sayaçları negatif olamaz.
  { table: "machine_shift_stats", name: "machine_shift_stats_terms_nonneg" },
  { table: "machine_shift_stats", name: "machine_shift_stats_threshold_pos" },
  { table: "machine_shift_stats", name: "machine_shift_stats_seal_ck" },
  { table: "machine_shift_stop_breakdowns", name: "machine_shift_stop_breakdowns_nonneg" },
  // Hat kırılımı (2026-09-15, migration 20260915010000): hat no ≥ 1 (MachineRun emsali) · sayaçlar negatif olamaz.
  { table: "machine_shift_line_stats", name: "machine_shift_line_stats_line_pos" },
  { table: "machine_shift_line_stats", name: "machine_shift_line_stats_nonneg" },
  { table: "warp_specs", name: "warp_specs_ends_positive" },
  { table: "warp_specs", name: "warp_specs_selvedge_sane" },
  { table: "warp_specs", name: "warp_specs_reed_positive" },
  // 2026-09-13 (dokuma P2) — migration 20260913220000_machine_run: üretim hattı
  // numarası 1'den küçük olamaz. ÜST sınır (makinenin `productionLineCount`'u)
  // burada kurulamaz — satırlar arası CHECK yoktur; o doğrulama P4'ün servis
  // kapısına borçtur ve orada `MachineSpec` ile birlikte iner.
  { table: "machine_runs", name: "machine_runs_productionLineNo_pos" },
  // 2026-09-13 (dokuma P3) — migration 20260913250000: top indirme defteri.
  // pieceCount >= 1 (sıfır parçalı doff bir doff değildir) · productionLineNo >= 1
  // (MachineRun emsali; üst sınır yine servis kapısında).
  { table: "doff_events", name: "doff_events_pieceCount_pos" },
  { table: "doff_events", name: "doff_events_productionLineNo_pos" },
  // 2026-09-13 (dokuma P4b) — migration 20260913235000: makinenin hat SAYISI.
  // ⚠️ Bu CHECK yalnız ALT sınırı tutar. ÜST sınır (`machine_runs.productionLineNo
  // <= machines.productionLineCount`) DB'de KURULAMAZ — satırlar arası CHECK yok;
  // o yüklem `services/helpers/production-line.helper.ts`te yaşar ve
  // `test_production_line` §1 onun DAVRANIŞINI ölçer (varlığını değil).
  { table: "machines", name: "machines_productionLineCount_pos" },
  { table: "machines", name: "machines_warp_beam_slots_nonneg" },
  // 2026-11-11 (Seyitoğlu temel) — migration 20261111170000: tezgâh plan alanları (NULL serbest).
  { table: "machines", name: "machines_plan_rpm_pos" },
  { table: "machines", name: "machines_plan_efficiency_range" },
  { table: "machines", name: "machines_max_working_width_pos" },
  // 2026-11-12 (Seyitoğlu 3. bölüm I2) — migration 20261112100000: iplik başına fire (0..50, yalnız YARN).
  { table: "items", name: "items_yarn_waste_pct_ck" },
  // 2026-11-21 (Seyitoğlu SY-a) — migration 20261121152314: iplik satın alma birimi (yalnız YARN) + adet/m (yalnız ADET, > 0).
  { table: "items", name: "items_yarn_purchase_unit_ck" },
  { table: "items", name: "items_yarn_pieces_per_m_ck" },
  // 2026-09-13 (dokuma yazma yüzeyi) — migration 20260913241000. P1 bilerek
  // erteledi ("kapısız CHECK, yazanı olmayan kısıt"); servisin 400'ü ilk hat,
  // bu CHECK son hat (çift yüklem). SUBCONTRACTED ⇔ subcontractorId DOLU.
  { table: "weaving_orders", name: "weaving_orders_party_ck" },
  // 2026-09-13 (dokuma P2b-1) — migration 20260913240000.
  // ⚠️ `shift_definitions_window_sane` üçü birden tutar: pencere gün içinde
  // başlar (0..1439) · süre POZİTİF · mola süreyi AŞMAZ. Üçü de POT'un (planlı
  // süre) girdisidir; sıfır süre paydayı sessizce çökertir, mola > süre negatif
  // POT üretir. ⚠️ `shift_instances_time_order` EŞİTLİĞİ de reddeder (sıfır
  // uzunluklu pencere randımanı 0/0'a düşürür); duruş tarafındaki kardeşi ise
  // eşitliğe İZİN VERİR (anlık duruş gerçek bir olaydır) — fark bilinçli.
  { table: "shift_definitions", name: "shift_definitions_window_sane" },
  { table: "shift_instances", name: "shift_instances_time_order" },
  { table: "machine_stop_events", name: "machine_stop_events_time_order" },
  { table: "machine_stop_events", name: "machine_stop_events_durationSec_nonneg" },
  // 2026-09-13 (dokuma P2b-2) — migration 20260913243000, CANLI tabloya CHECK.
  // İki ayak: MACHINE_STOP ise `stopLossClass` NOT NULL ve <> 'MINOR' (MINOR bir
  // SÜRE sınıfıdır, sebep sınıfı değil). Katalog + job + bu CHECK aynı commit'te.
  { table: "reason_presets", name: "reason_presets_machine_class_chk" },
  // Tezgah Salonu (2026-10-10, migration 20261010130000): hedef süre yalnız MACHINE_STOP ∧
  // NON_SCHEDULED dışı ∧ 1..1440; duruşa donan hedef 1..1440 · pay 0..1440.
  { table: "reason_presets", name: "reason_presets_stop_target_chk" },
  // 2026-11-09 (migration 20261109165544): dolu istasyon türü kapsamı yalnız MACHINE_STOP (servis ikizi `resolveStationKinds`).
  { table: "reason_presets", name: "reason_presets_station_kinds_chk" },
  { table: "machine_stop_events", name: "machine_stop_events_escalation_chk" },
  // Dokuma alarm motoru (Faz A1, migration 20261011090000): kademe · plan aralıkları ·
  // üstlenme çift yüklemi (OPEN⇒yok, ACKED⇒var) · susturma çifti · terminal⇔closedAt ·
  // defter satırının tür↔kolon biçimi.
  { table: "loom_alarms", name: "loom_alarms_tier_ck" },
  { table: "loom_alarms", name: "loom_alarms_plan_ck" },
  { table: "loom_alarms", name: "loom_alarms_ack_ck" },
  { table: "loom_alarms", name: "loom_alarms_snooze_ck" },
  { table: "loom_alarms", name: "loom_alarms_closed_ck" },
  { table: "loom_alarm_events", name: "loom_alarm_events_shape_ck" },
  { table: "loom_alarm_events", name: "loom_alarm_events_recipient_mode_ck" },
  { table: "hall_shift_responsibles", name: "hall_shift_responsibles_ck" },
  { table: "hall_shift_duty_overrides", name: "hall_shift_duty_overrides_ck" },
  { table: "loom_alarm_tier_rules", name: "loom_alarm_tier_rules_ck" },
  // Patron bulutu gelen kutusu makbuzu (B3) — çift yüklem: ISLENDI ⇔ entityId dolu.
  { table: "cloud_inbox_receipts", name: "cloud_inbox_receipts_outcome_entity_chk" },
  { table: "subcontractor_dispatch_items", name: "subcontractor_dispatch_items_dispatchedQty_pos" },
  { table: "subcontractor_dispatch_items", name: "subcontractor_dispatch_items_dispatchedWeight_nonneg" },
  { table: "kartela_dispatch_items", name: "kartela_dispatch_items_dispatchedQty_pos" },
  { table: "kartela_dispatch_items", name: "kartela_dispatch_items_dispatchedWeight_nonneg" },
  { table: "kartela_receipt_items", name: "kartela_receipt_items_kartelaCount_pos" },
  { table: "swatch_stock_reductions", name: "swatch_stock_reductions_count_pos" },
  { table: "direct_shipments", name: "direct_shipments_totalQty_pos" },
  { table: "direct_shipments", name: "direct_shipments_rollCount_pos" },
  { table: "roll_returns", name: "roll_returns_qty_pos" },
  // 2026-11-23 ton grubu (migration 20261123100000_roll_shade_code) — biçim seddi.
  { table: "rolls", name: "rolls_shade_code_format_chk" },
  { table: "work_orders", name: "work_orders_stockprod_targetItem" },
  { table: "work_orders", name: "work_orders_customer_goods_customer_check" },
  // 2026-08-09 — sapma defteri (migration 20260809015353_roll_variance_ledger).
  // `qty` HER ZAMAN pozitif; yönü `kind` söyler. İşaretli sayı saklamak
  // "SUM(qty)" yazan her raporu sessizce yanlışlar (biri işareti dikkate alır,
  // diğeri almaz) ve bu yıllar sonra fark edilir.
  { table: "roll_variances", name: "roll_variances_qty_positive" },
  // 2026-10-24 — KQ-D4 (migration 20261024073000_kursun_gramaj_cesit): gramaj değeri
  // yalnız KURSUN_APPLIED satırında (D4-MIG6: + SUBCONTRACTOR_RETURNED dış brode deseni); özellik kendi kendisinin çeşidi olamaz.
  { table: "roll_operations", name: "roll_operations_property_value_ck" },
  // K4P-SEMA (migration 20261024170759) — 4 puan muayene seddi; bekçi `test_k4p_sema_sedleri`.
  { table: "roll_errors", name: "roll_errors_meter_ck" },
  { table: "roll_errors", name: "roll_errors_points_ck" },
  { table: "roll_errors", name: "roll_errors_inspection_ck" },
  { table: "defect_types", name: "defect_types_fixed_points_ck" },
  // Makine Karnesi (migration 20261129022542): tür varsayılanı tahmini puan 1–4.
  { table: "defect_types", name: "defect_types_estimated_points_ck" },
  { table: "items", name: "items_width_cm_ck" },
  { table: "roll_inspections", name: "roll_inspections_counts_ck" },
  { table: "roll_inspections", name: "roll_inspections_length_ck" },
  { table: "roll_inspections", name: "roll_inspections_width_ck" },
  { table: "roll_inspections", name: "roll_inspections_stamp_ck" },
  { table: "roll_inspections", name: "roll_inspections_revision_ck" },
  { table: "four_point_rule_sets", name: "four_point_rule_sets_scope_ck" },
  { table: "four_point_rule_bands", name: "four_point_rule_bands_max_score_ck" },
  // K4P-LAB (migration 20261025130000) — lab testi seddi; bekçi `test_lab_test`.
  { table: "lab_test_types", name: "lab_test_types_kind_ck" },
  { table: "lab_tests", name: "lab_tests_subject_ck" },
  { table: "lab_tests", name: "lab_tests_approved_ck" },
  { table: "lab_tests", name: "lab_tests_voided_ck" },
  { table: "lab_test_results", name: "lab_test_results_value_ck" },
  // K4P-SERT — sertifika sahipliği (OWN ⇔ partnerId NULL), iptal damgası ⇔ gerekçe, tarih sırası,
  // belge 5 MB + tür, müşteri spesifikasyonu sınır tutarlılığı.
  { table: "certificates", name: "certificates_holder_ck" },
  { table: "certificates", name: "certificates_revoked_ck" },
  { table: "certificates", name: "certificates_dates_ck" },
  { table: "certificate_files", name: "certificate_files_size_ck" },
  { table: "certificate_files", name: "certificate_files_mime_ck" },
  { table: "customer_lab_specs", name: "customer_lab_specs_bounds_ck" },
  // Gelen belge taslağı (D2, migration 20261029001000) — tarama 5 MB + tür/sha256, satır metrajı > 0 + güven 0..1,
  // başlık onay/iptal damgası ⇔ kişi (+ iptal gerekçesi). Bekçi `test_gelen_belge_taslak`.
  { table: "document_scans", name: "document_scans_size_ck" },
  { table: "document_scans", name: "document_scans_mime_ck" },
  // K28 fotoğraf saklama (migration 20261103092301): SİLİNDİ ⇔ content NULL. Bekçi `test_gelen_belge_foto_saklama` §5.
  { table: "document_scans", name: "document_scans_content_state_ck" },
  // K28 düzeltme (migration 20261103122524): kutu çerçevesi ikisi birlikte ve pozitif. Bekçi `test_gelen_belge_foto_saklama` §5.
  { table: "document_scans", name: "document_scans_rect_frame_ck" },
  { table: "customer_delivery_note_lines", name: "customer_delivery_note_lines_meters_ck" },
  { table: "customer_delivery_notes", name: "customer_delivery_notes_stamps_ck" },
  // S0 (migration 20261102085912): kurşun metresi > 0 ve metre ↔ kaynak çifti birlikte dolu/boş.
  { table: "customer_delivery_notes", name: "customer_delivery_notes_kursun_meters_ck" },
  { table: "customer_delivery_notes", name: "customer_delivery_notes_kursun_source_ck" },
  // H1 kurşun metre defteri (migration 20261029005529): metre >= 0, damga ⇔ sebep. Bekçi `test_kursun_metre` §8.
  { table: "roll_meter_readings", name: "roll_meter_readings_meters_ck" },
  { table: "roll_meter_readings", name: "roll_meter_readings_revoke_ck" },
  // D4-B1a (migration 20261030020000): IN/OUT satırında basis+approvalMode dolu; CUT NULL. Bekçi `test_tambur_olcum_kaynagi` §3.
  { table: "roll_meter_readings", name: "roll_meter_readings_policy_by_phase" },
  { table: "roll_meter_acks", name: "roll_meter_acks_revoke_ck" },
  { table: "roll_customer_codes", name: "roll_customer_codes_code_ck" },
  { table: "roll_customer_codes", name: "roll_customer_codes_revoke_ck" },
  { table: "roll_customer_codes", name: "roll_customer_codes_series_ck" },
  { table: "cari_holds", name: "cari_holds_scope_chk" },
  { table: "cari_holds", name: "cari_holds_release_actor_chk" },
  { table: "machine_cost_rates", name: "machine_cost_rates_rate_ck" },
  { table: "machine_cost_rates", name: "machine_cost_rates_revoke_actor_chk" },
  { table: "service_consumable_norms", name: "service_consumable_norms_qty_ck" },
  { table: "service_consumable_norms", name: "service_consumable_norms_revoke_actor_chk" },
  // Sarf stok defteri (2026-11-01): qty > 0 · ters tür ⇔ reversesId · tüketim ⇔ rollOperationId.
  { table: "consumable_movements", name: "consumable_movements_qty_positive_ck" },
  { table: "consumable_movements", name: "consumable_movements_reversal_link_ck" },
  { table: "consumable_movements", name: "consumable_movements_consumption_link_ck" },
  // D4-SEMA (2026-10-31): H3 masraf bağı · K3d cari virman/birleştirme · D2b alias kapsamı · V1 KDV/tevkifat · B5 kalibrasyon.
  { table: "expense_allocations", name: "expense_allocations_target_ck" },
  { table: "expense_allocations", name: "expense_allocations_share_ck" },
  { table: "expense_allocations", name: "expense_allocations_revoke_actor_chk" },
  { table: "cari_transactions", name: "cari_transactions_transfer_group_ck" },
  { table: "cari_transactions", name: "cari_transactions_transfer_cancel_link_ck" },
  { table: "cari_transactions", name: "cari_transactions_transfer_due_ck" },
  { table: "cari_accounts", name: "cari_accounts_merged_self_ck" },
  { table: "cari_accounts", name: "cari_accounts_merged_inactive_ck" },
  { table: "cari_accounts", name: "cari_accounts_vat_override_ck" },
  { table: "cari_accounts", name: "cari_accounts_withholding_ck" },
  // F7 (2026-11-08): ALIŞ tevkifatı geçersiz kılması — satış seddinin ikizi (pay/payda birlikte, 1 ≤ pay ≤ payda).
  { table: "cari_accounts", name: "cari_accounts_purchase_withholding_ck" },
  { table: "delivery_note_aliases", name: "delivery_note_aliases_property_scope_ck" },
  { table: "peripheral_devices", name: "peripheral_devices_calibration_ck" },
  { table: "customer_barcode_series", name: "customer_barcode_series_shape_ck" },
  { table: "service_billing_links", name: "service_billing_links_meters_ck" },
  { table: "service_billing_links", name: "service_billing_links_revoke_ck" },
  { table: "service_billing_links", name: "service_billing_links_billed_qty_ck" },
  // F4 (20261108101550): özne türü ⇔ tam bir özne FK'sı (ROLL ⇒ rollId · WARP_BEAM ⇒ warpBeamId).
  { table: "service_billing_links", name: "service_billing_links_subject_ck" },
  // F6/F9 (20261108101550): beklenen dönüş gün sayısı 1..365 · yeniden işlem sınıfı yalnız WORK_ORDER_REWORK.
  { table: "subcontractors", name: "subcontractors_expected_return_days_ck" },
  { table: "subcontractor_categories", name: "subcontractor_categories_expected_return_days_ck" },
  { table: "reason_presets", name: "reason_presets_billable_ck" },
  { table: "roll_meter_readings", name: "roll_meter_readings_piece_count_ck" },
  { table: "fabric_property_values", name: "fabric_property_values_stitch_count_ck" },
  // H8b (migration 20261029180000): müşteri hizmet faturası tetiği yalnız fabrika ayarının değerleri. Bekçi `test_hizmet_fatura` §20.
  { table: "cari_accounts", name: "cari_accounts_service_billing_trigger_ck" },
  // H1b (migration 20261029200000): initialQty yükseltmesi yalnız pozitif ve yalnız OVERAGE satırında. Bekçi `test_kursun_metre_stok`.
  { table: "roll_variances", name: "roll_variances_initial_qty_raise_ck" },
  { table: "fabric_properties", name: "fabric_properties_variant_not_self_ck" },
  // 2026-08-29 denetimi (K1) — migration 20260829140000_denetim_sema_kisitlari.
  // "Topun kalan metrajı giriş metrajını aşamaz." Depo kesimi `initialQty`ye
  // dokunduğu için yıllarca ihlal edilebiliyordu (T1-044 · T1-001 · T1-002 ·
  // T3-011 · T2-016); kod tarafı düzeltildi, bu DB seddi ikinci hattır.
  // 2026-09-12: iki eski ihlal satırı kanıtlı olarak onarıldı
  // (`scripts/fix_tambur_undo_full_asim.ts`) ve kısıt VALIDATE edildi — yumuşak
  // kapı KAPANDI, sed artık tüm satırları zorluyor. Doğrulamayı ÜÇ kurulum
  // sınıfında üç ayrı mekanizma yapar: taze/CI → koşullu migration · temizlenmiş
  // → zaten VALID · kirli canlı → onarım script'inin kendisi (migration bir kez
  // koşar, sonradan temizlenen kurulumu o yakalayamaz).
  { table: "rolls", name: "rolls_qty_le_initial", onarim: "npx tsx scripts/fix_tambur_undo_full_asim.ts" },
  // 2026-08-13 — ön muhasebe (migration 20260813201311_finance_preaccounting).
  // Muhasebe seddleri "veri tutarlı olsun" değil "DEFTER OKUNABİLİR olsun"
  // içindir: yönü iki yerde saklayan (işaretli tutar) ya da yarım durum bırakan
  // (onaylı ama kim/ne zaman boş) bir satır, denetimde hiçbir şey kanıtlamaz.
  { table: "cari_accounts", name: "cari_accounts_party_xor" },
  { table: "cari_accounts", name: "cari_accounts_kind_matches_party" },
  { table: "payments", name: "payments_account_xor" },
  { table: "payments", name: "payments_amount_positive" },
  { table: "payments", name: "payments_rate_positive" },
  { table: "cari_transactions", name: "cari_txn_debit_credit_xor" },
  { table: "invoices", name: "invoices_status_stamps" },
  { table: "invoices", name: "invoices_rate_positive" },
  { table: "invoice_lines", name: "invoice_lines_positive" },
  { table: "exchange_rates", name: "exchange_rates_rate_positive" },
  // 2026-08-14 — carisiz kasa hareketi (migration 20260813230932_cash_transaction).
  { table: "cash_transactions", name: "cash_txn_account_xor" },
  { table: "cash_transactions", name: "cash_txn_amount_positive" },
  { table: "cash_transactions", name: "cash_txn_rate_positive" },
  // Tür ↔ yön tutarlılığı: "gider ama bakiye artmış" satırı kasa defterini
  // okunamaz yapar.
  { table: "cash_transactions", name: "cash_txn_kind_matches_direction" },
  // Virman satırı grubunu taşımak ZORUNDA (grupsuz TRANSFER_OUT = karşı bacağı
  // bulunamayan yarım virman); tekil hareket taşıyamaz.
  { table: "cash_transactions", name: "cash_txn_transfer_group" },
  { table: "cash_transactions", name: "cash_txn_cancel_stamp" },
  // Alış fiyatı negatif olamaz (0 meşru: bedelsiz numune).
  { table: "rolls", name: "rolls_purchase_price_nonneg" },
  // 2026-08-14 — çek/senet portföyü (migration 20260814101000_cheque_portfolio).
  { table: "cheques", name: "cheques_amount_positive" },
  { table: "cheques", name: "cheques_rate_positive" },
  // ⚠️ CİRO TUTARLILIĞI — planın yazdığı KATI çift-yönlü eşitlik
  // (`status='ENDORSED'` ⇔ `endorsedToCariId IS NOT NULL`) BİLİNÇLİ OLARAK
  // uygulanmadı, çünkü planın KENDİ kuralıyla çelişiyordu: "BOUNCE → ENDORSED'dan
  // geldiyse ciro carisine ters CREDIT". Ciro edilmiş çek karşılıksız çıkınca
  // durum BOUNCED olur ama ters kaydın kime yazılacağı hâlâ BİLİNMEK ZORUNDA.
  // Korunan iki yarı: ENDORSED ciro carisiz olamaz + canlı/ciro edilmemiş çek
  // (PORTFOLIO/AT_BANK/ISSUED) sahte ciro izi taşıyamaz.
  { table: "cheques", name: "cheques_endorsed_cari" },
  // Olay satırı kasa VEYA banka taşır, ikisi birden değil ("en çok bir" —
  // olayların çoğu hiçbir hesaba dokunmaz). payments_account_xor ile aynı gerekçe.
  { table: "cheque_events", name: "cheque_events_account_not_both" },
  // 2026-08-14 — fatura kapama (migration 20260814102000_payment_allocation).
  { table: "payment_allocations", name: "payment_allocations_source_xor" },
  { table: "payment_allocations", name: "payment_allocations_amount_positive" },
  // ⚠️ SAYAÇ SEDDLERİ — `Order.shippedQty` dersinin (seddi OLMAYAN denormalize
  // alan, drift'i yıllarca görünmez) muhasebe karşılığı. Üst sınır DB'de kilitli
  // olduğu için "tutarından fazla kapanmış fatura" satırı YAZILAMAZ; bu üçü
  // düşerse kapama sayaçları sessizce gerçeğin üstüne çıkabilir.
  { table: "invoices", name: "invoices_paid_total_range" },
  { table: "payments", name: "payments_allocated_total_range" },
  { table: "cheques", name: "cheques_allocated_total_range" },
  // 2026-08-14 — Paket D (migration 20260814072115_paket_d_...).
  // Miktar HER ZAMAN pozitif; yönü `kind` söyler (WarehouseMovement emsali).
  // Sıfır da yasak: "hiçbir şey olmadı" bir defter satırı değildir.
  { table: "yarn_movements", name: "yarn_movements_qty_positive" },
  // Fiyat negatif olamaz; SIFIR serbest (promosyon/numune satırı meşru).
  { table: "item_prices", name: "item_prices_price_nonneg" },
  // MAL-1 (20261025140000_maliyet_girdileri)
  { table: "items", name: "items_raw_width_cm_ck" },
  { table: "items", name: "items_gsm_ck" },
  { table: "weft_specs", name: "weft_specs_picks_per_cm_ck" },
  { table: "weft_spec_yarns", name: "weft_spec_yarns_picks_ck" },
  // K6 renk seçici kanalı (20261125140000_atki_iplik_renk_kanali)
  { table: "weft_spec_yarns", name: "weft_spec_yarns_color_channel_ck" },
  // Fason devere D1 (20261117161624_warp_spec_yarns)
  { table: "warp_spec_yarns", name: "warp_spec_yarns_ends_ck" },
  // Fason devere D4a (20261117172259_warping_orders)
  { table: "warping_orders", name: "warping_orders_qty_ck" },
  { table: "warping_orders", name: "warping_orders_fee_ck" },
  { table: "warping_orders", name: "warping_orders_status_ck" },
  { table: "warping_order_beam_lines", name: "warping_order_beam_lines_qty_ck" },
  { table: "warping_order_yarns", name: "warping_order_yarns_qty_ck" },
  { table: "warping_order_extra_specs", name: "warping_order_extra_specs_sort_ck" },
  // Fason devere D2 (20261117190000_warp_beam_event_yarns)
  { table: "warp_beam_event_yarns", name: "warp_beam_event_yarns_facts_ck" },
  // Fason devere D4b-2 (20261118010000_warping_yarn_transfers)
  { table: "warping_yarn_transfers", name: "warping_yarn_transfers_kind_ck" },
  { table: "warping_yarn_transfers", name: "warping_yarn_transfers_qty_ck" },
  { table: "warping_yarn_transfers", name: "warping_yarn_transfers_orders_ck" },
  // Fason devere D5a (20261118030000_warping_receive)
  { table: "warp_beams", name: "warp_beams_warping_order_ck" },
  { table: "warp_beam_yarn_allocations", name: "warp_beam_yarn_allocations_kg_ck" },
  // Fason devere D5b (20261118050000_warping_settlement)
  { table: "warping_order_settlements", name: "warping_order_settlements_kind_ck" },
  { table: "warping_order_settlements", name: "warping_order_settlements_pct_ck" },
  { table: "warping_yarn_wastes", name: "warping_yarn_wastes_kind_ck" },
  { table: "warping_yarn_wastes", name: "warping_yarn_wastes_qty_ck" },
  // Fason devere iade firesi (20261119160000_warping_return_waste)
  { table: "warping_yarn_wastes", name: "warping_yarn_wastes_source_ck" },
  { table: "cost_parameter_sets", name: "cost_parameter_sets_pct_ck" },
  { table: "cost_parameter_sets", name: "cost_parameter_sets_amount_ck" },
  { table: "cost_parameter_sets", name: "cost_parameter_sets_stamp_ck" },
  { table: "yarn_cost_prices", name: "yarn_cost_prices_price_ck" },
  { table: "finishing_rates", name: "finishing_rates_price_ck" },
  { table: "cost_structures", name: "cost_structures_values_ck" },
  { table: "standard_cost_versions", name: "standard_cost_versions_version_no_ck" },
  { table: "standard_cost_versions", name: "standard_cost_versions_amounts_ck" },
  { table: "standard_cost_versions", name: "standard_cost_versions_superseded_ck" },
  { table: "standard_cost_versions", name: "standard_cost_versions_hash_ck" },
  { table: "standard_cost_lines", name: "standard_cost_lines_line_no_ck" },
  // SEYİTOĞLU MİG-1 (20261031200000_desen_karti_varyant)
  { table: "warp_specs", name: "warp_specs_waste_pct_range" },
  { table: "weave_designs", name: "weave_designs_values_ck" },
  // Seyitoğlu dilim b (20261121152314_desen_karti_doner_cerceve) — döner çerçeve no 1..32
  { table: "weave_designs", name: "weave_designs_leno_frames_range_chk" },
  // Seyitoğlu dilim C (…_desen_karti_kenar_cerceve) — kenar çerçeve no 1..32 + döner ile kesişmez
  { table: "weave_designs", name: "weave_designs_selvedge_frames_range_chk" },
  // T1 tahar planı (…_tahar_plani) — çerçeve sayısı 1..16; dizi 1..512 tel ve her no ≤ çerçeve sayısı; kenar dizisi ≤ çerçeve sayısı
  { table: "drawing_in_plans", name: "drawing_in_plans_frame_count_chk" },
  { table: "drawing_in_plans", name: "drawing_in_plans_threading_chk" },
  { table: "drawing_in_plans", name: "drawing_in_plans_selvedge_threading_chk" },
  // T2 tezgâh taharı (…_tezgah_tahari) — çerçeve kapasitesi 1..16; takılı tahar kaynağı AUTO|MANUAL
  { table: "machines", name: "machines_frame_count_range" },
  { table: "machines", name: "machines_mounted_drawing_in_source_chk" },
  // Tahar geri yükleme (…_tezgah_tahar_geri_yukleme) — ileri satırdaki eski kaynak AUTO|MANUAL
  { table: "machine_runs", name: "machine_runs_drawing_in_prev_source_chk" },
  { table: "warp_beam_events", name: "warp_beam_events_drawing_in_prev_source_chk" },
  { table: "weave_designs", name: "weave_designs_selvedge_leno_disjoint_chk" },
  { table: "item_warp_layers", name: "item_warp_layers_sort_ck" },
  { table: "product_recipe_weft_yarns", name: "product_recipe_weft_yarns_sort_ck" },
  // SEYİTOĞLU MİG-2b (20261031200200_maliyet_tul) — atkı ücreti çifti ikisi birlikte dolu/boş
  { table: "cost_structures", name: "cost_structures_loom_pick_pair_ck" },
  // SY-C1 ek maliyet formülleri (migration 20261121152422_maliyet_formulleri).
  { table: "cost_formulas", name: "cost_formulas_sort_order_ck" },
  { table: "cost_formulas", name: "cost_formulas_version_no_ck" },
  { table: "cost_formulas", name: "cost_formulas_expression_ck" },
  { table: "cost_parameter_sets", name: "cost_parameter_sets_loom_pick_pair_ck" },
  { table: "cost_structure_processes", name: "cost_structure_processes_sort_ck" },
  // MAL-4 teklif + fiyat listesi (20261025170000_teklif_fiyat_listesi)
  { table: "sales_quotes", name: "sales_quotes_converted_ck" },
  { table: "sales_quotes", name: "sales_quotes_superseded_ck" },
  { table: "sales_quotes", name: "sales_quotes_fx_rate_ck" },
  { table: "sales_quotes", name: "sales_quotes_numbers_ck" },
  { table: "sales_quotes", name: "sales_quotes_pct_ck" },
  { table: "sales_quote_lines", name: "sales_quote_lines_amounts_ck" },
  { table: "sales_quote_lines", name: "sales_quote_lines_markup_ck" },
  { table: "price_lists", name: "price_lists_published_ck" },
  { table: "price_list_lines", name: "price_list_lines_amounts_ck" },
  { table: "purchase_order_lines", name: "purchase_order_lines_qty_positive" },
  { table: "purchase_order_lines", name: "purchase_order_lines_received_nonneg" },
  // ⚠️ `receivedQty <= qty` seddi BİLİNÇLİ OLARAK YOK: fiziksel olarak fazla mal
  // GELEBİLİR ve kayıt gerçeği yazmalıdır. Servis uyarır, DB engellemez — aksi
  // halde depocu gelen malı sisteme HİÇ giremezdi. Bu satır bir eksiklik değil,
  // yazılı bir karardır; "tamamlamak" için eklemeyin.
  // ⚠️ `yarn_stocks.balanceKg >= 0` seddi de YOK: sayım girilmeden çıkış
  // yapılırsa bakiye GERÇEKTEN eksidir ve GÖRÜNMELİDİR. Sıfıra kırpmak eksiği
  // gizleyip envanteri sessizce yanlışlardı.
  // 2026-08-14 — sağlamlık paketi (20260814110200).
  // Kapanış hesabı kasa XOR banka (Payment/CashTransaction sözleşmesi).
  { table: "cash_period_closes", name: "cash_period_close_account_xor" },
  // ⚠️ SINIF 4 SEDDİ: parasız-terminal çekte (BOUNCED/RETURNED/CANCELLED) canlı
  // kapama tutarı olamaz. Uygulamanın çift yönlü CAS yüklemi atlanırsa (ham SQL,
  // yeni geçiş yolu) satırın kendisi direnir. COLLECTED bilinçli DIŞARIDA:
  // tahsil edilmiş çeke kapama meşrudur.
  { table: "cheques", name: "cheques_terminal_not_allocated" },
  // 2026-09-22 — numara serisi (20260922140000_number_series). Hane sayısı 1..8:
  // 1 = dolgusuz (günlük parti no emsali), 8 = VarChar(64) kolonların pratik tavanı.
  // Sıfır hane sayacı görünmez kılar, 9+ hane kodu okunmaz uzunluğa taşır.
  // 2026-10-24 sed 1..9 (20261024081443): GİB e-İrsaliye 9 hane; diğerlerinde kapı 1..8.
  { table: "number_series", name: "number_series_digits_range" },
  // 2026-09-23 — sayaç ayarları (20260923120000_number_series_counter). Üçü de
  // uygulama kapısının DB İKİZİ (çift yüklem): kapı 400 döner, sed bozuk satırı
  // hiç yazdırmaz. `maxValue >= startValue` yalnız İKİSİ DE doluyken aranır —
  // NULL'lı karşılaştırma UNKNOWN döner ve CHECK UNKNOWN'ı geçirir, yani tek
  // taraflı ayar (yalnız adım, yalnız sınır) serbest kalır.
  { table: "number_series", name: "number_series_start_value_positive" },
  { table: "number_series", name: "number_series_step_positive" },
  { table: "number_series", name: "number_series_max_value_range" },
  // 2026-10-24 — başlangıcın yılı (20261024083651): yıl yalnız başlangıçla anlamlı.
  { table: "number_series", name: "number_series_start_value_year_check" },
  // 2026-09-23 — biçim zaman çizgisi (20260923200000_number_series_line).
  // Hane sedi `number_series` ile AYNI: satır ile önbellek ayrı sedlerde olsaydı
  // biri geçerli, öteki geçersiz bir biçim kabul edebilirdi.
  { table: "number_series_lines", name: "number_series_lines_digits_range" },
  // 2026-09-23 — emekli ön ek hijyeni (20260923233000_number_series_retired_not_current).
  // Yürürlükteki ön ek emekli listede DURAMAZ: liste "eskiden buydu" diye okunur
  // ve aynı değerin ikisinde birden bulunması o cümleyi yalanlar. Tek yazarın
  // (`updateSeriesFormat`) DB ikizi — ön eki deneyip geri alan kullanıcı bu
  // satırı gerçekten üretiyordu (ölçüldü, d3 panel turu).
  { table: "number_series", name: "number_series_retired_not_current" },
  // Ürün yaşam döngüsü (URUN-YASAM-DONGUSU.md §3.1 D3) — migration 20260925100000_urun_yasam_dongusu:
  // isActive = (lifecycleStatus <> ARCHIVED); çift yüklem seddi, tek yazar item-lifecycle.helper.
  { table: "items", name: "items_lifecycle_isactive_ck" },
  // Hizmet kartı ayrımı (20261107202906_service_items_split): hizmet ayrı tabloda; satır/fiyat konusu tipli.
  { table: "service_items", name: "service_items_lifecycle_isactive_ck" },
  { table: "items", name: "items_no_service_ck" },
  { table: "invoice_lines", name: "invoice_lines_line_type_ck" },
  { table: "item_prices", name: "item_prices_subject_ck" },
  { table: "item_prices", name: "item_prices_tier_service_ck" },
  // İş emri hareket defteri (D1, migration 20260926000000): kanal kapalı küme, doğuş
  // satırının önceki değeri yok, doğuş dışı her satır bir alana aittir.
  { table: "work_order_events", name: "work_order_events_channel_known" },
  { table: "work_order_events", name: "work_order_events_field_required" },
  { table: "work_order_events", name: "work_order_events_birth_has_no_from" },
  // Kartela olay defteri (K1, migration 20260926100000): kanal kapalı küme, her tip tek
  // geçiş (helper'daki SWATCH_TRANSITIONS ile boğaz-ikiz), satır geçişin belgesini taşır,
  // bağlı ters yalnız ters tiplerde.
  { table: "swatch_events", name: "swatch_events_channel_known" },
  { table: "swatch_events", name: "swatch_events_transition_known" },
  { table: "swatch_events", name: "swatch_events_ref_present" },
  { table: "swatch_events", name: "swatch_events_reversal_type" },
  // Kartela durum seddi (K2, migration 20260926110000): status ↔ (sackId, shipmentId,
  // cancelledAt) çift yüklemi — tek yazarın DB ikizi. İhlalli eski veride NOT VALID kalır
  // (aşağıdaki "validate edilmemiş kısıt" kolu ve `/api/admin/health` gösterir).
  { table: "swatches", name: "swatches_status_shape" },
  // Kapanış künyesi (D3, migration 20260926010000): kapanış türü kapalı küme, sürüm 1'den,
  // çıkan = depo + A1 + fire (üç kova toplamı başlıkta yeniden türetilmez, burada sabitlenir).
  { table: "work_order_close_snapshots", name: "work_order_close_snapshots_close_kind_known" },
  { table: "work_order_close_snapshots", name: "work_order_close_snapshots_version_pos" },
  { table: "work_order_close_snapshots", name: "work_order_close_snapshots_output_sum" },
  { table: "work_order_close_snapshot_lines", name: "work_order_close_snapshot_lines_bucket_known" },
  // TZ-D (2026-09-30): saat dilimi dönem defterinde boş dilim adı yazılamaz (çözümleme onu varsayılana düşürürdü).
  { table: "factory_timezone_periods", name: "factory_timezone_periods_timezone_not_blank" },
  // Dağıtım v2 (D7, migration 20261001030000): güncelleme onayının türü kapalı küme (HEMEN · PENCERE · GERI_AL).
  { table: "update_approvals", name: "update_approvals_choice_check" },
  { table: "credential_reset_requests", name: "credential_reset_requests_kind_check" },
  { table: "credential_reset_requests", name: "credential_reset_requests_status_check" },
  { table: "credential_reset_requests", name: "credential_reset_requests_decision_check" },
  // Hata raporu kuyruğu (3.6, migration 20261006120000): grup sayacı en az 1 (boş grup yazılmaz).
  { table: "error_report_entries", name: "error_report_entries_count_check" },
  // Cihaz eşleme v2 (D1): birleşme kendine olamaz, birleşmiş kopya pasiftir; talep durumu ↔ karar alanları.
  { table: "devices", name: "devices_merged_not_self" },
  { table: "devices", name: "devices_merged_inactive" },
  { table: "device_rebind_requests", name: "device_rebind_requests_status_chk" },
  { table: "device_rebind_requests", name: "device_rebind_requests_decided_chk" },
  // Yazdırma geçmişi (izlenebilirlik A1, migration 20261024025542): kapalı kümeler + HATA→kod + adet + toplu tavan.
  { table: "print_jobs", name: "print_jobs_output_kind_check" },
  { table: "print_jobs", name: "print_jobs_status_check" },
  { table: "print_jobs", name: "print_jobs_hata_kodu_check" },
  { table: "print_jobs", name: "print_jobs_adet_check" },
  { table: "print_jobs", name: "print_jobs_subject_ids_max_check" },
  // Bildirim çekirdeği (N1-SEMA, migration 20261024023840): kapalı kümeler VarChar + CHECK; `kind` bilinçli CHECK'siz
  // (yeni tür migration istemez, tek kaynak katalog). Sayaçlar negatife düşmez; kutu satırı en az bir olay taşır.
  { table: "notification_outbox", name: "notification_outbox_phase_ck" },
  { table: "notification_outbox", name: "notification_outbox_attempts_ck" },
  { table: "notification_inbox", name: "notification_inbox_klass_ck" },
  { table: "notification_inbox", name: "notification_inbox_reason_ck" },
  { table: "notification_inbox", name: "notification_inbox_count_ck" },
  // Belge şablon tasarımcısı (T1B, 2026-10-24): şablon durumu ve kip kümeleri kapalı.
  { table: "document_templates", name: "document_templates_status_check" },
  { table: "document_templates", name: "document_templates_edit_mode_check" },
  { table: "document_template_versions", name: "document_template_versions_edit_mode_check" },
  { table: "notification_daily_stats", name: "notification_daily_stats_events_ck" },
  // e-İrsaliye (E1-SEMA): numaralı/gönderilmiş durum çift yüklemi · GİB biçimi · sayaç · doğuş olayı.
  { table: "e_irsaliyeler", name: "e_irsaliyeler_numarali_durum_chk" },
  { table: "e_irsaliyeler", name: "e_irsaliyeler_gonderilmis_durum_chk" },
  { table: "e_irsaliyeler", name: "e_irsaliyeler_document_no_bicim_chk" },
  { table: "e_irsaliyeler", name: "e_irsaliyeler_download_count_chk" },
  { table: "e_irsaliye_olaylari", name: "e_irsaliye_olaylari_dogus_chk" },
  // Rapor v2 çekirdeği (R1-SEMA, migration 20261024135624): kapalı kümeler VarChar + CHECK
  // (`defect_types.defectGroup` bilinçli CHECK'siz — küme kodda). Tanım biçimi: SISTEM ⇒ anahtarlı ve
  // sahipsiz, OZEL ⇒ sahipli ve anahtarsız. Sürüm no ≥ 1; koşu süresi/satır negatif olamaz.
  { table: "report_definitions", name: "report_definitions_kind_ck" },
  { table: "report_definitions", name: "report_definitions_visibility_ck" },
  { table: "report_definitions", name: "report_definitions_status_ck" },
  { table: "report_definitions", name: "report_definitions_kind_shape_ck" },
  { table: "report_definition_versions", name: "report_definition_versions_version_no_ck" },
  { table: "report_shares", name: "report_shares_access_ck" },
  { table: "report_runs", name: "report_runs_status_ck" },
  { table: "report_runs", name: "report_runs_counts_ck" },
  { table: "report_snapshots", name: "report_snapshots_kind_ck" },
  // Patron raporu (V5a, migration 20261113140000): koşum durumu kapalı küme (HESAPLANIYOR · HAZIR · HATA).
  { table: "patron_report_runs", name: "patron_report_runs_status_ck" },
  // Push köprüsü P2 (2026-11-13): kapalı kümeler + ham belirteç yalnız canlı satırda + bırakma damgası çifti.
  { table: "patron_push_tokens", name: "patron_push_tokens_cloud_state_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_platform_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_digest_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_sealed_live_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_released_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_sound_notification_ck" },
  { table: "patron_push_tokens", name: "patron_push_tokens_sound_alarm_ck" },
  { table: "patron_push_nudges", name: "patron_push_nudges_state_ck" },
  { table: "patron_push_nudges", name: "patron_push_nudges_finished_ck" },
  { table: "patron_push_nudges", name: "patron_push_nudges_claimed_ck" },
  // bildirim: tercih katmanı (N4-SEMA, migration 20261025160000) — kapalı kümeler (TS aynası
  // `constants/notification-preference.ts`), sessiz saat biçimi + çift yüklem, takipte TEK hedef FK.
  { table: "notification_preferences", name: "notification_preferences_channel_ck" },
  { table: "notification_user_settings", name: "notification_user_settings_quiet_format_ck" },
  { table: "notification_user_settings", name: "notification_user_settings_quiet_pair_ck" },
  { table: "notification_user_settings", name: "notification_user_settings_quiet_channels_ck" },
  { table: "notification_user_settings", name: "notification_user_settings_digest_hour_ck" },
  { table: "notification_profile_cells", name: "notification_profile_cells_state_ck" },
  { table: "notification_factory_defaults", name: "notification_factory_defaults_state_ck" },
  { table: "record_follows", name: "record_follows_one_target_ck" },
  { table: "record_follows", name: "record_follows_state_ck" },
  { table: "record_follows", name: "record_follows_reason_ck" },
  // Kişisel tercih profili (20261115120000): bir tür aynı profilde hem açık hem kapalı olamaz.
  { table: "notification_preference_profiles", name: "notification_preference_profiles_kinds_disjoint_ck" },
  // Satır işareti: renk ve not ikisi de boş satır tutulmaz (servis siler; 20261113120000_row_marks).
  { table: "row_marks", name: "row_marks_not_empty_chk" },
  // Desen sınıflaması (20261125120000): eksen değer kümesi + kanca/rapor aralığı; desen görseli boyut ≤5 MB ve JPEG/PNG.
  { table: "weave_designs", name: "weave_designs_class_values_ck" },
  { table: "weave_design_images", name: "weave_design_images_size_ck" },
  { table: "weave_design_images", name: "weave_design_images_mime_ck" },
  // İplik lif bileşimi (20261125150000): satır payı 0 < pct ≤ 100 (Σ = 100 servis kapısı `item-fiber.helper`).
  { table: "item_fibers", name: "item_fibers_pct_ck" },
  // Ürün kartı D4b (20261125210000): iplik teknik alanları / asgari stok / kumaş ticari alanları — tip kapsamlı (servis 400 ilk hat).
  { table: "items", name: "items_yarn_spec_ck" },
  { table: "items", name: "items_min_stock_qty_ck" },
  { table: "items", name: "items_fabric_trade_ck" },
];

// ─────────────────────────────────────────────────────────────────────────────
// 3) DEFERRABLE COMPOSITE FK'lar (2) — çuval/sevkiyat tutarlılık seddi.
//    `schema.prisma:2557-2558`: "migrate dev bu 2 FK'yı DROP etmek İSTER. ASLA
//    uygulama." Her diff'te spurious drop üretiyorlar → en aktif drift kaynağı.
//    DEFERRED olmaları load-bearing: tx içinde sackId ve shipmentId ayrı
//    UPDATE'lerle yazılır, ara durum geçici olarak tutarsızdır.
// ─────────────────────────────────────────────────────────────────────────────
const DEFERRABLE_FKS: Array<{ table: string; name: string }> = [
  { table: "rolls", name: "rolls_sackId_shipmentId_consistency_fkey" },
  { table: "swatches", name: "swatches_sackId_shipmentId_consistency_fkey" },
];

// ─────────────────────────────────────────────────────────────────────────────
// 4) EXTENDED STATISTICS (1) — migration 20260614120000_system_log_daily_stats,
//    ifadesi 20260801050000_system_log_daily_stats_tz ile fabrika saat dilimine
//    taşındı (audit "daily" serisi artık Europe/Istanbul takvim günü keser).
//    ⚠️ Bu bekçi yalnız nesnenin VARLIĞINI görür — ifade servisteki
//    `factoryDaySql` metniyle uyuşmazsa istatistik sessizce devre dışı kalır
//    (sonuç doğru, sorgu ~2x yavaş). İfadeyi değiştirirsen migration'ı da yaz.
// ─────────────────────────────────────────────────────────────────────────────
const EXT_STATS: Array<{ name: string; table: string }> = [{ name: "sl_day_exact", table: "system_logs" }];

// ─────────────────────────────────────────────────────────────────────────────
// 5) EXPRESSION UNIQUE'ler (3) — 20260731160000_lowprio_unique_hardening (2) +
//    20260825120000_color_name_unique_live (1).
//    Prisma expression index modelleyemez → şema-dışı. App-level case-insensitive
//    ad kontrolünün (mode:'insensitive') YARIŞ penceresini kapatan DB seddi (A7).
//    `predicate` verilirse index hem ifade hem PARTIAL'dır: sahibi BU bölümdür
//    (§1 karşı-envanter muafiyetiyle kabul eder), predicate de burada doğrulanır.
//    ⚠️ Renk seddi YUMUŞAK KAPI ile gelir: mükerrer taşıyan DB'de index ATLANIR ve
//    bu satır KIRMIZI kalır — bilerek ("enforce bekliyor" sinyali; §1 nameFold emsali).
// ─────────────────────────────────────────────────────────────────────────────
const EXPRESSION_UNIQUES: Array<{ table: string; index: string; expr: string; predicate?: string; why?: string }> = [
  { table: "users", index: "users_username_lower_uq", expr: "lower(username)" },
  {
    table: "warp_beams",
    index: "warp_beams_physical_live_uq",
    expr: 'tr_fold("physicalBeamNo")',
    predicate: `((status = ANY (ARRAY['READY'::"WarpBeamStatus", 'SHIPPED_OUT'::"WarpBeamStatus", 'MOUNTED'::"WarpBeamStatus"])) AND ("physicalBeamNo" IS NOT NULL))`,
    why: "bir metal gövdede iki CANLI çözgü olmaz (devere 1b; F1: fasondaki çözgü de gövdeyi işgal eder; Faz 3: tezgahtaki de)",
  },
  { table: "permission_templates", index: "permission_templates_name_lower_uq", expr: "lower(name)" },
  {
    table: "colors",
    index: "colors_nameFoldColor_key",
    expr: "tr_fold_color(name)",
    predicate: `("mergedIntoId" IS NULL)`,
    why: "renk ad seddi — ayraç + sayı-sırası bağımsız SQL ikizi; tombstone hariç (eksikse: temizlik + enforce bekliyor)",
  },
  {
    // 2026-08-30 (denetim K3) — migration 20260830090000_items_ad_kod_seddi.
    // Barkod okuyucu küçük harfi büyüte çevirdiği için `santuk` ile `SANTUK`
    // SAHADA AYNI koddur; iki ayrı kayıt olarak yaşamaları yanlış kumaşın
    // seçilmesine yol açar (fabrikada tam olarak bu vardı: `SANTUK`/BORANCIK
    // kullanımdayken `santuk`/ŞANTUK hiç kullanılmamış bir ikiz olarak duruyordu).
    // ⚠️ İFADE İNDEKSİ: buraya YAZILMAZSA şema drift bekçisi onu "fazlalık"
    // sayar (2026-08-25 renk seddi dersi).
    table: "items",
    index: "items_code_fold_key",
    expr: "upper(code)",
    predicate: `("mergedIntoId" IS NULL)`,
    why: "kumaş kodu harf-duyarsız tekil; tombstone hariç (ön koşul: scripts/fix_kumas_kod_cakismasi.ts)",
  },
  {
    table: "service_items",
    index: "service_items_code_fold_key",
    expr: "upper(code)",
    predicate: `("mergedIntoId" IS NULL)`,
    why: "hizmet kodu harf-duyarsız tekil (items_code_fold_key emsali); tombstone hariç",
  },
  {
    // Vardiya karnesi sebep kırılımı (dokuma raporları Dilim 1, 2026-09-14, migration
    // 20260914130000). KARIŞIK indeks: ("statId","sealGeneration", COALESCE("reasonCode",''),
    // "beamSlotNull") — sınıflandırılmamış kova `reasonCode` NULL'dur ve PG'nin NULLS DISTINCT
    // varsayılanı aynı kuşakta iki "sınıflandırılmamış" satırı sessizce kabul ederdi.
    // ⚠️ NULLS NOT DISTINCT değil COALESCE: Prisma ifade indeksini görmez (drift yok), düz
    // NULLS-NOT-DISTINCT unique'i ise "DROP INDEX" diye önerir (ölçüldü 2026-09-14).
    // Bu envanter yalnız ifadeyi ölçer; düz kolonlar `pg_get_indexdef` ile görülür.
    table: "machine_shift_stop_breakdowns",
    index: "machine_shift_stop_breakdowns_uq",
    expr: `COALESCE("reasonCode", ''::character varying)`,
    why: "kuşak × sebep × atanmamış-kovası tekil — sınıflandırılmamış kova (NULL) da TEK satır",
  },
  {
    // MAL-4: müşteri+döviz başına TEK yayınlı fiyat listesi; genel liste (müşterisiz) sıfır-UUID ile tekilleşir.
    table: "price_lists",
    index: "price_lists_published_uq",
    expr: `COALESCE("customerId", '00000000-0000-0000-0000-000000000000'::uuid)`,
    predicate: `(status = 'PUBLISHED'::"PriceListStatus")`,
    why: "yayın yarışında ikinci PUBLISHED doğamaz (P2002 → 409)",
  },
  {
    // SEYİTOĞLU MİG-3: + COALESCE(recipeId) — varyantsız (NULL) satırlarda eski tekillik aynen.
    table: "price_list_lines",
    index: "price_list_lines_item_color_uq",
    expr: `COALESCE("colorId", '00000000-0000-0000-0000-000000000000'::uuid), COALESCE("recipeId", '00000000-0000-0000-0000-000000000000'::uuid)`,
    why: "liste içinde ürün+renk+varyant başına tek satır — renksiz/varyantsız satır da TEK",
  },
  {
    // Hizmet fiyat tablosu (20261106120000): kademe (propertyValueId) ekseni; ileri tarihli
    // fiyat (validFrom) zamanlanmış damgayla tekilliğe GİRMEZ. Konu COALESCE(itemId, serviceItemId) (service_items_split). NULL sıfır-UUID'ye düşer → bugünkü satırlar eski anahtarla tekil (MAL-0b damgalı geçmiş girmez).
    table: "item_prices",
    index: "item_price_default_uq",
    expr: `COALESCE("itemId", "serviceItemId"), COALESCE("propertyValueId", '00000000-0000-0000-0000-000000000000'::uuid)`,
    predicate: `(("customerId" IS NULL) AND ("revokedAt" IS NULL))`,
    why: "kalem+kademe+yön+para birimi başına TEK AKTİF kart varsayılanı",
  },
  {
    table: "item_prices",
    index: "item_price_customer_uq",
    expr: `COALESCE("itemId", "serviceItemId"), COALESCE("propertyValueId", '00000000-0000-0000-0000-000000000000'::uuid)`,
    predicate: `(("customerId" IS NOT NULL) AND ("revokedAt" IS NULL))`,
    why: "kalem+müşteri+kademe+yön+para birimi başına TEK AKTİF istisna",
  },
  {
    // MAL-2 + SEYİTOĞLU MİG-2b (20261031200200_maliyet_tul): (itemId) → (itemId, COALESCE(recipeId)).
    table: "standard_cost_versions",
    index: "standard_cost_versions_active_uq",
    expr: `COALESCE("recipeId", '00000000-0000-0000-0000-000000000000'::uuid)`,
    predicate: `(status = 'ACTIVE'::"StandardCostStatus")`,
    why: "kumaş × varyant başına TEK yürürlükteki standart maliyet sürümü (eşzamanlı kayıt → P2002 → 409)",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// 6) TRIGGER'lar — 20260809090000 (roll damgası) + 20260819161000 (audit guard)
//    Prisma trigger modelleyemez → şema-dışı ve DİĞERLERİNDEN DAHA KRİTİK:
//    partial index kaybolursa sorgu yavaşlar (sonuç doğru kalır), trigger
//    kaybolursa kolon HİÇ yazılmaz ve tüm dönem raporları sessizce boşalır.
// ─────────────────────────────────────────────────────────────────────────────
const TRIGGERS: Array<{ table: string; trigger: string; timing: string[]; why: string }> = [
  {
    table: "rolls",
    trigger: "rolls_item_not_archived",
    // Ürün arşivinin DB seddi (URUN-YASAM-DONGUSU.md §7, S5): Pasif kartta CANLI top doğamaz ve
    // ölü top Pasif kartta dirilemez (UPDATE OF status — 1e kararı (b)). Tarihçe (ölü top) geçer.
    timing: ["BEFORE INSERT OR UPDATE OF", "FOR EACH ROW"],
    why: "D1 — Pasif kartta canlı top olamaz; kapıyı atlayan yol da durur (23514 → 409)",
  },
  {
    table: "rolls",
    trigger: "rolls_color_not_archived",
    // Renk arşivinin DB seddi (MV-06): pasif renkte canlı top doğamaz / dirilemez / canlı top pasif renge taşınamaz.
    timing: ["BEFORE INSERT OR UPDATE OF", "FOR EACH ROW"],
    why: "MV-06 — pasif renkte canlı top olamaz; kapıyı atlayan yol da durur (23514 → 409)",
  },
  {
    table: "swatches",
    trigger: "swatches_master_not_archived",
    // Kartela × ürün ve kartela × renk seddi: canlı kümeye GİRİŞ ve canlıyken kart/renk değişimi denetlenir.
    timing: ["BEFORE INSERT OR UPDATE OF", "FOR EACH ROW"],
    why: "MV-06 — Pasif kartta / pasif renkte canlı kartela olamaz; tek yazarı atlayan yol da durur (23514 → 409)",
  },
  {
    table: "order_lines",
    trigger: "order_lines_item_not_archived",
    timing: ["BEFORE INSERT OR UPDATE OF", "FOR EACH ROW"],
    why: "D1 — Pasif kartta açık sipariş kalemi olamaz (iptal kalem/kapalı sipariş tarihçedir, geçer)",
  },
  {
    table: "work_order_events",
    trigger: "work_order_events_block_tamper",
    // Ortak fonksiyon `defter_block_tamper` (K-A3): UPDATE her zaman, DELETE yalnız
    // doğrudan (pg_trigger_depth) reddedilir — iş emrinden gelen kaskat silme geçer.
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "iş emri hareket defteri append-only — geri alma karşı kayıttır, satır değişmez/silinmez",
  },
  {
    table: "swatch_events",
    trigger: "swatch_events_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "kartela olay defteri append-only — geri alma eşli ters tiptir, satır değişmez/silinmez; kartelanın kaskat silmesi geçer",
  },
  {
    table: "loom_alarm_events",
    trigger: "loom_alarm_events_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "tezgah alarm defteri append-only — ters yol karşı olaydır (ACK_RELEASE · UNSNOOZE · CANCELLED), satır değişmez/silinmez; alarmın kaskat silmesi geçer",
  },
  {
    table: "loom_alarm_recipients",
    trigger: "loom_alarm_recipients_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "donmuş alarm alıcısı (kime bildirildi) — kademe çaldığı an yazılır, tanım değişikliği onu değiştirmez; alarmın kaskat silmesi geçer",
  },
  {
    table: "work_order_close_snapshots",
    trigger: "work_order_close_snapshots_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "kapanış künyesi donmuş belge — yeniden açılma onu değiştirmez, yeni kapanış yeni sürüm yazar",
  },
  {
    table: "work_order_close_snapshot_lines",
    trigger: "work_order_close_snapshot_lines_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "künye kalemi başlığıyla donar; kaskat silme (iş emri teardown'u) geçer",
  },
  {
    table: "machine_stop_events",
    trigger: "machine_stop_events_block_classified_delete",
    // İnsan kararlı duruş (classifiedById dolu ∨ reasonSource ∈ {OPERATOR,SUPERVISOR}) DEFTERDİR:
    // budayıcı ve her başka yol silemez — tasarım §4 sed ④ (Faz 1b, 2026-09-14). Makine
    // sınıflı duruş telemetridir, kovayla budanır; trigger ona dokunmaz.
    timing: ["BEFORE DELETE", "FOR EACH ROW"],
    why: "insan kararlı duruş satırı silinemez — geri alma revokedAt damgasıdır; budama yalnız makine sınıflı satırı düşürür",
  },
  {
    table: "rolls",
    trigger: "rolls_stamp_production_timestamps",
    // BEFORE zorunlu: AFTER trigger NEW'i değiştiremez → damgalama sessizce
    // hiçbir şey yazmaz. INSERT dalı da zorunlu: doğrudan final statüde doğan
    // toplar (fason kabul çocuğu) başka hiçbir yerde damgalanmaz.
    timing: ["BEFORE INSERT OR UPDATE", "FOR EACH ROW"],
    why: "Roll.finalizedAt / statusChangedAt'in TEK yazma noktası — kalite/fire/fason karnelerinin dönem çıpası",
  },
  {
    table: "system_logs",
    trigger: "system_logs_block_tamper",
    // ⚠️ OLAY SIRASI PG'NİN KANONİK SIRASI OLMAK ZORUNDA. Migration'da
    // "UPDATE OR DELETE OR TRUNCATE" yazılmıştır ama `pg_get_triggerdef`
    // ruleutils sırasına çevirir (INSERT, DELETE, UPDATE, TRUNCATE) →
    // buraya yazım sırasını kopyalarsan kontrol DAİMA kırmızı verir.
    timing: ["BEFORE DELETE OR UPDATE OR TRUNCATE", "FOR EACH STATEMENT"],
    why: "Audit değiştirilemezliği (ISO 27001 A.8.15) — koruma teks.audit_guard GUC'u ile PROD'da açılır, arşivleyici teks.audit_purge ile geçer (migration 20260819161000)",
  },
  {
    table: "system_logs",
    trigger: "system_logs_hash_chain",
    timing: ["BEFORE INSERT", "FOR EACH ROW"],
    why: "Audit hash zinciri (G4): her satıra sıra + önceki özetle sha256 — kurcalama doğrulaması bunu okur (migration 20261013120000, bekçi test_audit_hash_zinciri)",
  },
  {
    // ⚠️ AYRI AD ZORUNLU: aşağıdaki envanter trigger'ları YALNIZ ADA GÖRE
    // haritalıyor (`trgByName`); iki tabloda aynı adı kullanmak Map'te tekini
    // bırakır ve envanter sessizce yanlış çalışır. Fonksiyon tek, trigger iki.
    table: "system_log_archives",
    trigger: "system_log_archives_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE OR TRUNCATE", "FOR EACH STATEMENT"],
    why: "Arşiv de audit'tir — koruma yalnız sıcak tabloda olsaydı 6 aylık gecikmeyle beklenen kurcalama yolu açık kalırdı",
  },
  {
    table: "rolls",
    trigger: "rolls_write_status_event",
    // AFTER: satır rolls'a yazıldıktan sonra FK'lı defter satırı doğar. `UPDATE OF status`
    // durum dışı dokunuşları (etiket, not) hiç tetiklemez; gövde eşitliği ayrıca süzer.
    timing: ["AFTER INSERT OR UPDATE OF status", "FOR EACH ROW"],
    why: "top durum defterinin (roll_status_events) TEK yazarı — 11 iptal yolunun hepsi; operatör aktivitesi iptali buradan okur (K-A3, 2026-09-25)",
  },
  {
    table: "roll_status_events",
    trigger: "roll_status_events_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW"],
    why: "defter mührü: UPDATE her zaman, doğrudan DELETE RED; üst top silinince FK kaskadı geçer (ortak fonksiyon defter_block_tamper)",
  },
  // e-İrsaliye (E1-SEMA): donmuş XML sürümü + olay defteri mühürleri.
  {
    table: "e_irsaliye_xmllari",
    trigger: "e_irsaliye_xml_degismez",
    timing: ["BEFORE INSERT OR DELETE OR UPDATE", "FOR EACH ROW", "e_irsaliye_xml_degismez()"],
    why: "e-İrsaliye XML'i donmuş belge: UPDATE/doğrudan DELETE RED; gönderilmiş/iptal kayda yeni sürüm RED (gönderilen sürüm mühürlü)",
  },
  {
    table: "e_irsaliye_olaylari",
    trigger: "e_irsaliye_olaylari_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW", "defter_block_tamper()"],
    why: "e-İrsaliye olay defteri append-only — UPDATE/doğrudan DELETE RED, kayıt kaskadı geçer",
  },
  // ── Patron bulutu eşitlemesi (20260929152815_patron_bulut_esitleme) ──────────
  // Silme tespiti koda değil DB'ye bağlı (statik tarama kaskad/dinamik silmede kör):
  // 27 katalog kök tablosunun (MAL-8: +3, `20261026120000_bulut_silme_teklif`) HER BİRİ `sync_marks`a SILINDI yazar. Kök listesi
  // `src/cloud-sync/projections.ts` ile İKİ YÖNLÜ `test_bulut_silme_damgasi` §1'de ölçülür.
  ...SYNC_ROOT_TABLES.map((table) => ({
    table,
    trigger: `${table}_sync_deleted`,
    timing: ["AFTER DELETE", "FOR EACH ROW", "sync_mark_deleted("],
    why: "patron bulutu: silinen kök satır aynı tx'te SILINDI işareti yazar (kaskadla silinen de) — düşerse bulutta hayalet satır kalır",
  })),
  {
    table: "work_order_steps",
    trigger: "work_order_steps_sync_deleted",
    timing: ["AFTER DELETE", "FOR EACH ROW", "sync_mark_parent_dirty('work_orders', 'workOrderId')"],
    why: "patron bulutu: silinen bekleyen adım iş emrini KIRLI yapar (adım kök değil, iş emrinin aktif istasyonu değişir)",
  },
  {
    table: "rolls",
    trigger: "rolls_sync_parent_moved",
    timing: ["AFTER UPDATE OF", "\"batchId\"", "FOR EACH ROW", "sync_mark_roll_old_parents()"],
    why: "patron bulutu ayrılma körlüğü: top ESKİ çuval/sevkiyat/iş emrinden ayrılınca eski ebeveyn KIRLI (yeni ebeveyn filigrandan görünür)",
  },
  {
    table: "sacks",
    trigger: "sacks_load_unit_not_in_pool",
    timing: ["AFTER INSERT OR UPDATE", "DEFERRABLE INITIALLY DEFERRED", "FOR EACH ROW", "sacks_load_unit_guard()"],
    why: "çuvalsız sevk: dökme/araba birimi havuza dönemez, türü değişmez, çözülmüşte top kalmaz — düşerse havuzda operatörün hiç görmediği birim belirir",
  },
  {
    table: "rolls",
    trigger: "rolls_load_unit_dissolved",
    timing: ["AFTER INSERT OR UPDATE OF", "DEFERRABLE INITIALLY DEFERRED", "FOR EACH ROW", "rolls_load_unit_guard()"],
    why: "çuvalsız sevk: çözülmüş yük birimine top bağlanamaz",
  },
  {
    table: "sacks",
    trigger: "sacks_sync_parent_moved",
    timing: ["AFTER UPDATE OF", "FOR EACH ROW", "sync_mark_sack_old_shipment()"],
    why: "patron bulutu ayrılma körlüğü: çuval sevkiyattan çıkınca ESKİ sevkiyat KIRLI",
  },
  {
    table: "shipment_orders",
    trigger: "shipment_orders_sync_dirty",
    timing: ["AFTER INSERT OR DELETE OR UPDATE", "FOR EACH ROW", "sync_mark_shipment_orders()"],
    why: "patron bulutu filigransız küme: shipment_orders ne id ne updatedAt taşır, her yazım sevkiyatı KIRLI yapar",
  },
  {
    table: "batches",
    trigger: "batches_sync_wo_moved",
    timing: ["AFTER UPDATE OF", "FOR EACH ROW", "sync_mark_batch_work_order_moved()"],
    why: "patron bulutu (D4-MIG6): parti başka iş emrine taşınınca toplar değişmez — ESKİ+YENİ iş emri KIRLI, yoksa is-emri.sevkeHazir bayatlar",
  },  {
    table: "document_template_versions",
    trigger: "document_template_versions_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW", "document_template_version_guard()"],
    why: "belge şablonu: sürüm değişmezdir — içerik UPDATE'i ve yayınlanmış sürümün DELETE'i reddedilir (basılan belge sürümü dondurur)",
  },
  {
    table: "devices",
    trigger: "devices_merge_no_chain",
    timing: ["BEFORE INSERT OR UPDATE OF", "FOR EACH ROW", "devices_merge_no_chain()"],
    why: "cihaz birleşmesi tek adım: okuyucu COALESCE(mergedIntoId, id) zinciri çözmez",
  },
  {
    table: "device_binding_events",
    trigger: "device_binding_events_block_tamper",
    timing: ["BEFORE DELETE OR UPDATE", "FOR EACH ROW", "device_binding_events_block_tamper()"],
    why: "bağlama defteri append-only; tek meşru UPDATE cihaz kalıcı silinince FK SET NULL kaskadı",
  },
  {
    table: "sales_quotes",
    trigger: "sales_quotes_status_changed",
    // MAL-4: teklif `statusChangedAt` TEK yazma noktası (roll damgası emsali).
    timing: ["BEFORE INSERT OR UPDATE", "FOR EACH ROW", "sales_quotes_stamp_status_changed()"],
    why: "teklif durum değişim anı yalnız trigger'dan — uygulama yazmaz",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// 7-8-9) ARAMA KATLAMASI nesneleri (migration 20260819060000_search_fold)
// ─────────────────────────────────────────────────────────────────────────────
// Üçü de `schema.prisma`'nın temsil edemediği sınıfta: uzantı, fonksiyon,
// collation ve GENERATED ifadesi. Kaybolurlarsa belirtiler SESSİZDİR:
//   • `tr_fold` düşerse → gölge kolonların hepsi düşer (bağımlı), arama patlar.
//   • `tr_fold`ın GÖVDESİ değişirse → saklanan katlamalar bayatlar, JS ikiziyle
//     ayrışır ve arama SESSİZCE eksik sonuç verir (asıl tehlike bu).
//   • `tr_sort` düşerse → ad kolonları varsayılan collation'a döner ve sahadaki
//     C locale kurulumunda Ç/Ğ/İ/Ö/Ş/Ü ile başlayan her ad Z'den sonra sıralanır.
//   • GENERATED ifadesi düşerse → kolon sıradan bir kolona döner, uygulama onu
//     yazmadığı için sonsuza kadar NULL kalır ve arama boş döner.
const REQUIRED_EXTENSIONS: Array<{ name: string; why: string }> = [
  { name: "plpgsql", why: "PostgreSQL varsayılanı — trigger fonksiyonları" },
  { name: "pg_trgm", why: "gin_trgm_ops — `contains` aramasını index'e bağlayan tek yol" },
];
// Kurulu olabilir ama HİÇBİR ŞEY KULLANMAZ. `unaccent` dev DB'sinde elle
// kurulmuş (bu repoda hiçbir migration onu kurmuyor) ve arama tasarımı bilerek
// ondan VAZGEÇTİ (JS'te birebir üretilemiyordu — bkz. src/utils/search-fold.ts).
// Sahadaki kurulumda YOKTUR; bu yüzden "zorunlu" listesine konamaz.
const TOLERATED_EXTENSIONS = new Set(["unaccent"]);

const EXPECTED_FUNCTIONS: Array<{ name: string; volatility: string; bodyFragments: string[]; why: string }> = [
  {
    name: "sacks_load_unit_guard",
    volatility: "v",
    bodyFragments: ["havuza dönemez", "türü değiştirilemez", "Çözülmüş yük biriminde top kalamaz"],
    why: "çuvalsız sevk havuz seddi (sacks_load_unit_not_in_pool) — gövde düşerse SACK-dışı birim havuza sızar",
  },
  {
    name: "rolls_load_unit_guard",
    volatility: "v",
    bodyFragments: ["Çözülmüş yük birimine top bağlanamaz"],
    why: "çuvalsız sevk: çözülmüş birime top bağlama seddi",
  },
  {
    name: "audit_zincir_ozet",
    volatility: "i",
    bodyFragments: ["'TEKSERP-AUDIT-v1'", "sha256", "extract(epoch FROM p_created) * 1000000"],
    why: "audit hash zincirinin TEK özet kaynağı (trigger + doğrulayıcı); gövde değişirse eski satırlar doğrulanamaz",
  },
  {
    name: "audit_zincir_bagla",
    volatility: "v",
    bodyFragments: ["pg_advisory_xact_lock(8039, 0)", "SECURITY DEFINER", '"system_log_archives"', "audit_zincir_ozet"],
    why: "zincir yazarı: kilit 8039 altında canlı ∪ arşiv en büyük sıranın özetine bağlar",
  },
  {
    name: "audit_arsivle",
    volatility: "v",
    bodyFragments: ["SECURITY DEFINER", "interval '1 month'", "teks.audit_purge"],
    why: "uygulama rolü DELETE'siz arşivler; taban kuralı (≥ 1 ay) DB'de",
  },
  {
    name: "audit_arsiv_buda",
    volatility: "v",
    bodyFragments: ["SECURITY DEFINER", "interval '1 year'", "'AUDIT_CHAIN_CUT'", "teks.audit_purge"],
    why: "arşiv budaması: taban ≥ 1 yıl, zincirde yalnız sıra-öneki + kesit çapası",
  },
  {
    name: "defter_block_tamper",
    volatility: "v",
    bodyFragments: ["TG_OP = 'UPDATE'", "pg_trigger_depth() <= 1", "RAISE EXCEPTION"],
    why: "ortak defter mührü: UPDATE koşulsuz red, DELETE yalnız doğrudan ifadede red (kaskad derinlik ≥ 2 geçer)",
  },
  {
    name: "e_irsaliye_xml_degismez",
    volatility: "v",
    bodyFragments: ["TG_OP = 'UPDATE'", "pg_trigger_depth() <= 1", "FOR SHARE", "'GONDERILDI', 'KABUL', 'KISMI_KABUL', 'REDDEDILDI', 'IPTAL'"],
    why: "e-İrsaliye XML mührü: değişmez + gönderilmiş/iptal kayda yeni sürüm yok (servis kapısının DB ikizi)",
  },
  {
    name: "roll_write_status_event",
    volatility: "v",
    bodyFragments: ['IS NOT DISTINCT FROM OLD."status"', 'INSERT INTO "roll_status_events"', 'NEW."cancelledById"', "clock_timestamp()", "interval '1 millisecond'"],
    why: "top durum defterinin yazarı: yalnız gerçek durum değişiminde satır; aktör iptal/fire anındaki cancelledById; damga top başına kesin artan (clock + son olay + 1 ms)",
  },
  {
    name: "rolls_archived_item_guard",
    volatility: "v",
    bodyFragments: ["'SUBCONTRACTOR_CONSUMED', 'TAMBUR_CONSUMED', 'KARTELA_CONSUMED', 'CANCELLED', 'SHIPPED', 'SCRAP'", "'ARCHIVED'", "rolls_item_not_archived", "23514"],
    why: "ürün arşiv seddinin top gövdesi: ölü küme TS `DEAD_ROLL_STATUSES` ile aynı (bekçi test_item_archive_db_guard kıyaslar)",
  },
  {
    name: "rolls_archived_color_guard",
    volatility: "v",
    bodyFragments: ["'SUBCONTRACTOR_CONSUMED', 'TAMBUR_CONSUMED', 'KARTELA_CONSUMED', 'CANCELLED', 'SHIPPED', 'SCRAP'", 'NOT c."isActive"', "rolls_color_not_archived", "23514"],
    why: "renk arşiv seddinin top gövdesi: ölü küme TS `DEAD_ROLL_STATUSES` ile aynı (bekçi test_arsiv_seddi_kartela_renk kıyaslar)",
  },
  {
    name: "swatches_archived_master_guard",
    volatility: "v",
    bodyFragments: ["'IN_STOCK', 'IN_SACK', 'IN_SHIPMENT'", "'ARCHIVED'", 'NOT c."isActive"', "swatches_item_not_archived", "swatches_color_not_archived", "23514"],
    why: "kartela × ürün ve kartela × renk seddinin gövdesi: canlı küme TS `LIVE_SWATCH` ile aynı (bekçi test_arsiv_seddi_kartela_renk kıyaslar)",
  },
  {
    name: "order_lines_archived_item_guard",
    volatility: "v",
    bodyFragments: ['"cancelledAt" IS NOT NULL', "'PENDING', 'APPROVED', 'PARTIAL_SHIPPED'", "order_lines_item_not_archived", "23514"],
    why: "ürün arşiv seddinin kalem gövdesi: yalnız açık siparişin iptal edilmemiş kalemi engellenir",
  },
  {
    name: "machine_stop_block_classified_delete",
    volatility: "v",
    bodyFragments: ['"classifiedById" IS NOT NULL', "'OPERATOR', 'SUPERVISOR'", "RAISE EXCEPTION"],
    why: "duruş silme seddinin gövdesi: yüklem İNSAN KARARINA daraltılmış olmalı (makine sınıflı satır budanabilir)",
  },
  {
    name: "tr_fold",
    volatility: "i", // IMMUTABLE — index/GENERATED ifadesinde kullanılabilmesi için ŞART
    // Gövde parmak izi: katlamanın DÖRT load-bearing adımı. Biri düşerse JS
    // ikiziyle ayrışır; `test_fold_contract.ts` bunu ayrıca ölçer ama bu kontrol
    // "fonksiyon sessizce değiştirildi" senaryosunu envanter tarafında yakalar.
    bodyFragments: ["normalize", "NFD", 'COLLATE "C"', "translate"],
    why: "arama katlaması — JS `foldSearchText` ile birebir aynı çıktı",
  },
  {
    // 20260825120000_color_name_unique_live — renk ad seddinin ifadesi. Parmak izi:
    // taban katlama (`tr_fold(`) + token sırası (`WITH ORDINALITY`) + sayısal-önce
    // sıralama ('^[0-9]+$') + birleştirme (`string_agg`). JS ikizi
    // `foldColorNameForCompare`; birebirlik `test_fold_contract.ts` §2b'de (tüm BMP).
    name: "tr_fold_color",
    volatility: "i",
    bodyFragments: ["tr_fold(", "WITH ORDINALITY", "^[0-9]+$", "string_agg"],
    why: "renk ad seddi — JS `foldColorNameForCompare` ile birebir aynı çıktı",
  },
  {
    name: "sync_mark_deleted",
    volatility: "v",
    bodyFragments: ['INSERT INTO "sync_marks"', "TG_TABLE_NAME", "'DELETED'", "TG_NARGS = 2", "'DIRTY'"],
    why: "patron bulutu silme işareti: kök satır SILINDI, verilen ebeveyn KIRLI — gövde düşerse silme buluta hiç gitmez",
  },
  {
    name: "sync_mark_parent_dirty",
    volatility: "v",
    bodyFragments: ['INSERT INTO "sync_marks"', "TG_ARGV[0]", "'DIRTY'"],
    why: "patron bulutu: kök olmayan çocuk silinince ebeveyn KIRLI",
  },
  {
    name: "sync_mark_roll_old_parents",
    volatility: "v",
    bodyFragments: ['OLD."sackId"', 'OLD."shipmentId"', 'OLD."currentStepId"', 'OLD."producedInStepId"', 'OLD."batchId"', "'work_orders'", "'DIRTY'"],
    why: "patron bulutu ayrılma körlüğü: beş FK'nın (parti D4-MIG6) ESKİ ebeveyni KIRLI — biri düşerse eski çuvalın/sevkiyatın/iş emrinin toplamı bulutta bayatlar",
  },
  {
    name: "sync_mark_batch_work_order_moved",
    volatility: "v",
    bodyFragments: ['OLD."workOrderId"', 'NEW."workOrderId"', "'work_orders'", "'DIRTY'"],
    why: "patron bulutu (D4-MIG6): parti taşımasında eski ve yeni iş emri KIRLI",
  },
  {
    name: "sync_mark_sack_old_shipment",
    volatility: "v",
    bodyFragments: ['OLD."shipmentId"', "'shipments'", "'DIRTY'"],
    why: "patron bulutu: çuvalın ESKİ sevkiyatı KIRLI",
  },
  {
    name: "sync_mark_shipment_orders",
    volatility: "v",
    bodyFragments: ["TG_OP IN ('UPDATE', 'DELETE')", "TG_OP IN ('INSERT', 'UPDATE')", "'shipments'", "'DIRTY'"],
    why: "patron bulutu: sevkiyat ↔ sipariş kümesinin her yazımı (ekleme/güncelleme/silme) sevkiyatı KIRLI yapar",
  },  {
    name: "document_template_version_guard",
    volatility: "v",
    bodyFragments: ['OLD."publishedAt" IS NOT NULL', 'NEW."compiledLiquid" IS DISTINCT FROM OLD."compiledLiquid"', 'NEW."settings" IS DISTINCT FROM OLD."settings"', "yalnız bir kez"],
    why: "belge şablonu: sürüm içeriği değişmez, yayın damgası bir kez yazılır, yayınlanmış sürüm silinmez",
  },
  {
    name: "devices_merge_no_chain",
    volatility: "v",
    bodyFragments: ['NEW."mergedIntoId"', "'23514'"],
    why: "cihaz birleşme zinciri yasağı (hedef birleşmiş olamaz, kopyası olan birleşemez)",
  },
  {
    name: "device_binding_events_block_tamper",
    volatility: "v",
    bodyFragments: ["pg_trigger_depth() > 1", 'NEW."deviceRefId" IS NULL', "IS NOT DISTINCT FROM OLD", "'23514'"],
    why: "bağlama defteri mührü: yalnız FK SET NULL kaskadı geçer, başka her UPDATE/DELETE reddedilir",
  },
];

const EXPECTED_COLLATIONS: Array<{ name: string; why: string }> = [
  { name: "tr_sort", why: "Türkçe SIRALAMA (arama katlamasının tersi: ç≠c)" },
];

// Gölge kolon sayısı — tek tek listelemek yerine ZEMİN + ifade doğrulaması.
// Tek tek liste 31 satır bakım yükü olurdu ve asıl risk "biri eksildi" değil,
// "hepsi birden düştü / ifade değişti"dir.
const FOLD_COLUMN_MIN = 31;
const FOLD_EXPR_FRAGMENT = "tr_fold";

async function main(): Promise<void> {
  console.log("\n=== Şema-dışı DB invariant guard'ı ===");
  console.log(
    `Beklenen: ${PARTIAL_INDEXES.length} partial index · ${CHECK_CONSTRAINTS.length} CHECK · ${DEFERRABLE_FKS.length} DEFERRABLE FK · ${EXT_STATS.length} statistics\n`
  );

  // ── 1) Partial indexler ──
  console.log("── 1) Partial indexler (predicate + uniqueness) ──");
  const liveIdx = await prisma.$queryRaw<
    Array<{ table_name: string; index_name: string; is_unique: boolean; predicate: string }>
  >`
    SELECT t.relname AS table_name,
           c.relname AS index_name,
           i.indisunique AS is_unique,
           pg_get_expr(i.indpred, i.indrelid) AS predicate
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND i.indpred IS NOT NULL
  `;
  const idxByName = new Map(liveIdx.map((r) => [r.index_name, r]));

  for (const exp of PARTIAL_INDEXES) {
    const live = idxByName.get(exp.index);
    if (!live) {
      // En tehlikeli senaryo: index var ama predicate'i DÜŞMÜŞ (tam index'e
      // dönmüş) → yukarıdaki sorgu (indpred IS NOT NULL) onu hiç getirmez.
      // Ayırt et: aynı adda predicate'siz bir index var mı?
      const full = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT COUNT(*) AS n
        FROM pg_class c
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND c.relname = ${exp.index} AND c.relkind = 'i'
      `;
      const existsAsFull = Number(full[0]?.n ?? 0) > 0;
      check(
        `${exp.index}`,
        false,
        existsAsFull
          ? `PREDICATE DÜŞMÜŞ — index TAM index'e dönmüş (bir migration onu yeniden yaratmış). Beklenen: WHERE ${exp.predicate}`
          : `index HİÇ YOK (${exp.table})`
      );
      continue;
    }
    const predOk = norm(live.predicate) === norm(exp.predicate);
    const uniqOk = live.is_unique === exp.uniq;
    if (predOk && uniqOk) {
      check(`${exp.index}`, true, exp.why);
    } else {
      const problems: string[] = [];
      if (!predOk) problems.push(`predicate DEĞİŞMİŞ: beklenen "${exp.predicate}", canlı "${live.predicate}"`);
      if (!uniqOk)
        problems.push(
          `uniqueness DEĞİŞMİŞ: beklenen ${exp.uniq ? "UNIQUE" : "index"}, canlı ${live.is_unique ? "UNIQUE" : "index"}` +
            (exp.uniq ? " — SED KAYBOLDU, mükerrer kayıt mümkün" : "")
        );
      check(`${exp.index}`, false, problems.join(" | "));
    }
  }
  // Envanter dışı partial index → KIRMIZI.
  // Bir index hem partial hem expression olabilir (indpred + indexprs birlikte);
  // öyle bir nesne iki sorgudan da döner. Sahipliği tek bölüme bağlamak için
  // karşı envanter burada muaf tutulur — aksi halde aynı nesne iki bölümde birden
  // "envanter dışı" sayılır ve düzeltmesi imkânsız bir çifte hata üretir.
  const expectedIdxNames = new Set([
    ...PARTIAL_INDEXES.map((e) => e.index),
    ...EXPRESSION_UNIQUES.map((e) => e.index),
  ]);
  checkNoExtras(
    "1) Partial indexler",
    liveIdx.map((r) => r.index_name),
    expectedIdxNames,
    (n) => {
      const l = idxByName.get(n);
      return `${l?.table_name}.${n} WHERE ${l?.predicate}`;
    }
  );

  // ── 2) CHECK constraintler ──
  console.log("\n── 2) CHECK constraintler (var + validated) ──");
  const liveChecks = await prisma.$queryRaw<
    Array<{ table_name: string; name: string; validated: boolean; def: string }>
  >`
    SELECT conrelid::regclass::text AS table_name,
           conname AS name,
           convalidated AS validated,
           pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE contype = 'c' AND connamespace = 'public'::regnamespace
  `;
  const checkByName = new Map(liveChecks.map((r) => [r.name, r]));

  for (const exp of CHECK_CONSTRAINTS) {
    const live = checkByName.get(exp.name);
    if (!live) {
      check(exp.name, false, `CHECK constraint YOK (${exp.table}) — negatif/sıfır değer artık DB'de engellenmiyor`);
      continue;
    }
    if (!live.validated) {
      if (exp.notValid) {
        // Bilinçli yumuşak kapı — YEŞİL ama GÖRÜNÜR. Gerekçe her koşumda basılır
        // ki "geçici" durum sessizce kalıcılaşmasın.
        check(exp.name, true, `BİLİNÇLİ NOT VALID — ${exp.notValid.slice(0, 90)}`);
        continue;
      }
      // Kırmızı NE YAPILACAĞINI söyler: "doğrulanmamış" tek başına okuyucuyu
      // onarım aracına götürmüyordu (ölçüldü 2026-09-12, taze CI kurulumu).
      check(
        exp.name,
        false,
        "mevcut ama NOT VALID — eski satırlar doğrulanmamış" +
          (exp.onarim ? ` · önce: ${exp.onarim}` : ""),
      );
      continue;
    }
    if (exp.notValid) {
      // Ters yön: envanter "yumuşak" diyor ama kısıt VALIDATE edilmiş → temizlik
      // bitmiş demektir, girdi bayat. Ölü muaf gerçek bir ihlali gizler.
      check(exp.name, false, "envanterde BİLİNÇLİ NOT VALID yazıyor ama kısıt VALIDATE edilmiş — girdiyi kaldır");
      continue;
    }
    check(exp.name, true, live.def.replace(/\s+/g, " ").slice(0, 62));
  }
  // NOT: `contype='c'` yalnız gerçek CHECK'leri getirir. PostgreSQL 18'de NOT NULL
  // kısıtları da kataloğa girdi ama `contype='n'` ile — bu sorguya sızmazlar
  // (dev PG 18.4 / CI PG 16'da sayım birebir aynı çıktı: 25).
  checkNoExtras(
    "2) CHECK constraintler",
    liveChecks.map((r) => r.name),
    new Set(CHECK_CONSTRAINTS.map((e) => e.name)),
    (n) => `${checkByName.get(n)?.table_name}.${n}`
  );

  // ── 3) DEFERRABLE composite FK'lar ──
  console.log("\n── 3) DEFERRABLE composite FK'lar ──");
  const liveFks = await prisma.$queryRaw<
    Array<{ table_name: string; name: string; deferrable: boolean; deferred: boolean; def: string }>
  >`
    SELECT conrelid::regclass::text AS table_name,
           conname AS name,
           condeferrable AS deferrable,
           condeferred AS deferred,
           pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace
  `;
  const fkByName = new Map(liveFks.map((r) => [r.name, r]));

  for (const exp of DEFERRABLE_FKS) {
    const live = fkByName.get(exp.name);
    if (!live) {
      check(
        exp.name,
        false,
        `composite FK YOK (${exp.table}) — muhtemelen bir 'migrate dev' spurious DROP'u uygulanmış (schema.prisma:2557 uyarısı)`
      );
      continue;
    }
    if (!live.deferrable || !live.deferred) {
      check(
        exp.name,
        false,
        `mevcut ama DEFERRABLE INITIALLY DEFERRED DEĞİL (deferrable=${live.deferrable}, deferred=${live.deferred}) — tx içi ara tutarsızlık artık patlar`
      );
      continue;
    }
    check(exp.name, true, "DEFERRABLE INITIALLY DEFERRED");
  }
  // Envanter-dışı DEFERRABLE FK → KIRMIZI. Karşılaştırma kümesi TÜM FK'lar değil,
  // yalnız `condeferrable` olanlardır: sıradan FK'ları Prisma datamodel'den üretir
  // ve `test_schema_drift.ts` doğrular; buranın konusu Prisma'nın temsil EDEMEDİĞİ
  // ertelenmiş kısıtlardır. Yeni bir DEFERRABLE FK sessizce doğarsa (ya da mevcut
  // biri elle DEFERRABLE yapılırsa) `migrate dev` onu her diff'te DROP etmek ister
  // ve kimse bunu bilmez — o yüzden burada tespit ediliyor.
  checkNoExtras(
    "3) DEFERRABLE FK'lar",
    liveFks.filter((r) => r.deferrable).map((r) => r.name),
    new Set(DEFERRABLE_FKS.map((e) => e.name)),
    (n) => `${fkByName.get(n)?.table_name}.${n} — ${fkByName.get(n)?.def}`
  );

  // ── 4) Extended statistics ──
  console.log("\n── 4) Extended statistics ──");
  const liveStats = await prisma.$queryRaw<Array<{ name: string; table_name: string }>>`
    SELECT stxname AS name, stxrelid::regclass::text AS table_name
    FROM pg_statistic_ext
    WHERE stxnamespace = 'public'::regnamespace
  `;
  const statByName = new Map(liveStats.map((r) => [r.name, r]));
  for (const exp of EXT_STATS) {
    const live = statByName.get(exp.name);
    check(
      exp.name,
      live != null,
      live != null
        // Envanter etiketi: istatistik NESNESİNİN tanımını (migration'da yaşıyor)
        // adıyla anar — sorgu yazmıyor, nesneyi tarif ediyor.
        // eslint-disable-next-line no-restricted-syntax
        ? `${live.table_name} — DATE_TRUNC('day') planner tahmini`
        : `statistics nesnesi YOK (${exp.table}) — günlük audit sorgusu yanlış plan seçebilir`
    );
  }
  // Envanter-dışı statistics → KIRMIZI. Bir CREATE STATISTICS raw migration'la
  // gelir ve `schema.prisma` onu bilmez; envantere yazılmazsa bir sonraki
  // Prisma-üretimi migration onu sessizce düşürebilir (bu dosyanın kuruluş hikâyesi).
  checkNoExtras(
    "4) Extended statistics",
    liveStats.map((r) => r.name),
    new Set(EXT_STATS.map((e) => e.name)),
    (n) => `${statByName.get(n)?.table_name}.${n}`
  );

  // ── 5) Expression unique'ler ──
  console.log("\n── 5) Expression unique'ler (var + UNIQUE + ifade + predicate) ──");
  const liveExpr = await prisma.$queryRaw<
    Array<{ table_name: string; index_name: string; is_unique: boolean; expr: string | null; predicate: string | null }>
  >`
    SELECT t.relname AS table_name,
           c.relname AS index_name,
           i.indisunique AS is_unique,
           pg_get_expr(i.indexprs, i.indrelid) AS expr,
           pg_get_expr(i.indpred, i.indrelid) AS predicate
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND i.indexprs IS NOT NULL
  `;
  // pg_get_expr "lower((username)::text)" döner — cast/paren/boşluk/şema fold'la karşılaştır.
  const foldExpr = (s: string) =>
    s.toLowerCase().replace(/public\./g, "").replace(/::text/g, "").replace(/[()\s]/g, "");
  const exprByName = new Map(liveExpr.map((r) => [r.index_name, r]));
  for (const exp of EXPRESSION_UNIQUES) {
    const live = exprByName.get(exp.index);
    if (!live) {
      check(
        exp.index,
        false,
        exp.predicate
          ? `expression index YOK (${exp.table}) — ${exp.why ?? "sed kayıp"}`
          : `expression index YOK (${exp.table}) — case yarışı seddi kayıp`,
      );
      continue;
    }
    const exprOk = live.expr != null && foldExpr(live.expr) === foldExpr(exp.expr);
    const uniqOk = live.is_unique;
    // Predicate yalnız beklenen partial ise ölçülür; beklenmeyen bir predicate de
    // sapmadır (sed daralmış demektir) — iki yön de kırmızı.
    const predOk = exp.predicate ? live.predicate != null && norm(live.predicate) === norm(exp.predicate) : live.predicate == null;
    if (exprOk && uniqOk && predOk) {
      check(exp.index, true, exp.predicate ? `${exp.expr} WHERE ${exp.predicate}` : exp.expr);
    } else {
      check(
        exp.index,
        false,
        (!uniqOk ? "UNIQUE düşmüş — sed kayboldu. " : "") +
          (!exprOk ? `ifade DEĞİŞMİŞ: beklenen ${exp.expr}, canlı ${live.expr ?? "?"}. ` : "") +
          (!predOk ? `predicate DEĞİŞMİŞ: beklenen ${exp.predicate ?? "(yok)"}, canlı ${live.predicate ?? "(yok)"}` : ""),
      );
    }
  }
  // Envanter-dışı expression index → KIRMIZI. Partial envanteri burada muaf
  // (bkz. 1. bölümdeki karşılıklı muafiyet notu — nesnenin sahibi tek bölüm olsun).
  checkNoExtras(
    "5) Expression index'ler",
    liveExpr.map((r) => r.index_name),
    new Set([...EXPRESSION_UNIQUES.map((e) => e.index), ...PARTIAL_INDEXES.map((e) => e.index)]),
    (n) => {
      const l = exprByName.get(n);
      return `${l?.table_name}.${n} ON (${l?.expr})`;
    }
  );

  // ── 6) Trigger'lar ──
  // Prisma trigger'ı ŞEMADA TEMSİL EDEMEZ — yani bu bölüm olmadan bir trigger
  // sessizce kaybolabilir ve kaybını hiçbir şey söylemez. Diğer şema-dışı
  // nesnelerden FARKI: partial index kaybolursa sorgu yavaşlar (sonuç doğru
  // kalır), trigger kaybolursa VERİ YAZILMAZ ve raporlar sessizce boşalır.
  console.log("\n── 6) Trigger'lar (var + zamanlama + olay) ──");
  const liveTriggers = await prisma.$queryRaw<
    Array<{ table_name: string; trigger_name: string; def: string }>
  >`
    SELECT t.relname AS table_name,
           tg.tgname  AS trigger_name,
           pg_get_triggerdef(tg.oid) AS def
    FROM pg_trigger tg
    JOIN pg_class t     ON t.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND NOT tg.tgisinternal
  `;
  const trgByName = new Map(liveTriggers.map((r) => [r.trigger_name, r]));
  for (const exp of TRIGGERS) {
    const live = trgByName.get(exp.trigger);
    if (!live) {
      check(exp.trigger, false, `trigger YOK (${exp.table}) — ${exp.why}`);
      continue;
    }
    // Zamanlama LOAD-BEARING: AFTER trigger NEW'i değiştiremez, yani BEFORE
    // düşerse damgalama sessizce hiçbir şey yazmaz (hata da vermez).
    const defN = norm(live.def);
    const timingOk = exp.timing.every((frag) => defN.includes(norm(frag)));
    check(
      exp.trigger,
      timingOk,
      timingOk ? `${exp.table} · ${exp.timing.join(" ")}` : `tanım DEĞİŞMİŞ: ${live.def}`
    );
  }
  checkNoExtras(
    "6) Trigger'lar",
    liveTriggers.map((r) => r.trigger_name),
    new Set(TRIGGERS.map((e) => e.trigger)),
    (n) => `${trgByName.get(n)?.table_name}.${n}`
  );


  // ── 7) Uzantılar ──────────────────────────────────────────────────────────
  console.log("\n── 7) Uzantılar ──");
  const liveExt = await prisma.$queryRaw<Array<{ extname: string; extversion: string }>>`
    SELECT extname, extversion FROM pg_extension
  `;
  const extNames = new Set(liveExt.map((e) => e.extname));
  for (const exp of REQUIRED_EXTENSIONS) {
    check(exp.name, extNames.has(exp.name), exp.why);
  }
  checkNoExtras(
    "7) Uzantılar",
    liveExt.map((e) => e.extname).filter((n) => !TOLERATED_EXTENSIONS.has(n)),
    new Set(REQUIRED_EXTENSIONS.map((e) => e.name)),
    (n) => n
  );

  // ── 8) Fonksiyon + collation ──────────────────────────────────────────────
  console.log("\n── 8) Katlama fonksiyonu + sıralama collation'ı ──");
  const liveFns = await prisma.$queryRaw<Array<{ proname: string; vol: string; body: string }>>`
    SELECT p.proname, p.provolatile::text AS vol, pg_get_functiondef(p.oid) AS body
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname = ANY(${EXPECTED_FUNCTIONS.map((f) => f.name)})
  `;
  const fnByName = new Map(liveFns.map((f) => [f.proname, f]));
  for (const exp of EXPECTED_FUNCTIONS) {
    const live = fnByName.get(exp.name);
    if (!live) {
      check(exp.name, false, `fonksiyon YOK — ${exp.why}`);
      continue;
    }
    check(`${exp.name} IMMUTABLE`, live.vol === exp.volatility, `volatility=${live.vol} (beklenen ${exp.volatility})`);
    const missing = exp.bodyFragments.filter((f) => !live.body.includes(f));
    check(
      `${exp.name} gövde parmak izi`,
      missing.length === 0,
      missing.length === 0 ? exp.why : `EKSİK adım: ${missing.join(", ")} — JS ikiziyle ayrışmış olabilir`
    );
  }
  const liveColl = await prisma.$queryRaw<Array<{ collname: string; provider: string }>>`
    SELECT collname, collprovider::text AS provider FROM pg_collation
    WHERE collnamespace = 'public'::regnamespace
  `;
  const collNames = new Set(liveColl.map((c) => c.collname));
  for (const exp of EXPECTED_COLLATIONS) {
    check(exp.name, collNames.has(exp.name), exp.why);
  }
  checkNoExtras(
    "8) Collation'lar",
    liveColl.map((c) => c.collname),
    new Set(EXPECTED_COLLATIONS.map((e) => e.name)),
    (n) => n
  );

  // ── 9) Katlanmış gölge kolonlar ───────────────────────────────────────────
  console.log("\n── 9) Katlanmış gölge kolonlar (GENERATED STORED) ──");
  const liveGen = await prisma.$queryRaw<Array<{ tbl: string; col: string; expr: string }>>`
    SELECT c.relname AS tbl, a.attname AS col,
           pg_get_expr(d.adbin, d.adrelid) AS expr
    FROM pg_attribute a
    JOIN pg_class c     ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE n.nspname = 'public' AND a.attgenerated = 's' AND NOT a.attisdropped
  `;
  // ⚠️ KÖRLÜK ZEMİNİ: sorgu bir refactor'da boşa düşerse "hiç kolon yok" ile
  // "hepsi doğru" aynı yeşile çıkardı.
  check(
    `körlük zemini: ≥${FOLD_COLUMN_MIN} gölge kolon bulundu`,
    liveGen.length >= FOLD_COLUMN_MIN,
    `${liveGen.length} kolon`
  );
  const wrongExpr = liveGen.filter((g) => !(g.expr ?? "").includes(FOLD_EXPR_FRAGMENT));
  check(
    "her gölge kolon tr_fold() ile üretiliyor",
    wrongExpr.length === 0,
    wrongExpr.length === 0
      ? `${liveGen.length} kolonun tamamı`
      : `ifadesi FARKLI: ${wrongExpr.map((g) => `${g.tbl}.${g.col}`).join(", ")}`
  );
  // ⚠️ BU İKİ KONTROL `base.service.ts`'in YAZMA/SIRALAMA/FİLTRE SÜZGECİNİ
  // TAŞIYOR. Prisma 7 runtime DMMF'i "bu kolonu DB üretiyor" bilgisini taşımıyor
  // (alan başına yalnız name/kind/type), o yüzden uygulama `Fold` son ekine
  // bakıyor. Sözleşme İKİ YÖNLÜ olmak zorunda:
  //   ileri  — GENERATED bir kolon `Fold` ile bitmezse süzgeç onu KAÇIRIR →
  //            istemci o alanı gönderince PostgreSQL 500 verir.
  //   geri   — `Fold` ile biten SIRADAN bir kolon eklenirse süzgeç onu YANLIŞLIKLA
  //            düşürür → alan sessizce hiç yazılmaz (çok daha sinsi).
  const notFoldNamed = liveGen.filter((g) => !g.col.endsWith("Fold"));
  check(
    "adlandırma sözleşmesi (ileri): her GENERATED kolon `<kolon>Fold`",
    notFoldNamed.length === 0,
    notFoldNamed.map((g) => `${g.tbl}.${g.col}`).join(", ") || "sapma yok"
  );
  const foldNamedNotGenerated = await prisma.$queryRaw<Array<{ tbl: string; col: string }>>`
    SELECT c.relname AS tbl, a.attname AS col
    FROM pg_attribute a
    JOIN pg_class c     ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname LIKE '%Fold' AND a.attgenerated <> 's'
  `;
  check(
    "adlandırma sözleşmesi (geri): `Fold` ile biten sıradan kolon YOK",
    foldNamedNotGenerated.length === 0,
    foldNamedNotGenerated.map((g) => `${g.tbl}.${g.col}`).join(", ") ||
      "sapma yok — süzgeç yalnız DB-üretimli kolonları düşürüyor"
  );

  // ── 10) Satıcı (sistem) hesabı TEKİLLİĞİ ──────────────────────────────────
  // NEDEN BURADA: bu bir DB invariantıdır ama şema onu İFADE EDEMEZ —
  // `isSystemAccount` üzerinde partial unique kurulamaz (kolon bir bayraktır,
  // "yalnız bir satır true olabilir" kısıtı ancak `WHERE "isSystemAccount"`
  // predicate'li ifade-unique ile yazılabilirdi ve o da tek-satır tablosu
  // taklidi olurdu). Uygulama tarafında kurulum script'i (`npm run
  // superadmin:kur` → `scripts/superadmin-olustur.ts`) `findFirst` ile
  // idempotenttir; ikinci bir satır ancak ELLE SQL / içe aktarım / bozuk bir
  // migration ile doğar.
  //
  // NEDEN ÖNEMLİ: `getEffectivePermissions` bypass'ı ve `flagWriteGuard`ın
  // supabı "sistem hesabı" kavramını TEKİL sayar; kurulum script'i de hem
  // idempotentlik dalını hem `--rotate` rotasyonunu `findFirst` ile bulduğu
  // satıra uygular. İki satır varsa rotasyon hangisini güncelleyeceğini SIRAYA
  // bırakır (deterministik değil) ve rotasyon sonrası satıcı "parola
  // çalışmıyor" der — hiçbir yerde hata görünmeden.
  // ⚠️ 2026-09-03 (P8): boot job'ı artık hesap YARATMAZ/ROTASYONLAMAZ —
  // `.env` tohumlama yolu kaldırıldı, tek yazar script'tir.
  //
  // ⚠️ `test_superadmin.ts` geçici olarak İKİNCİ bir sistem hesabı yaratır ve
  // siler → bu iki bekçi EŞZAMANLI KOŞMAZ.
  console.log("\n── 10) Satıcı (sistem) hesabı tekilliği ──");
  const sistemHesaplari = await prisma.$queryRaw<Array<{ id: string; username: string }>>`
    SELECT id, username FROM users WHERE "isSystemAccount" = true ORDER BY "createdAt"
  `;
  check(
    "sistem hesabı en fazla 1 satır",
    sistemHesaplari.length <= 1,
    sistemHesaplari.length <= 1
      ? `${sistemHesaplari.length} satır`
      : `${sistemHesaplari.length} satır: ${sistemHesaplari.map((u) => u.username).join(", ")} — ` +
        "kurulum script'i (`npm run superadmin:kur`) İLK satırı çözer; rotasyon " +
        "hangisini güncelleyeceğini SIRAYA bırakır — fazlalık satır elle silinmeli"
  );

  // VALIDATE EDİLMEMİŞ KISIT — migration ihlalli eski satır bulunca kısıtı NOT VALID bırakır;
  // ölçüm `/api/admin/health`in okuduğu helper'ın KENDİSİYLE yapılır.
  class GeriAl extends Error {}
  let sondaGordu = false;
  await prisma
    .$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`CREATE TEMP TABLE kapi_sonda_nv (x int) ON COMMIT DROP`);
      await tx.$executeRawUnsafe(`ALTER TABLE kapi_sonda_nv ADD CONSTRAINT kapi_sonda_nv_ck CHECK (x > 0) NOT VALID`);
      // Temp tablo pg_temp şemasında: public süzgeci onu GÖRMEMELİ.
      const temp = await readUnvalidatedConstraints(tx);
      await tx.$executeRawUnsafe(`ALTER TABLE "swatches" DROP CONSTRAINT "swatches_status_shape"`);
      await tx.$executeRawUnsafe(`ALTER TABLE "swatches" ADD CONSTRAINT "swatches_status_shape" CHECK (true) NOT VALID`);
      sondaGordu = !temp.includes("kapi_sonda_nv_ck") && (await readUnvalidatedConstraints(tx)).includes("swatches_status_shape");
      throw new GeriAl();
    }, { timeout: 30_000 })
    .catch((e) => { if (!(e instanceof GeriAl)) throw e; });
  check("sonda: NOT VALID bırakılan public kısıt helper'da görünür, temp şema görünmez", sondaGordu);
  const nv = await readUnvalidatedConstraints();
  check("validate edilmemiş (NOT VALID) kısıt YOK", nv.length === 0,
    nv.length ? `NOT VALID: ${nv.join(", ")} — ihlalli eski satır var; kuru döküm: scripts/kartela_durum_anomali.ts (swatches_status_shape)` : "0");

  console.log("\n── 11) NULLS NOT DISTINCT tekillikler (Prisma `@@unique` adı, bayrak ham SQL'de) ──");
  // Prisma `@@unique`i NULLS NOT DISTINCT bayrağını İFADE EDEMEZ ve drift'te GÖRMEZ: indeksi yeniden kuran bir
  // migration bayrağı sessizce düşürür → NULL kolonlu anahtar yeniden çiftlenir. Burada bayrak ölçülür.
  const NULLS_NOT_DISTINCT_UNIQUES: Array<{ table: string; index: string; why: string }> = [
    // E4 (migration 20261029160000): gönderensiz (SENDER kapsamı) öğrenme de tekil; `INSERT … ON CONFLICT` hedefi.
    // D2b (migration 20261031210300): anahtar özellik kapsamını (propertyId) da taşır; kapsamsız (NULL) satır da tekil.
    { table: "delivery_note_aliases", index: "delivery_note_aliases_scope_senderCustomerId_propertyId_raw_key", why: "sözlük anahtarı NULL gönderen/kapsamda da tek satır (bekçi test_gelen_belge_onay §16)" },
    // Kısmi (WHERE) canlı-tekillik indeksleri: NULL kolonlu anahtar (adımsız iş · tezgahsız eşleme · kişisiz/izinsiz kural) da tek canlı satır.
    { table: "service_billing_links", index: "service_billing_links_active_uq", why: "adımsız (workOrderStepId NULL) iş başına tek aktif hizmet bağı (H7, 20261029140000; F4 levent kolonuyla yeniden kuruldu 20261108101550)" },
    { table: "loom_alarm_tier_rules", index: "loom_alarm_tier_rules_live_uq", why: "userId/permissionCode NULL kuralda da tek canlı satır (20261011200000)" },
    { table: "machine_stop_code_maps", index: "machine_stop_code_maps_live_uq", why: "tezgahsız (machineId NULL) kart tipi geneli eşleme de tekil (20261012140000)" },
  ];
  const nnd = await prisma.$queryRaw<Array<{ index_name: string; is_unique: boolean; nnd: boolean }>>`
    SELECT c.relname AS index_name, i.indisunique AS is_unique, i.indnullsnotdistinct AS nnd
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
  `;
  const nndByName = new Map(nnd.map((r) => [r.index_name, r]));
  for (const exp of NULLS_NOT_DISTINCT_UNIQUES) {
    const live = nndByName.get(exp.index);
    check(exp.index, !!live && live.is_unique && live.nnd,
      !live ? `index HİÇ YOK (${exp.table})` : !live.is_unique ? "UNIQUE değil — SED KAYBOLDU" : !live.nnd ? "NULLS NOT DISTINCT DÜŞMÜŞ — NULL kolonlu anahtar çiftlenebilir" : exp.why);
  }

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  if (fail > 0) {
    console.log(
      "\nDÜŞTÜYSE iki ayrı senaryo var — mesaj hangisi olduğunu söylüyor:\n" +
        "  (a) BEKLENEN NESNE KAYIP/BOZUK → bir migration şema-dışı bir DB nesnesini yok\n" +
        "      etmiş. Onarım deseni: 20260612100000_repartialize_after_native_uuid —\n" +
        "      DROP INDEX + CREATE INDEX ... WHERE ... ile predicate'i geri koy. Nesne\n" +
        "      KASTEN kaldırıldıysa bu dosyadaki beklenen listeden de çıkar.\n" +
        "  (b) ENVANTER-DIŞI NESNE → DB'de beklenen listede olmayan bir nesne var.\n" +
        "      Doğru tepki nesneyi SİLMEK DEĞİL: yeni eklediğin partial index/CHECK/\n" +
        "      DEFERRABLE FK/statistics ise bu dosyadaki ilgili diziye yaz (gerekçe\n" +
        "      cümlesiyle). Sen eklemediysen nereden geldiğini bul — elle açılmış bir\n" +
        "      nesne bir sonraki Prisma migration'ında sessizce kaybolur."
    );
  }
}

main()
  .catch((e) => {
    console.error("HATA:", e);
    fail++;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exitCode ||= fail > 0 ? 1 : 0;
  });
