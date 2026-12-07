// =============================================================================
// SİSTEM OLAYI ADLARI — BEYAN EDİLMİŞ SÖZLEŞME (türetilmiş envanter DEĞİL)
// =============================================================================
// `AuditService.logEvent({ action })` yalnız buradaki adlardan birini yazabilir.
//
// ⚠️ NEDEN BEYAN, NEDEN TÜRETME: küme ölçülerek bulunamıyor (ölçüldü 2026-09-12).
// Kaynakta dizge arayan tarama, adı SABİTTEN kurulan çağrıları göremez (6 ad) ve
// yalnız `src/` tararsa betiklerden yazılan adları da göremez (7 onarım izi);
// DB'den `DISTINCT action` okumak ise yalnız KOŞMUŞ yolları görür. İkisinin
// BİRLEŞİMİ bile gerçek kümeyi vermedi. Ölçülebilen bir gerçeklik yoksa beyan
// edilmiş bir sözleşme kurulur; kapı sonra UYUMU ölçer.
//
// ⚠️ "DB'de yok" BİR BULGU DEĞİLDİR ve oran şaşırtıcı: ÖLÇÜLDÜ 2026-09-13 —
// fabrikanın canlı yedeği 16, demo veritabanı 12 farklı ad yazmış, BİRLEŞİM 18 ⇒
// aşağıdaki 52 adın **34'ü hiç yazılmamış** ve hepsi meşru kod yolu
// (`AUDIT_ARCHIVE` 6 ayda bir · `UNCAUGHT_EXCEPTION` felaket yolu · `DB_COPY_*`
// elle tetiklenen tur · `SETTINGS_PASSWORD_*` fabrika kapıyı hiç kurmadı).
// Ters yön de ölçüldü: DB'de olup sözleşmede OLMAYAN ad **0**. Temizlemeye kalkma.
//
// ⚠️ ARŞİV: yazan kodu kalmamış ad SİLİNMEZ. Bir olay adı bir kez yazıldıysa adı
// sonsuza kadar OKUNABİLİR kalmalıdır — yazan kodun ölmesi, yazılmış satırın ölmesi
// değildir (defter doktrininin etiket tarafı). Böyle adlar `ARCHIVED_EVENTS`e girer:
// kapı onları "çağrı yeri yok" diye kırmızıya çevirmez, Türkçe etiketleri ZORUNLU kalır.
//
// Ayna: `Electron/src/lib/audit-labels.ts` → `EVENT_ACTION_LABELS` (kapı iki yönlü ölçer).
// =============================================================================

/** Kimlik doğrulama olayları. */
const AUTH_EVENTS = {
  LOGIN_SUCCESS: "LOGIN_SUCCESS",
  LOGIN_FAILED: "LOGIN_FAILED",
  /** Ardışık başarısız deneme eşiği aşıldı. */
  LOGIN_LOCKED: "LOGIN_LOCKED",
  /** Yönetici kilitli bir giriş kovasını kaldırdı (O4). */
  LOGIN_LOCK_RELEASED: "LOGIN_LOCK_RELEASED",
  /** Yönetici başka bir açık oturumu sonlandırdı (Bağlı İstemciler → Açık oturumlar). */
  SESSION_REVOKED_BY_ADMIN: "SESSION_REVOKED_BY_ADMIN",
  /** Açık oturum varken giriş engellendi. */
  LOGIN_CONFLICT: "LOGIN_CONFLICT",
  LOGOUT: "LOGOUT",
} as const;

/** Süreç ve çalışma zamanı. */
const RUNTIME_EVENTS = {
  STARTUP: "STARTUP",
  ERROR: "ERROR",
  UNHANDLED_REJECTION: "UNHANDLED_REJECTION",
  UNCAUGHT_EXCEPTION: "UNCAUGHT_EXCEPTION",
  /** 6 ayda bir koşan arşivleme işi — "DB'de yok" normaldir. */
  AUDIT_ARCHIVE: "AUDIT_ARCHIVE",
  /** Gece bakımı: saklama süresi dolan audit ARŞİVİ satırları budandı (sayı + kesim yükte). */
  AUDIT_ARCHIVE_PURGE: "AUDIT_ARCHIVE_PURGE",
  /** Gece/elle doğrulama zincirde kurcalama buldu (bulgular yükte). */
  AUDIT_CHAIN_BROKEN: "AUDIT_CHAIN_BROKEN",
  /** Gece bakımı: tüketilmeden süresi dolan 2FA kurulum pencereleri (aday sır taşır) budandı. */
  TOTP_ENROLLMENT_PURGE: "TOTP_ENROLLMENT_PURGE",
  /** Bir kullanıcının hızlı PIN'i / kart kodu OKUNDU — güvenlik olayı. */
  USER_CREDENTIAL_READ: "USER_CREDENTIAL_READ",
  PERIPHERAL_TEST: "PERIPHERAL_TEST",
} as const;

/** Yedekleme ve dış kopya. */
const BACKUP_EVENTS = {
  BACKUP_TRIGGER: "BACKUP_TRIGGER",
  BACKUP_COMPLETED: "BACKUP_COMPLETED",
  BACKUP_FAILED: "BACKUP_FAILED",
  BACKUP_DOWNLOAD: "BACKUP_DOWNLOAD",
  BACKUP_RESTORE_PREVIEW: "BACKUP_RESTORE_PREVIEW",
  /** Şifreli yedeği açmak için verilen yedek parolası yanlış (parola yüke GİRMEZ). */
  BACKUP_PASSWORD_FAILED: "BACKUP_PASSWORD_FAILED",
  OFFSITE_REMOTE_AUTHORIZED: "OFFSITE_REMOTE_AUTHORIZED",
  /** Günlük bakım: süresi dolan geri dönüş (premigrate_) yedekleri silindi — ad listesi yükte. */
  BACKUP_ROTATED: "BACKUP_ROTATED",
} as const;

/** Kopyaya geri yükleme turu (elle tetiklenir — DB'de olmaması normal). */
const DB_COPY_EVENTS = {
  DB_COPY_STARTED: "DB_COPY_STARTED",
  DB_COPY_VERIFIED: "DB_COPY_VERIFIED",
  DB_COPY_COMPLETED: "DB_COPY_COMPLETED",
  DB_COPY_FAILED: "DB_COPY_FAILED",
  DB_COPY_DROPPED: "DB_COPY_DROPPED",
  DB_SWAP_COMMAND_ISSUED: "DB_SWAP_COMMAND_ISSUED",
} as const;

/** İçe aktarım ve katalog uzlaştırması. */
const IMPORT_EVENTS = {
  IMPORT_RUN: "IMPORT_RUN",
  /** Koşumun yazdığı satırların ters kaydı (koşum silinmez, damgalanır). */
  IMPORT_REVERT: "IMPORT_REVERT",
  CONFIG_BUNDLE_IMPORT: "CONFIG_BUNDLE_IMPORT",
  PERMISSION_CATALOG_RECONCILED: "PERMISSION_CATALOG_RECONCILED",
  PERMISSION_CATALOG_RECONCILE_FAILED: "PERMISSION_CATALOG_RECONCILE_FAILED",
  ROLE_TEMPLATE_CATALOG_RECONCILED: "ROLE_TEMPLATE_CATALOG_RECONCILED",
  /** Boot uzlaştırması katalogda olup DB'de olmayan numara serilerini doğurdu. */
  NUMBER_SERIES_SEEDED: "NUMBER_SERIES_SEEDED",
  /**
   * Eski `workorder.partyCodeAuto` bayrağı `numberSource`a TEK SEFERLİK göç etti.
   * Damgalıdır: bir daha koşmaz, yani bu olay kurulum başına EN ÇOK BİR KEZ görünür.
   */
  NUMBER_SOURCE_MIGRATED: "NUMBER_SOURCE_MIGRATED",
  /** Biçim kolonları `number_series_lines` tablosuna TEK SEFERLİK taşındı. */
  NUMBER_SERIES_LINES_MIGRATED: "NUMBER_SERIES_LINES_MIGRATED",
  /** İleri tarihli bir biçim satırı VADESİ GELDİĞİ için yürürlüğe alındı. */
  NUMBER_SERIES_LINE_ACTIVATED: "NUMBER_SERIES_LINE_ACTIVATED",
} as const;

/** Süperadmin, sistem hesabı, modül profili. */
const ADMIN_EVENTS = {
  SUPERADMIN_PROVISIONED: "SUPERADMIN_PROVISIONED",
  SUPERADMIN_ROTATED: "SUPERADMIN_ROTATED",
  SUPERADMIN_DEFAULT_PROVISIONED: "SUPERADMIN_DEFAULT_PROVISIONED",
  SUPERADMIN_DEFAULT_TAKEN_OVER: "SUPERADMIN_DEFAULT_TAKEN_OVER",
  SUPERADMIN_ABSENT_MODULE_WRITE: "SUPERADMIN_ABSENT_MODULE_WRITE",
  SYSTEM_ACCOUNT_WRITE_BLOCKED: "SYSTEM_ACCOUNT_WRITE_BLOCKED",
  /** Mandallı kurulumda geçerli mührü olmayan sistem hesabı yetki alamadı (süreç başına hesap başına bir kez). */
  SYSTEM_ACCOUNT_SEAL_INVALID: "SYSTEM_ACCOUNT_SEAL_INVALID",
  /** Sistem hesabı kurulum aracıyla mühürlendi (`superadmin:kur -- --muhurle`). */
  SYSTEM_ACCOUNT_SEALED: "SYSTEM_ACCOUNT_SEALED",
  MODULE_PROFILE_APPLIED: "MODULE_PROFILE_APPLIED",
  /** G5 — yalnız-okuma DB rolünün parolası yenilendi ve BİR KEZ gösterildi (yükte parola YOK). */
  READ_ONLY_DB_PASSWORD_ROTATED: "READ_ONLY_DB_PASSWORD_ROTATED",
} as const;

/** Kısa kimlikler (hızlı PIN + QR kart) — özet, anahtar emaneti. Değer ve anahtar yüke GİRMEZ. */
const SHORT_CREDENTIAL_EVENTS = {
  /** Düz PIN/kartlar özete çevrildi (`scripts/kisa-kimlik.ts donustur --apply`). */
  SHORT_CREDENTIAL_CONVERTED: "SHORT_CREDENTIAL_CONVERTED",
  /** Anahtar yedek alıcılarına mühürlendi (ilk kez ya da alıcı kümesi değişti). */
  SHORT_CREDENTIAL_ESCROW_SEALED: "SHORT_CREDENTIAL_ESCROW_SEALED",
  /** Başka makineden gelen özetlerin anahtarı emanetten halkaya geri kondu. */
  SHORT_CREDENTIAL_KEY_RESTORED: "SHORT_CREDENTIAL_KEY_RESTORED",
  /** Halka dosyası yokken DB'de eski anahtar izi vardı: halka yeniden üretildi (yük: kid listesi + sayılar). */
  SHORT_CREDENTIAL_RING_LOST: "SHORT_CREDENTIAL_RING_LOST",
  /** Yönetici toplu hızlı PIN sıfırladı (kişi başı satır ayrıca `USER_QUICK_PIN`). */
  SHORT_CREDENTIAL_BULK_RESET: "SHORT_CREDENTIAL_BULK_RESET",
  /** Düz saklanan TOTP sırları açılışta halka anahtarıyla sarıldı (sayılar; sır yüke girmez). */
  TOTP_SECRET_WRAPPED: "TOTP_SECRET_WRAPPED",
  /** Tezgah Salonu toplu koşum işlemi özeti (koşum başı satırlar ayrıca `MACHINE_RUN`). */
  MACHINE_RUN_BULK: "MACHINE_RUN_BULK",
  /** Tezgah Salonu toplu duruş işlemi özeti — aç · kapat · geri al (duruş başı satırlar ayrıca `MACHINE_STOP_EVENT`). */
  MACHINE_STOP_BULK: "MACHINE_STOP_BULK",
} as const;

/** Kurulum kimliği (servis keşfi). */
const DISCOVERY_EVENTS = {
  INSTALLATION_ID_CREATED: "INSTALLATION_ID_CREATED",
  /** Görülmesi NORMAL DEĞİL: kimlik yenilenince sahadaki her cihaz uyarı alır. */
  INSTALLATION_ID_REGENERATED: "INSTALLATION_ID_REGENERATED",
} as const;

/**
 * Lisans motoru — YALNIZ geçiş/kabul/yaptırım/özet (her başarısız yoklama DEĞİL: dış ağ
 * hatası beklenen bir durumdur, defteri şişirmez). Anahtar, kira metni ve proxy kimliği yüke GİRMEZ.
 */
const LICENSE_EVENTS = {
  /** Geçerlilik / hesaplanan ya da uygulanan kademe / kip değişti. */
  LICENSE_STATE_CHANGED: "LICENSE_STATE_CHANGED",
  /** Satıcıdan gelen yeni kira doğrulanıp kabul edildi (yoklama, etkinleştirme, çevrimdışı, taşıma, DR). */
  LICENSE_LEASE_ACCEPTED: "LICENSE_LEASE_ACCEPTED",
  /** Kiradaki sunucu kararı (K0–K5, dondurulan modül, devir) değişti. */
  LICENSE_SANCTION_CHANGED: "LICENSE_SANCTION_CHANGED",
  /** Daha yüksek sıralı iptal belgesi (G4) doğrulanıp benimsendi (sıra + kayıt sayısı; belge metni yüke GİRMEZ). */
  LICENSE_REVOCATION_ADOPTED: "LICENSE_REVOCATION_ADOPTED",
  /** Gözlem kipinin günlük özeti (hesaplanan kademe + "reddederdim" sayaçları). */
  LICENSE_OBSERVATION_SUMMARY: "LICENSE_OBSERVATION_SUMMARY",
  /** Yöneticinin lisans eylemi (etkinleştir, çevrimdışı yanıt, taşıma, DR, proxy, veri dışarı). */
  LICENSE_ADMIN_ACTION: "LICENSE_ADMIN_ACTION",
} as const;

/** Patron bulutu — fabrika yöneticisinin buluta verdiği emir (iz fabrikada da kalır; bulut kendi denetimini yazar). */
const PATRON_CLOUD_EVENTS = {
  /** Fabrika panelinden bir bulut hesabı kilitlendi (`POST /api/patron-bulut/hesap/:id/kilitle`). */
  PATRON_CLOUD_ACCOUNT_LOCKED: "PATRON_CLOUD_ACCOUNT_LOCKED",
} as const;

/**
 * Ayar şifresi olayları.
 * ⚠️ BU AİLE KAPININ KÖR NOKTASIYDI: çağrı yerleri adı SABİTTEN kuruyor
 * (`action: SETTINGS_PASSWORD_EVENTS.FAILED`), bu yüzden kaynakta dizge arayan
 * tarama onları hiç görmedi ve altı olayın Türkçesi aylarca eksik kaldı (ekran ham
 * `SETTINGS_PASSWORD_FAILED` basıyordu). Sabit artık BU BİRLİKTEN türetiliyor
 * (`settings-password.service.ts` içinde `satisfies`), yani kaçak yeniden doğamaz.
 */
const SETTINGS_PASSWORD_EVENT_NAMES = {
  SETTINGS_PASSWORD_SET: "SETTINGS_PASSWORD_SET",
  SETTINGS_PASSWORD_ROTATED: "SETTINGS_PASSWORD_ROTATED",
  SETTINGS_PASSWORD_REVOKED: "SETTINGS_PASSWORD_REVOKED",
  SETTINGS_PASSWORD_USED: "SETTINGS_PASSWORD_USED",
  SETTINGS_PASSWORD_FAILED: "SETTINGS_PASSWORD_FAILED",
  SETTINGS_PASSWORD_LOCKED: "SETTINGS_PASSWORD_LOCKED",
} as const;

/**
 * ONARIM / BACKFILL İZLERİ — `scripts/*.ts` `--apply` koşumlarının bıraktığı iz.
 * ⚠️ BU GRUP BİRLİK SAYESİNDE BULUNDU: ilk hasadım yalnız `src/` tarıyordu (bekçi
 * dosyalarındaki ad listelerini çağrı yeri saymamak için) ve bu yedi adı GÖRMEDİ;
 * `typecheck:scripts` onları ilk koşumda yakaladı. Hiçbirinin Türkçesi yoktu, yani
 * üretimde koşacak onarım script'lerinin izi Sistem Kayıtları'nda ham kod olarak
 * görünecekti. Çoğu `lib/onarim-izi.ts` üzerinden yazılır (o dosya da artık
 * `SystemEventName` istiyor), `ROLL_WAREHOUSE_BACKFILL` doğrudan `logEvent` çağırır.
 */
const REPAIR_EVENTS = {
  DENETIM_ONARIM: "DENETIM_ONARIM",
  MASTER_DATA_NAME_NORMALIZE: "MASTER_DATA_NAME_NORMALIZE",
  ROLL_FOLD_AND_REASON_BACKFILL: "ROLL_FOLD_AND_REASON_BACKFILL",
  ROLL_EXIT_QUALITY_BACKFILL: "ROLL_EXIT_QUALITY_BACKFILL",
  ROLL_LABEL_CUSTOMER_BACKFILL: "ROLL_LABEL_CUSTOMER_BACKFILL",
  ROLL_PRODUCTION_TIMESTAMPS_BACKFILL: "ROLL_PRODUCTION_TIMESTAMPS_BACKFILL",
  ROLL_WAREHOUSE_BACKFILL: "ROLL_WAREHOUSE_BACKFILL",
  TAMBUR_UNDO_CANCEL_MARKER_BACKFILL: "TAMBUR_UNDO_CANCEL_MARKER_BACKFILL",
  /** Kartela durum anomalisi düzeltme (K2, 2026-09-26) — `scripts/kartela_durum_anomali.ts`. */
  SWATCH_STATUS_ANOMALY_FIX: "SWATCH_STATUS_ANOMALY_FIX",
  /** Kasa defteri geçmiş doldurma (tek yazar dilimi, 2026-09-18) — `scripts/migrate_cash_ledger_backfill.ts`. */
  CASH_LEDGER_PAYMENT_BACKFILL: "CASH_LEDGER_PAYMENT_BACKFILL",
  /** Sipariş yönü geri doldurma (2026-09-23) — `scripts/backfill_order_destination.ts`. */
  ORDER_DESTINATION_BACKFILL: "ORDER_DESTINATION_BACKFILL",
  /** Top aşaması geri doldurma (2026-11-10) — `scripts/backfill_roll_stage.ts`. */
  ROLL_STAGE_BACKFILL: "ROLL_STAGE_BACKFILL",
  /** Top durum defteri eski iptaller (K-A3, 2026-09-25) — `scripts/backfill_roll_status_events.ts`. */
  ROLL_STATUS_EVENTS_BACKFILL: "ROLL_STATUS_EVENTS_BACKFILL",
  /** İş emri hareket defteri geçmiş doldurma (D7, 2026-09-25) — `scripts/backfill_workorder_events.ts`. */
  WORK_ORDER_EVENTS_BACKFILL: "WORK_ORDER_EVENTS_BACKFILL",
  /** Görünen ad değişikliği katalog satırlarına (2026-10-11) — `scripts/terim_katalog_metin_gocu.ts`. */
  TERM_CATALOG_TEXT_MIGRATED: "TERM_CATALOG_TEXT_MIGRATED",
} as const;

/**
 * ARŞİV — yazan kodu KALMAMIŞ ama yazılmış satırları DB'de duran adlar.
 * Kapı bunlar için "çağrı yeri yok" diye kırmızı vermez; Türkçe etiketleri ZORUNLU.
 * ⚠️ Buraya ad eklemek bir KARARDIR: yazan kodun kaldırıldığı ÖLÇÜLDÜKTEN sonra
 * taşınır (ölçüm 2026-09-12: ikisi de `Teks-Erp/src`te 0 eşleşme).
 */
export const ARCHIVED_EVENTS = {
  // G4 hash zinciri: bu iki adı YALNIZ DB yazar (uygulama `logEvent` ile yazamamalı — tip kapısı
  // bunu sağlar). START migration 20261013120000'de bir kez · CUT `audit_arsiv_buda` kesit çapası.
  AUDIT_CHAIN_START: "AUDIT_CHAIN_START",
  AUDIT_CHAIN_CUT: "AUDIT_CHAIN_CUT",
  SUPERADMIN_ACCOUNT_CREATED: "SUPERADMIN_ACCOUNT_CREATED",
  SYSTEM_ACCOUNT_ACCESS_BLOCKED: "SYSTEM_ACCOUNT_ACCESS_BLOCKED",
} as const;

/** Yazılabilir olay adları (arşiv HARİÇ — arşive yeni satır yazılamaz). */
export const SYSTEM_EVENT = {
  ...AUTH_EVENTS,
  ...RUNTIME_EVENTS,
  ...BACKUP_EVENTS,
  ...DB_COPY_EVENTS,
  ...IMPORT_EVENTS,
  ...ADMIN_EVENTS,
  ...SHORT_CREDENTIAL_EVENTS,
  ...DISCOVERY_EVENTS,
  ...LICENSE_EVENTS,
  ...PATRON_CLOUD_EVENTS,
  ...SETTINGS_PASSWORD_EVENT_NAMES,
  ...REPAIR_EVENTS,
} as const;

/** `logEvent({ action })` imzasının tipi — yalnız yazılabilir adlar. */
export type SystemEventName = (typeof SYSTEM_EVENT)[keyof typeof SYSTEM_EVENT];

/** Arşiv adları; okunur, yazılmaz. */
export type ArchivedSystemEventName = (typeof ARCHIVED_EVENTS)[keyof typeof ARCHIVED_EVENTS];

/** Etiket aynasının kapsaması gereken küme: yazılabilir + arşiv. */
export const ALL_EVENT_NAMES: readonly string[] = [
  ...Object.values(SYSTEM_EVENT),
  ...Object.values(ARCHIVED_EVENTS),
];
