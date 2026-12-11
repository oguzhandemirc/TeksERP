// =============================================================================
// TeksERP - Feature Flag Routes
// =============================================================================
// Frontend app açılışında 1 kez okur, context'e koyar. Tüm kullanıcılara
// açık (auth gerekli, özel permission yok). Toggle eden admin (admin:settings).
//
// Backend bu flag'leri ENFORCE ETMEZ — sadece UI'ya rehber. Pricing kapalıyken
// API yine currency/unitPrice kabul eder (admin/test araçları için).
// =============================================================================

import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { systemSettingService, SHIPPING_RETURN_FOOTNOTE_MAX, NOTIFICATION_DAILY_SUMMARY_TIMES, SHIPPING_SACK_SEQ_PREFIX_WRITE_RE } from "../services/system-setting.service";
import { verifyToken } from "../middlewares/auth.middleware";
import {
  requirePermission,
  requireAnyPermission,
  requirePermissionForEachKey,
} from "../middlewares/rbac.middleware";
import { flagKeyWriters } from "../constants/settings-scopes";
import {
  DOCUMENT_DESIGN_FLAG_KEYS,
  DOCUMENT_DESIGN_WRITE,
} from "../constants/document-design";
import { MODULE_FLAG_KEYS, SUPERADMIN_ONLY_FLAG_KEYS } from "../constants/module-flags";
import { requireSettingsPassword } from "../middlewares/settings-password.middleware";
import { isSettingsPasswordConfigured } from "../services/settings-password.service";
import {
  systemAccountLockActive,
  refreshSystemAccountRegistry,
} from "../services/helpers/system-account.registry";
import { AuditService } from "../services/audit.service";
import {
  cancelFactoryTimezoneChange,
  listFactoryTimezonePeriods,
  setFactoryTimezone,
} from "../services/factory-timezone.service";
import { previewFactoryTimezone } from "../services/factory-timezone-preview.service";
import { publicFactoryTimezone } from "../services/helpers/factory-timezone-state.helper";
import { AppError } from "../utils/app-error";
import "../types/express-augment";
import { manualNumberModes } from "../services/helpers/manual-number.helper";
import { requireTezgahEnabled } from "../middlewares/module.middleware";
import { getAlarmShiftStatus } from "../services/loom-floor.service";
import { EIRSALIYE_ADAPTERS } from "../constants/e-irsaliye";
import { isCalendarDate, LEGAL_IDENTITY_LIMITS } from "../services/e-irsaliye/e-irsaliye-settings";
import { TERIM } from "../constants/terim";
import { setWorkOrderDefaultItem } from "../services/workorder-default-item.service";
import { getEmanetDefaultWarehouse, setEmanetDefaultWarehouse } from "../services/emanet-default-warehouse.service";

/** Künyenin metin alanları — eksik alan boş metin; tavan tek tablodan (+8: "123 456 78 90"
 *  gibi boşluklu yazım kabul edilir, rakam süzme servisin temizleyicisinde). */
function legalIdentityTextShape(): Record<keyof typeof LEGAL_IDENTITY_LIMITS, z.ZodDefault<z.ZodString>> {
  const entries = Object.entries(LEGAL_IDENTITY_LIMITS).map(([k, max]) => [
    k,
    z.string().max(max + 8, `Resmi künye alanı çok uzun (${k})`).default(""),
  ]);
  return Object.fromEntries(entries) as Record<keyof typeof LEGAL_IDENTITY_LIMITS, z.ZodDefault<z.ZodString>>;
}

const router = Router();

/**
 * PATCH gövdesine göre DEĞİŞEN yetki kapısı (2026-08-05).
 *
 * Bu uç sistemin TÜM ayarlarını taşır ama Belge Şablonları / Refakat Kartı
 * ekranları da buraya yazar. Ucu tümüyle `document-template:write`e açmak,
 * şablon tasarımcısına oturum ömrünü, yedek saatini ve kk1 tuzağını da
 * vermek olurdu; kapalı bırakmak ise dar iznin hiçbir işe yaramaması demekti.
 *
 * ÜÇ DAL (2026-09-03'te modül dalı eklendi — ayrıntı gövdedeki yorumlarda):
 *   ① gövde EN AZ BİR süperadmin anahtarı taşıyorsa → sistem hesabı (süperadmin) şartı
 *      (küme = bütün modül anahtarları + `reportsClosedKeys`; Raporlar K3 — rapor görünürlüğü
 *      de kurulumun satın aldığı ürünün sınırıdır, fabrika yöneticisinin ayarı değil)
 *      (sistem hesabı HİÇ YOKSA supap: defter TAZELENİR, hâlâ yoksa ② + ③'e düşer)
 *   ② gövde YALNIZ belge tasarım anahtarları taşıyorsa → dar izin
 *   ③ gerisi → `admin:settings`
 *
 * Kural: gövde YALNIZ belge tasarım anahtarlarını taşıyorsa dar izin yeter.
 * Tek bir yabancı anahtar (ya da BOŞ gövde) → `admin:settings`. FAIL-CLOSED:
 * tanınmayan/beklenmeyen her şey geniş izne düşer, Zod `strictObject`
 * doğrulaması ise bu kapıdan SONRA koşar (kapı yalnız anahtar ADLARINA bakar,
 * değerlere değil — bu yüzden `__proto__` gibi tuhaf anahtarlar da yabancı
 * sayılır ve dar yolu açmaz).
 */
const factoryTimezonePreviewQuery = z.object({ timeZone: z.string().trim().min(1).max(64) });
export const factoryTimezoneUpdateSchema = z.strictObject({
  timeZone: z.string().trim().min(1).max(64),
  expectedCurrent: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(200).optional(),
});
export const factoryTimezoneCancelSchema = z.strictObject({
  periodId: z.string().uuid(),
  reason: z.string().trim().min(1).max(200).optional(),
});

const flagWriteGuard = (req: Request, res: Response, next: NextFunction): void => {
  const keys = Object.keys((req.body ?? {}) as Record<string, unknown>);

  // ── ① SÜPERADMİN DALI — EN ÖNDE ve `.some` ile ───────────────────────────
  // Modül anahtarları (`ticaretEnabled`, `productionEnabled`, …) kurulumun
  // HANGİ ÜRÜNÜ satın aldığını söyler; fabrika yöneticisinin ayarı değildir.
  // `reportsClosedKeys` de aynı dalda (Raporlar K3): rapor kapatmak bir kurulum
  // kararıdır. ⚠️ Küme `MODULE_FLAG_KEYS` DEĞİL `SUPERADMIN_ONLY_FLAG_KEYS` —
  // ikisini tek küme yapmak `MODULE_DEPENDENCIES`/profil makinesini rapor
  // listesiyle karıştırırdı (bkz. `constants/module-flags.ts` başlığı).
  //
  // ⚠️ `.some` — belge dalının `.every`'sinin TERSİ ve bu bilinçlidir. Belge dalı
  //   "yalnız bu anahtarlar varsa DAR izin yeter" der (izin GENİŞLETİR);
  //   modül dalı "içinde bir tane bile varsa süperadmin şartı" der (izin
  //   DARALTIR). `.every` yazılsaydı `{ ticaretEnabled, backupHour }` karma
  //   gövdesi bu dala hiç girmez ve `admin:settings` taşıyan yönetici modülü
  //   sessizce açardı. FAIL-CLOSED.
  // ⚠️ SIRA: dal en önde. Bugün belge dalı `.every` olduğu için karışım zaten
  //   ona düşmez; ama ileride eklenecek dördüncü bir `.some` dalı sessizce öne
  //   geçebilirdi.
  // ⚠️ SENKRON: `req.isSystemAccount` `verifyToken`in doldurduğu istek-taze bir
  //   alandır (JWT claim'i DEĞİL) — bu yüzden burada DB'ye gidilmez ve guard
  //   `next`i aynı tick'te çağırır.
  if (keys.some((k) => SUPERADMIN_ONLY_FLAG_KEYS.has(k))) {
    // EMNİYET SUPABI: sistem hesabı YOKSA (kurulum script'i hiç koşulmamış) kural
    // devre dışıdır — aksi halde modül anahtarını HİÇ KİMSE değiştiremezdi
    // (`constants/document-design.ts`teki "admin:settings dört ekranı da açmaya
    // devam eder" dersi). Hesap doğduğu AN kilit mutlaktır.
    if (systemAccountLockActive()) {
      moduleLockedBranch(req, res, next);
      return;
    }
    // ── SUPAP DALI — TEK ASENKRON YOL (2026-09-03, D1 bulgusu) ─────────────
    // Defter yalnız boot'ta yazılıyordu: süreç hesapsız açılıp DB'ye SONRADAN
    // hesap gelirse (elle SQL, içe aktarım, yedekten geri yükleme) supap bir
    // sonraki restart'a kadar açık kalıyordu — FAIL-OPEN yönde bir pencere.
    // Burada tek indeksli bir sorguyla defter TAZELENİR ve karar ondan sonra
    // verilir.
    //
    // ⚠️ YALNIZ BU DAL ASENKRON. Kilitli dal (yukarıda) SENKRON kalır: fabrikada
    // hesap VARDIR, yani sıcak yol hiç DB'ye gitmez ve bekçi harness'ının
    // "aynı tick" sözleşmesi orada aynen ölçülebilir.
    // ⚠️ Sorgu düşerse `next(err)` → 500, yani YAZMA OLMAZ (fail-closed).
    void refreshSystemAccountRegistry()
      .then((varMi) => {
        if (varMi) {
          // Hesap boot'tan SONRA doğmuş — kilit derhal yürürlüktedir.
          moduleLockedBranch(req, res, next);
          return;
        }
        // Supap gerçekten açık — görünürlük için iz bırak (best-effort).
        void AuditService.logEvent({
          category: "SYSTEM",
          action: "SUPERADMIN_ABSENT_MODULE_WRITE",
          userId: req.user?.userId ?? null,
          tableName: "system_settings",
          payload: { keys: keys.filter((k) => SUPERADMIN_ONLY_FLAG_KEYS.has(k)) },
        });
        belgeVeAdminDallari(keys, req, res, next);
      })
      .catch(next);
    return;
  }

  belgeVeAdminDallari(keys, req, res, next);
};

/** ① modül dalının KİLİTLİ hâli — senkron, `next`i aynı tick'te çağırır. */
function moduleLockedBranch(req: Request, res: Response, next: NextFunction): void {
  if (req.isSystemAccount !== true) {
    next(
      AppError.forbidden("Modül anahtarları yalnız sistem hesabı tarafından değiştirilir.", {
        code: "MODULE_FLAG_SUPERADMIN_ONLY",
      }),
    );
    return;
  }
  // Kimlik VE izin: `["*"]` `admin:settings`i zaten geçer, ama kapı
  // kimliğin izin denetiminin YERİNE geçmediğini yazılı tutar.
  requirePermission("admin:settings")(req, res, next);
}

/** ② + ③ mevcut belge / admin dalları (mantık DEĞİŞMEDİ, yalnız çıkarıldı). */
function belgeVeAdminDallari(
  keys: string[],
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const onlyDocumentKeys =
    keys.length > 0 && keys.every((k) => DOCUMENT_DESIGN_FLAG_KEYS.has(k));
  if (onlyDocumentKeys) {
    requireAnyPermission(...DOCUMENT_DESIGN_WRITE)(req, res, next);
    return;
  }
  // Boş gövde hiçbir ekrana ait değil → şemsiye izin (fail-closed).
  if (keys.length === 0) {
    requirePermission("admin:settings")(req, res, next);
    return;
  }
  // ③ EKRAN KAPSAMLI: her anahtar kendi ekran iznini ister; `admin:settings`
  // her anahtarı açar. Tabloda olmayan anahtar yalnız `admin:settings`.
  requirePermissionForEachKey(keys, flagWriteScope)(req, res, next);
}

/** Bir feature-flag anahtarını yazabilen izinler — belge anahtarı kendi dar kümesini taşır. */
function flagWriteScope(key: string): readonly string[] {
  return DOCUMENT_DESIGN_FLAG_KEYS.has(key) ? DOCUMENT_DESIGN_WRITE : flagKeyWriters(key);
}

// Tek tablo hücresi — göster + boyut + kalınlık (default'larla tam nesne üretir).
// `px` 2026-08-05'te eklendi (panel tek birime geçti); `size` kademesi eski
// kayıtlar + donmuş snapshot'lar için OKUNMAYA DEVAM EDER, silinemez.
const DEF_SPEC_FIELD = { show: true, size: "md" as const, weight: "normal" as const };
const specFieldObj = z.object({
  show: z.boolean().default(true),
  size: z.enum(["sm", "md", "lg"]).default("md"),
  weight: z.enum(["light", "normal", "medium", "bold", "black"]).default("normal"),
  // Sınır (5–48) BİLEREK burada değil `coerceSpecField`te: aşım 400 değil KIRPMA
  // olmalı — tek bir punto yüzünden ayar kaydının tamamı reddedilmemeli.
  px: z.number().optional(),
});
const specFieldSchema = specFieldObj.default(DEF_SPEC_FIELD);

// Alan bazlı görünürlük + yazı ayarı (`travelerCardConfig.fields`) —
// `traveler-card.fields.TravelerFieldStyle` ile AYNI şekil. Kırpma/atma
// `sanitizeTravelerFields`te; burası yalnız tipi tutar.
const travelerFieldStyleSchema = z.record(
  z.string(),
  z.object({
    size: z.number().optional(),
    weight: z.enum(["light", "normal", "medium", "bold", "black"]).optional(),
    hidden: z.boolean().optional(),
  }),
);

// NEDEN `strictObject` (2026-07-31 denetimi): düz `z.object` şemada OLMAYAN bir
// anahtarı SESSİZCE atar. Sonuç: panel yeni bir bayrağı PATCH eder, uç 200 +
// "kaydedildi" der, DB'ye hiçbir şey yazılmaz ve hata/log hiçbir yerde görünmez.
// Bu gece fiilen ısırdı — yeni bayrak eklenip bu şemaya yazılmayınca ayar kayboldu.
// `strictObject` ile bilinmeyen anahtar artık 400 + anahtarın ADI ile patlar.
//
// SÖZLEŞME: buradaki alan kümesi Electron `src/services/featureFlagService.ts`
// `FeatureFlags` arayüzü ile BİREBİR aynı olmalı. Yeni bayrak eklerken üç yer
// birlikte güncellenir: (1) bu şema, (2) `system-setting.service.setFeatureFlags`
// yazma dalı + `getFeatureFlags` okuma dalı, (3) Electron `FeatureFlags` arayüzü.
// Biri eksik kalırsa artık sessiz kalmaz: eksik (1) → 400, eksik (2) → yazılmaz.
//
// İç içe nesneler (travelerCardConfig / defaultLabelMedia / loginMethods) BİLEREK
// gevşek: onların tek kaynağı servisteki normalize/sanitize fonksiyonlarıdır ve
// eski kayıtlardan gelen geriye-uyum alanlarını (örn. `showOrderTotal`) okurlar —
// strict yapılırsa eski istemci/round-trip yükleri 400 alır.
// `export` — mekanik bekçi (`scripts/test_feature_flag_contract.ts`) `.shape`'i
// ÇALIŞMA ZAMANINDA okur. Yorumdaki üç-yer sözleşmesi 2026-08-04'e kadar yalnız
// yazıydı ve fiilen tutulmadı: `kk1DuplicateGuardEnabled` servis + Electron
// ayaklarını aldı, bu şemaya yazılmadı → bayrak panelden hiç açılamadı/KAPATILAMADI.
export const updateSchema = z.strictObject({
  // ERP'nin kurulduğu firmanın adı (panel başlığı + uygulama geneli).
  companyName: z.string().trim().max(120).optional(),
  pricingEnabled: z.boolean().optional(),
  // ⚠️ strictObject — burada olmayan anahtar PATCH'i 400 yapar; bayrak eklerken
  // asıl tehlike açamamak değil KAPATAMAMAKtır (2026-08-05 kk1 dersi).
  financeEnabled: z.boolean().optional(),
  // finance.blockNegativeCashEnabled — KASA eksi bakiyeye düşemesin (default KAPALI).
  // Backend ENFORCE: 4 ileri yol 409 (ödeme OUT · masraf fişi · virmanın çıkan kasa
  // bacağı · çek ödeme); BANKA MUAF (kredili mevduat meşru), iptal/storno yolları
  // MUAF. ⚠️ ACİL KAPATMA anahtarı — açılış bakiyeleri girilmemiş bir kurulumda
  // guard her çıkışı keserse tek geri dönüş yolu budur.
  financeBlockNegativeCashEnabled: z.boolean().optional(),
  // finance.defaultVatRate — fatura satırının varsayılan KDV oranı, % (0–100,
  // default 20). Yalnız ÖN-DOLUM: fatura formunun yeni satırı + mal kabulden
  // üretilen alış taslağı bu değerle açılır, satırda değiştirilebilir.
  financeDefaultVatRate: z.number().min(0).max(100).optional(),
  // D4-V1k (B-1): satış taslağının genel tevkifatı (varsayılan kapalı); açıkken pay ≥ 1 servis kapısında (400).
  financeWithholdingEnabled: z.boolean().optional(),
  financeWithholdingNumerator: z.number().int({ message: "Tevkifat payı tam sayı olmalı" }).min(0).max(99).optional(),
  financeWithholdingDenominator: z.number().int({ message: "Tevkifat paydası tam sayı olmalı" }).min(1).max(99).optional(),
  // F7: fason alış tevkifatı üçlüsü — satışınkiyle aynı aralık; üçlü tutarlılığı serviste (WITHHOLDING_SETTING_INVALID).
  financePurchaseWithholdingEnabled: z.boolean().optional(),
  financePurchaseWithholdingNumerator: z.number().int({ message: "Tevkifat payı tam sayı olmalı" }).min(0).max(99).optional(),
  financePurchaseWithholdingDenominator: z.number().int({ message: "Tevkifat paydası tam sayı olmalı" }).min(1).max(99).optional(),
  // n irsaliye → 1 fatura (2026-09-18): onayda fiş toleransı (default false = kontrol yok) + iki eşik (null = varsayılan 0).
  financeInvoiceMatchTolerance: z.boolean().optional(),
  financeInvoiceQtyTolerancePct: z.number().min(0).max(100).nullable().optional(),
  financeInvoicePriceTolerancePct: z.number().min(0).max(100).nullable().optional(),
  // finance.chequeNoteMovementEnabled — çek teslim bordrosu hareket fişi (default KAPALI = belge-only).
  financeChequeNoteMovementEnabled: z.boolean().optional(),
  // ---------------------------------------------------------------------------
  // TİCARET/MUHASEBE REJİM ANAHTARLARI (2026-08-14, dalga 1 — yalnız KAYIT)
  // ---------------------------------------------------------------------------
  // ⚠️ Dokuzu da default FALSE ve bugün hiçbir servis okumuyor. Yine de bu şema
  // satırları İLK dalgada yazılır: `z.strictObject` yüzünden burada olmayan
  // anahtar PATCH'i 400 yapar ve asıl tehlike açamamak değil KAPATAMAMAKtır
  // (2026-08-04 `kk1DuplicateGuardEnabled` vakası — bayrak sahada kapatılamadı).
  // Guard'lar sonraki dalgada bağlanınca acil kapatma yolu hazır olacak.
  // finance.riskLimitBlockEnabled — risk limiti aşımında SATIŞ faturası onayı 409.
  // Bugün limit yalnız uyarıdır. MUAF: alış faturası, taslak yolları, iptal/storno.
  financeRiskLimitBlockEnabled: z.boolean().optional(),
  // D4-I2: risk limiti iş kabulü (gelen belge onayı + sipariş) / sevk kapıları — 409 RISK_LIMIT_EXCEEDED; varsayılan kapalı.
  financeRiskLimitBlockIntake: z.boolean().optional(),
  financeRiskLimitBlockShipment: z.boolean().optional(),
  // finance.autoDraftFromShipmentEnabled — sevk onayında otomatik fatura TASLAĞI.
  // Onay her zaman elle; `financeEnabled` kapalıyken kanca no-op.
  financeAutoDraftFromShipmentEnabled: z.boolean().optional(),
  /** H7: hizmet faturası — ana anahtar + enum alt ayarlar (servis kümeleriyle birebir; PERIOD_END → dönem sonu taslağı, H8). */
  financeServiceBillingEnabled: z.boolean().optional(),
  financeServiceBillingMeterBasis: z.enum(["OUT", "IN", "DECLARED", "MAX_DECLARED"]).optional(),
  financeServiceBillingMissingMeter: z.enum(["DECLARED_WITH_WARNING", "BLOCK_LINE"]).optional(),
  financeServiceBillingBrodeUnit: z.enum(["METER", "PIECE", "STITCH"]).optional(),
  financeServiceBillingStepWorks: z.boolean().optional(),
  financeServiceBillingWeavingWorks: z.boolean().optional(),
  financeServiceBillingTrigger: z.enum(["PER_SHIPMENT", "PERIOD_END"]).optional(),
  // D4-I1a: cari kilidi — kapsam ön seçimi (boş olmayan alt küme, sabit sıra) + koyanın kendi kilidini açması.
  financeCariHoldDefaultScope: z
    .enum(["INTAKE,SHIPMENT", "INTAKE", "SHIPMENT", "INVOICE", "INTAKE,INVOICE", "SHIPMENT,INVOICE", "INTAKE,SHIPMENT,INVOICE"], {
      message: "Cari kilidi kapsam ön seçimi tanınmadı",
    })
    .optional(),
  financeCariHoldReleaseBySamePerson: z.enum(["ALLOW", "DENY"], { message: "Cari kilidi açma kuralı ALLOW ya da DENY olmalı" }).optional(),
  financeCariHoldEmanetShipment: z.enum(["EXEMPT", "PROCESSED_HELD", "ALL_HELD"], { message: "Kilitli caride emanet sevki EXEMPT, PROCESSED_HELD ya da ALL_HELD olmalı" }).optional(),
  costPresentationCurrency: z.enum(["TRY", "USD", "EUR"], { message: "Maliyet sunum dövizi TRY, USD ya da EUR olmalı" }).optional(),
  costFinishingKgBasis: z.enum(["NET_HAM", "IPLIK_TUKETIMI"], { message: "Terbiye kg tabanı NET_HAM ya da IPLIK_TUKETIMI olmalı" }).optional(),
  // D4-I2b (S12): risk limiti para birimi kipi — her para birimi ayrı (varsayılan) · TL'ye çevrilmiş toplam.
  financeRiskLimitCurrencyMode: z.enum(["PER_CURRENCY", "TRY_CONVERTED"], { message: "Risk limiti para birimi kipi PER_CURRENCY ya da TRY_CONVERTED olmalı" }).optional(),
  // D4-G2a: kârlılık kaynakları (`PROFIT_SUBCONTRACT_SOURCES` / `PROFIT_CONSUMABLE_PRICE_SOURCES` ile birebir).
  costProfitSubcontractSource: z.enum(["FATURA_ONCE", "YALNIZ_FATURA"], { message: "Dış fason kaynağı FATURA_ONCE ya da YALNIZ_FATURA olmalı" }).optional(),
  costProfitConsumablePriceSource: z.enum(["ALIS_FIYATI", "SON_ALIS_FATURASI"], { message: "Sarf fiyatı kaynağı ALIS_FIYATI ya da SON_ALIS_FATURASI olmalı" }).optional(),
  // SY-D2: dokuma standart maliyet yöntemi (`WEAVING_STANDARD_METHODS` ile birebir).
  costWeavingStandardMethod: z.enum(["TEZGAH_SAATI", "ATKI_UCRETI"], { message: "Dokuma standart yöntemi TEZGAH_SAATI ya da ATKI_UCRETI olmalı" }).optional(),
  // SY-C2: fire yöntemi (`COST_WASTE_METHODS` ile birebir).
  costWasteMethod: z.enum(["BOLME", "CARPMA"], { message: "Fire yöntemi BOLME ya da CARPMA olmalı" }).optional(),
  // SY-M1: siparişten üretim önerisi (`ORDER_PRODUCTION_PROPOSAL_MODES` ile birebir).
  orderProductionProposal: z.enum(["KAPALI", "ONIZLEME", "ONAYDA_TASLAK"], { message: "Üretim önerisi KAPALI, ONIZLEME ya da ONAYDA_TASLAK olmalı" }).optional(),
  // D4-G2b: makine süresi, genel gider anahtarı, kategori sınıfları (`PROFIT_*` sabitleri ile birebir; harita süzgeci serviste).
  costProfitMachineTime: z.enum(["OTURUM", "VARDIYA", "NORM"], { message: "Makine süresi OTURUM, VARDIYA ya da NORM olmalı" }).optional(),
  costProfitOverheadKey: z.enum(["YOK", "METRE", "GELIR", "MAKINE_SAATI"], { message: "Genel gider anahtarı YOK, METRE, GELIR ya da MAKINE_SAATI olmalı" }).optional(),
  costProfitDefaultScope: z.enum(["HIZMET", "KUMAS"], { message: "Kârlılık varsayılan kapsamı HIZMET ya da KUMAS olmalı" }).optional(),
  costProfitCategoryClasses: z
    .record(z.string().trim().min(1, "Kategori adı boş olamaz").max(100, "Kategori adı en çok 100 karakter"), z.enum(["ISCILIK", "GENEL_GIDER", "HARIC"], { message: "Kategori sınıfı ISCILIK, GENEL_GIDER ya da HARIC olmalı" }))
    .refine((m) => Object.keys(m).length <= 200, { message: "En çok 200 kategori sınıflanabilir" })
    .optional(),
  financeServiceBillingPriceDate: z.enum(["SERVICE_DAY", "DISPATCH_DAY"]).optional(),
  financeKursunGramPriceBasis: z.enum(["SERVICE_DATE", "INVOICE_DATE"]).optional(),
  /** D4-H1: masraf kategorisi önerisi (`EXPENSE_CATEGORY_SUGGESTION_MODES` ile birebir). */
  financeExpenseCategorySuggestions: z.enum(["ON", "OFF"]).optional(),
  /** D4-H3: masraf bağı alanı (`EXPENSE_ALLOCATION_FIELD_MODES` ile birebir; REQUIRED serviste 400 — bağ adımı her yüzeyde yok). */
  financeExpenseAllocationField: z.enum(["OFF", "OPTIONAL", "REQUIRED"], { message: "Masraf bağı alanı OFF, OPTIONAL ya da REQUIRED olmalı" }).optional(),
  financeExpenseAllocationClosedWorkOrder: z.enum(["ALLOW", "DENY"], { get message() { return `Kapanmış ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme} bağ ALLOW ya da DENY olmalı`; } }).optional(),
  // finance.autoAllocateOnPaymentEnabled — tahsilat/ödemede FIFO otomatik kapama.
  // Artan tutar avansta kalır; otomatik tahsis elle silinebilir.
  financeAutoAllocateOnPaymentEnabled: z.boolean().optional(),
  // yarn.blockNegativeBalanceEnabled — iplik çıkışında eksi bakiye engeli (kasa
  // emsali). MUAF: ters/düzeltme (ADJUST_OUT) ve belge iptali. ⚠️ ACİL KAPATMA
  // anahtarı — açılış bakiyeleri girilmemiş kurulumda her çıkış kesilirse tek
  // geri dönüş yolu budur.
  yarnBlockNegativeBalanceEnabled: z.boolean().optional(),
  // purchase.blockOverReceiptEnabled — siparişe bağlı kabulde fazla miktar engeli.
  // MUAF: siparişsiz kabul, kabul iptali/düzeltmesi. ⚠️ ACİL KAPATMA anahtarı —
  // fiziksel olarak fazla mal gelirse kabul tıkanır, kapatma yolu açık kalmalı.
  purchaseBlockOverReceiptEnabled: z.boolean().optional(),
  // goodsReceipt.requirePriceEnabled — mal kabul satırında birim fiyat zorunlu.
  // ⚠️ ACİL KAPATMA anahtarı — fiyatı henüz belli olmayan mal depoda beklerse
  // kabul hiç yapılamaz.
  goodsReceiptRequirePriceEnabled: z.boolean().optional(),
  consumableStockEnabled: z.boolean().optional(),
  // goodsReceipt.yarnQualityHoldEnabled — iplik lotu kalite bekletme (default false). Backend ENFORCE.
  goodsReceiptYarnQualityHoldEnabled: z.boolean().optional(),
  productionCancelReasonRequired: z.boolean().optional(),
  // finance.allowZeroPriceLineEnabled — sıfır fiyatlı fatura satırıyla onaya izin
  // (promosyon/numune). İzin verilen SIFIRDIR, boş fiyat değil; negatif yine red.
  financeAllowZeroPriceLineEnabled: z.boolean().optional(),
  // finance.futureDatedDocumentBlockEnabled — ileri tarihli mali belge engeli.
  // Sınır FABRİKA günüdür. MUAF (Sınıf 1): çek keşide/vade tarihi.
  financeFutureDatedDocumentBlockEnabled: z.boolean().optional(),
  // finance.yarnOutOnInvoiceEnabled — satış faturası onayında iplik stoktan düşer
  // (varsayılan depodan). ⚠️ Sevkten de düşen kurulumda ÇİFTE DÜŞÜM olur; rejim
  // sorusudur, ek güvence değil.
  financeYarnOutOnInvoiceEnabled: z.boolean().optional(),
  productionEnabled: z.boolean().optional(),
  // ---------------------------------------------------------------------------
  // MODÜL ANAHTARLARI (2026-09-02) — hepsi REJİM anahtarı, hepsi default KAPALI
  // ---------------------------------------------------------------------------
  // ⚠️ `strictObject` — burada olmayan anahtar PATCH'i 400 yapar; bayrak
  // eklerken asıl tehlike açamamak değil KAPATAMAMAKtır (2026-08-05 kk1 dersi).
  // Bu beşi acil kapatma anahtarıdır: modül sahada yanlış davranırsa tek geri
  // dönüş yolu budur.
  // ⚠️ BAĞIMLILIK burada DEĞİL serviste ölçülür (`assertModuleDependencies`):
  // Zod tek tek alanları görür, "iplik açık + ticaret DB'de kapalı" ise gövde
  // ile DB'nin BİRLEŞİMİNDEN doğar.
  ticaretEnabled: z.boolean().optional(),
  iplikEnabled: z.boolean().optional(),
  depoMultiEnabled: z.boolean().optional(),
  kumasTeknikEnabled: z.boolean().optional(),
  tezgahEnabled: z.boolean().optional(),
  devereEnabled: z.boolean().optional(),
  emanetEnabled: z.boolean().optional(),
  kaliteGuvenceEnabled: z.boolean().optional(),
  devereLotRequired: z.boolean().optional(),
  devereMountTracking: z.boolean().optional(),
  devereMountTrackingRequired: z.boolean().optional(),
  // devere.autoConsume — tezgahtan doğan top leventten otomatik tüketim (default false = elle). Backend ENFORCE.
  devereAutoConsume: z.boolean().optional(),
  /** Fason devere D1: sabit çözgü firesi (m; `DEVERE_WARP_FIXED_WASTE_M_MAX` ile birebir); null = varsayılana (0) dön. */
  devereWarpFixedWasteM: z.number({ message: "Sabit çözgü firesi sayı olmalı" }).min(0, "Sabit çözgü firesi negatif olamaz").max(1000, "Sabit çözgü firesi en çok 1000 m olabilir").nullable().optional(),
  /** Devere-levent S1: yedek devere teslim süresi (gün; `DEVERE_DEFAULT_LEAD_DAYS_MAX` ile birebir); 0 = yok; null = varsayılana dön. */
  devereDefaultLeadDays: z.number({ message: "Varsayılan teslim süresi sayı olmalı" }).min(0, "Varsayılan teslim süresi negatif olamaz").max(120, "Varsayılan teslim süresi en çok 120 gün olabilir").nullable().optional(),
  /** Devere-levent S4: bekleme yaşı eşikleri (gün; `DEVERE_STALE_DAYS_MIN/MAX` ile birebir); null = varsayılana dön (14 / 30). */
  devereStaleFullBeamDays: z.number({ message: "Dolu levent bekleme eşiği sayı olmalı" }).int("Dolu levent bekleme eşiği tam gün olmalı").min(1, "Dolu levent bekleme eşiği en az 1 gün olmalı").max(365, "Dolu levent bekleme eşiği en çok 365 gün olabilir").nullable().optional(),
  devereStaleOutBodyDays: z.number({ message: "Dışarıdaki gövde bekleme eşiği sayı olmalı" }).int("Dışarıdaki gövde bekleme eşiği tam gün olmalı").min(1, "Dışarıdaki gövde bekleme eşiği en az 1 gün olmalı").max(365, "Dışarıdaki gövde bekleme eşiği en çok 365 gün olabilir").nullable().optional(),
  /** Fason devere D4: kapama fire toleransı (%; `DEVERE_FASON_WASTE_TOLERANCE_PCT_MAX` ile birebir); 0 = denetim yok; null = varsayılana dön. */
  /** Fason devere D4b (K4): lot karışımı kuralı (enum; `DEVERE_FASON_LOT_POLICIES` ile birebir). */
  devereFasonLotPolicy: z.enum(["FREE", "WARN", "SINGLE_LOT"]).optional(),
  /** Devere ek B1: levent gövdesi kipi + gövde–tezgâh uyumu (enum; `DEVERE_BEAM_BODY_MODES` / `DEVERE_BEAM_BODY_MACHINE_FITS` ile birebir). */
  devereBeamBodyMode: z.enum(["OFF", "OPTIONAL", "REQUIRED"]).optional(),
  devereBeamBodyMachineFit: z.enum(["WARN", "BLOCK"]).optional(),
  devereSettleDefault: z.enum(["WASTE_UP_TO_PLAN", "KEEP", "RETURN", "WASTE_ALL"]).optional(),
  /** Devere-levent S5: kabul sonrası levent kartı basımı (enum; `DEVERE_BEAM_CARD_AUTO_PRINTS` ile birebir). */
  devereBeamCardAutoPrint: z.enum(["OFF", "ASK", "ALWAYS"]).optional(),
  /** Devere A1: yeniden sarım beklenen devere ücretine girer mi (varsayılan true). */
  devereReworkBillable: z.boolean().optional(),
  /** Devere ek C1: kusurlu levent reddinde fotoğraf zorunlu (varsayılan false). */
  devereRejectPhotoRequired: z.boolean().optional(),
  /** Devere S3: gövde no esnek eşleşme · tartılı bitişte dara gövdeden (ikisi de varsayılan false). */
  devereBodyNoLooseMatch: z.boolean().optional(),
  devereResidualTareFromBody: z.boolean().optional(),
  /** Devere ek E1: irsaliye no tekrarı + dönüş tartısı (enum; `devere-receive.ts` kalıplarıyla birebir). */
  devereDuplicateDeliveryNote: z.enum(["ALLOW", "WARN", "BLOCK"]).optional(),
  devereReceiveWeighing: z.enum(["OFF", "OPTIONAL", "REQUIRED"]).optional(),
  /** Devere F1: denye önerisi en az levent (tam sayı; `DEVERE_DENIER_SUGGEST_MIN_BEAMS_MAX` ile birebir); null = varsayılana (3) dön. */
  devereDenierSuggestMinBeams: z.number({ message: "En az levent sayısı sayı olmalı" }).int("En az levent sayısı tam sayı olmalı").min(1, "En az levent sayısı 1'den küçük olamaz").max(1000, "En az levent sayısı en çok 1000 olabilir").nullable().optional(),
  /** Devere F1: denye önerisi sapma eşiği (%; `DEVERE_DENIER_SUGGEST_THRESHOLD_PCT_MAX` ile birebir); null = varsayılana (2) dön. */
  devereDenierSuggestThresholdPct: z.number({ message: "Sapma eşiği sayı olmalı" }).gt(0, "Sapma eşiği 0'dan büyük olmalı").max(50, "Sapma eşiği en çok %50 olabilir").nullable().optional(),
  devereFasonWasteTolerancePct: z.number({ message: "Fire toleransı sayı olmalı" }).min(0, "Fire toleransı negatif olamaz").max(99, "Fire toleransı en çok %99 olabilir").nullable().optional(),
  dokumaEnabled: z.boolean().optional(),
  // maliyet.enabled — Maliyet & Teklif modülü (MAL-0); üretime bağımlı, bağımlılık serviste.
  maliyetEnabled: z.boolean().optional(),
  // gelenBelge.enabled — Gelen belge taslağı (OCR) modülü (D1); emanete bağımlı, bağımlılık serviste.
  gelenBelgeEnabled: z.boolean().optional(),
  // Z1 üretim belge zinciri — üç davranış bayrağı (varsayılan false = bağ opsiyonel). Backend ENFORCE.
  devereBeamWeavingLinkRequired: z.boolean().optional(),
  dokumaRunWeavingOrderRequired: z.boolean().optional(),
  dokumaOrderLineLinkRequired: z.boolean().optional(),
  dokumaYarnReservationEnabled: z.boolean().optional(),
  /** K10: mekanizma şalterleri (en az biri açık — servis 400 `WEAVE_MECHANISM_NONE_ENABLED`). */
  dokumaMechanismCamEnabled: z.boolean().optional(),
  dokumaMechanismDobbyEnabled: z.boolean().optional(),
  dokumaMechanismJacquardEnabled: z.boolean().optional(),
  /** K9: tarak numarası birimi (`DEVERE_REED_NUMBER_UNITS` ile birebir). */
  devereReedNumberUnit: z.enum(["DENTS_PER_10CM", "DENTS_PER_CM"]).optional(),
  /** T1: tahar planında en çok çerçeve (DRAWING_IN_FRAMES_HARD_MAX ile birebir). */
  dokumaDrawingInMaxFrames: z.number({ message: "Tahar çerçeve üst sınırı sayı olmalı" }).int("Tahar çerçeve üst sınırı tam sayı olmalı").min(1, "Tahar çerçeve üst sınırı en az 1 olmalı").max(16, "Tahar çerçeve üst sınırı en çok 16 olabilir").optional(),
  /** S1: top doğuş yolu (enum; `DOKUMA_ROLL_BIRTH_MODES` ile birebir). */
  dokumaRollBirth: z.enum(["TABLET_DOFF", "KK1_LABEL_OR_ORDER", "KK1_LABEL_ONLY"]).optional(),
  /** Dokuma firesi % (`DOKUMA_WEAVING_WASTE_PCT_MAX` ile birebir); null = varsayılana (0) dön. */
  dokumaWeavingWastePct: z.number({ message: "Dokuma firesi sayı olmalı" }).min(0, "Dokuma firesi negatif olamaz").max(50, "Dokuma firesi en çok %50 olabilir").nullable().optional(),
  // reports.closedKeys — KAPALI raporların anahtar listesi (`REPORT_CATALOG` anahtarları).
  // ⚠️ Anahtar doğrulaması BURADA DEĞİL serviste: tanınmayan anahtar 400 `REPORT_KEY_UNKNOWN`
  // ile ADIYLA reddedilir; Zod'un `z.enum(29 anahtar)` hâli yalnız "geçersiz değer" derdi ve
  // panelde hangi anahtarın yanlış olduğu görünmezdi. Şemanın işi TİP, servisin işi KÜME.
  reportsClosedKeys: z.array(z.string()).optional(),
  targetQuantityEnabled: z.boolean().optional(),
  targetWidthEnabled: z.boolean().optional(),
  workOrderChainEnabled: z.boolean().optional(),
  workOrderChainAutoBatchEnabled: z.boolean().optional(),
  rawWidthEnabled: z.boolean().optional(),
  kk1WeightEntryEnabled: z.boolean().optional(),
  // kk1.duplicateGuardEnabled — ham girişte mükerrer top tuzağı (default FALSE).
  // Backend ENFORCE eder: 409 POSSIBLE_DUPLICATE + `confirmDuplicate` ile geçilir.
  // ⚠️ Bu satır aynı zamanda ACİL KAPATMA anahtarıdır — tuzak sahada yanlış pozitif
  // üretirse tek geri dönüş yolu budur (enforcement okuması kasten cache'siz).
  kk1DuplicateGuardEnabled: z.boolean().optional(),
  // workorder.quickOwnOnlyEnabled — yetki kapsamı
  // daraltma anahtarı (default FALSE = bugünkü geniş kapsam). Backend ENFORCE.
  workOrderQuickOwnOnlyEnabled: z.boolean().optional(),
  // kk1.onlineOnlyEnabled — KK1 ham giriş çevrimdışı kuyruksuz rejim (default FALSE).
  // Client (mobil) ENFORCE: açıkken KK1 çevrimdışı kayıt almaz, kayıt+etiket tek
  // nefeste. ⚠️ Bu satır aynı zamanda ACİL KAPATMA anahtarıdır — rejim sahada
  // sorun çıkarırsa (kesintiler girişleri fazla durduruyorsa) tek geri dönüş yolu.
  kk1OnlineOnlyEnabled: z.boolean().optional(),
  // kk1.historyAllEntriesEnabled — KK1 "Tüm Girişler" tüm operatörleri göstersin
  // (default FALSE: operatör yalnız kendi kayıtlarını görür; enforce istemcide).
  kk1HistoryAllEntriesEnabled: z.boolean().optional(),
  // kk1.labelScanVerifyEnabled — ham girişte etiket geri-okutma doğrulaması
  // (scan-back / print&verify, default FALSE). Client (mobil) ENFORCE: açıkken
  // basılan etiket okutulmadan yeni top girilemez. ⚠️ ACİL KAPATMA anahtarı —
  // doğrulama sahada akışı tıkarsa (kamera arızası vb.) tek geri dönüş yolu.
  kk1LabelScanVerifyEnabled: z.boolean().optional(),
  // Simüle kantardan gelen çuval tartısı kaydedilebilsin mi (false=default → backend
  // ENFORCE, 400). Yalnız demo/eğitim kurulumu açar; kg irsaliyeye/çekiye basılır.
  shippingSimulatedWeightEnabled: z.boolean().optional(),
  returnGradingEnabled: z.boolean().optional(),
  // Kartela kabulünde cm/kg ölçü alanları + listelerde ölçü gösterimi (false=default, yalnız adet).
  kartelaMeasurementEnabled: z.boolean().optional(),
  // İş emri parti kodu otomatik mi üretilsin (true) manuel mi girilsin (false=default).
  partyCodeAuto: z.boolean().optional(),
  // Fason Sevk'te fason talimatını sahadaki operatör telefondan girebilsin mi (false=default).
  fasonNoteMobileEntry: z.boolean().optional(),
  // Mobil cihaz eşleştirmesi zorunlu mu (true=aktif) yoksa pasif mi (false=default).
  devicePairingRequired: z.boolean().optional(),
  deviceProofRequired: z.boolean().optional(),
  // Onaysız tablet yalnız parolayla girebilsin (false=default; eşleştirme zorunluyken etkili).
  deviceUnpairedPasswordLogin: z.boolean().optional(),
  // Bilinen donanım yeni kurulumla gelince onaysız yeniden bağlansın (true=default, 2026-11-13).
  deviceAutoReattach: z.boolean().optional(),
  // Hızlı PIN / QR kart yalnız onaylı cihazdan (false=default; barındırılan kurulumda kapatılamaz).
  shortCredentialApprovedDeviceOnly: z.boolean().optional(),
  // 2FA'sı açık hesabın PIN/kart girişinde de kod sorulsun (false=default; süperadminde hep sorulur).
  shortCredentialTotpRequired: z.boolean().optional(),
  // Web paneli girişi TOTP politikası (REQUIRED=default; yalnız süperadmin yazar — SUPERADMIN_ONLY_FLAG_KEYS).
  webTotpPolicy: z.enum(["REQUIRED", "USER_CHOICE"]).optional(),
  // auth.trustedDeviceDays — web girişinde "bu cihazı hatırla" günü (0=kapalı, 1–90; yalnız süperadmin yazar).
  trustedDeviceDays: z.number().int().min(0).max(90).optional(),
  // shipping.confirmationEnabled — sevk onay adımı (UI rehberi).
  shipmentConfirmationEnabled: z.boolean().optional(),
  // shipping.manualSackCountEnabled — "araca yüklenen gerçek çuval adedi" alanı
  // (default false). Kapalıyken alan hiç sorulmaz ve belgede çıkmaz.
  shipmentManualSackCountEnabled: z.boolean().optional(),
  // shipping.looseLoadEnabled — çuvalsız sevk (dökme/araba; default false).
  shipmentLooseLoadEnabled: z.boolean().optional(),
  // shipping.handheldCreateEnabled — Sevk Çıkışı'nda el terminalinden sevk kurma (default false).
  shipmentHandheldCreateEnabled: z.boolean().optional(),
  // shipping.undoDispatchSameDayOnly — sevk geri almayı aynı günle sınırla
  // (default false = sınırsız). Backend ENFORCE (undoDispatch).
  shipmentUndoSameDayOnly: z.boolean().optional(),
  // ── SEVKİYAT DAVRANIŞ BAYRAKLARI (Dilim 2, 2026-09-03) ─────────────────────
  // ⚠️ `strictObject`: bu dört satır UNUTULURSA bayraklar panelden AÇILAMAZ **ve
  // daha kötüsü KAPATILAMAZ** (PATCH 400) — `kk1DuplicateGuardEnabled` vakası.
  // Bekçi: `scripts/test_feature_flag_contract.ts` §16 (enum ayağı) + §1/§3.
  // shipping.orderRequirement — sevkiyat siparişe bağlansın mı (default warn = bugünkü).
  // ENFORCE edilir ama YALNIZ kurulumda; `block` sahadaki APK güncellenmeden AÇILMAZ.
  shippingOrderRequirement: z.enum(["off", "warn", "block"]).optional(),
  // shipping.shadeMixPolicy — ton grubu karışımı (default off = bugünkü; block ton düzeltilince çıkışlıdır).
  shippingShadeMixPolicy: z.enum(["off", "warn", "block"]).optional(),
  // itemLifecycle.* — "Tükenene kadar" kartın davranışı (URUN-YASAM-DONGUSU.md §4.1).
  // KAPALI ↔ shippingOrderRequirement=block çapraz kapıyla reddedilir (servis, 409).
  itemPhaseOutNewOrder: z.enum(["OKUTULAN_TOPLAR", "KAPALI", "SERBEST"]).optional(),
  itemPhaseOutLineQty: z.enum(["SERBEST_UYARILI", "AZALTMA_SERBEST", "KILITLI"]).optional(),
  itemPhaseOutNewPlan: z.boolean().optional(),
  // shipping.weighRequiredEnabled — sevk öncesi tüm çuvallar tartılı olsun (default false).
  // İhracat kuralı bu bayraktan BAĞIMSIZ ve her zaman geçerli.
  shippingWeighRequiredEnabled: z.boolean().optional(),
  // shipping.manualWeightRestrictedEnabled — elle kg yalnız `shipping:write` (default false).
  // ⚠️ Eski istemci `source` göndermez → MANUAL sayılır → bayrak açıkken 403. Panel+APK önce.
  shippingManualWeightRestrictedEnabled: z.boolean().optional(),
  // shipping.invoiceMode — fatura izi rejimi (default dis = bugünkü elle işaret).
  shippingInvoiceMode: z.enum(["dis", "ic", "ikisi"]).optional(),
  // shipping.docItemNameMode — sevk belgesinde ürün adı (default bizdeki = bugünkü
  // çıktı, bayt-bayt). `musterideki` karşılığı olmayan üründe bizim adımıza düşer.
  shippingDocItemNameMode: z.enum(["bizdeki", "musterideki", "ikisi"]).optional(),
  // shipping.docCekiNameMode — YALNIZ çeki bölümü (default devral = genel rejimi
  // izler, yani bugünkü davranış). Ürün listesine dokunmaz.
  shippingDocCekiNameMode: z.enum(["devral", "bizdeki", "musterideki", "ikisi"]).optional(),
  // shipping.orderCoverage — İKİNCİ EKSEN: mal seçili siparişlere yazılabildi mi
  // (default off = bugünkü davranış). `orderRequirement` niyeti, bu SONUCU ölçer.
  shippingOrderCoverage: z.enum(["off", "warn", "block"]).optional(),
  // shipping.docProductColorSplit — ürün listesinde müşteri rengi ayrı sütun
  // (default false = bugünkü birleşik dize, bayt-bayt aynı).
  shippingDocProductColorSplit: z.boolean().optional(),
  packingGroupsEnabled: z.boolean().optional(),
  packingGroupNumbering: z.enum(["artan", "bosluk-doldur"]).optional(),
  packingGroupMode: z.enum(["grup", "sevk-partisi"]).optional(),
  packageNoStartsAtZero: z.boolean().optional(),
  packageNoMode: z.enum(["otomatik", "otomatik-ezilebilir", "elle"]).optional(),
  packageNumbering: z.enum(["artan", "bosluk-doldur"]).optional(),
  packingLotRequired: z.boolean().optional(),
  packingLotPartialDispatch: z.boolean().optional(),
  shippingDocPackingLot: z.boolean().optional(),
  // Sevkiyat içi çuval sırası etiketi + partisiz ambalaj no rejimi (2026-09-22).
  shippingSackSeqOnDoc: z.boolean().optional(),
  // Serbest metin (≤8): harf · rakam · - _ . · boşluk — belgeye HTML kaçışıyla girer.
  // ⚠️ Eğik çizgi YOK: `pdf.ipc.safeFileName` ve `dumpSheets.sheetBase` onu
  // `_`/boşluğa çevirir ⇒ iki sevkiyat AYNI dosya adına düşer (ölçüldü).
  // Desen BURADA YAZILMAZ: yazma yüklemi tek kaynaktır (servis sabiti) — aynı
  // soruyu iki yerde cevaplamak bu turda kapattığımız ayrışan-yüzey sınıfıdır.
  shippingReturnFootnote: z.string().max(SHIPPING_RETURN_FOOTNOTE_MAX, `İade irsaliyesi dipnotu en çok ${SHIPPING_RETURN_FOOTNOTE_MAX} karakter`).optional(),
  shippingSackSeqPrefix: z.string().max(8).regex(SHIPPING_SACK_SEQ_PREFIX_WRITE_RE, "Yalnız harf, rakam, - _ . ve boşluk").optional(),
  shippingSackSeqPrefixLive: z.boolean().optional(),
  shippingSackSeqStart: z.number().int().min(0).max(999).nullable().optional(),
  // tezgah.escalationGraceMinutes — iletim payı (dk); null = varsayılana (0) dön.
  tezgahEscalationGraceMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  // Dokuma alarm motoru — bayrak (varsayılan KAPALI) + iki ayar; null = boş/varsayılan.
  tezgahAlarmEnabled: z.boolean().optional(),
  tezgahAlarmUnclassifiedTargetMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  tezgahAlarmUnclassifiedEnabled: z.boolean().optional(),
  tezgahAlarmRenotifyMinutes: z.number().int().min(1).max(120).nullable().optional(),
  tezgahMaxOpenStopHours: z.number().int().min(1).max(168).nullable().optional(),
  tezgahCollectorSilenceMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  tezgahAlarmEscalateWhenAcked: z.boolean().optional(),
  // Vardiyasız zamanda alarm: WARN (varsayılan, uyar) · ALWAYS (7/24) · REQUIRE_SHIFT (vardiyasız açılmasın).
  tezgahAlarmNoShiftMode: z.enum(["WARN", "ALWAYS", "REQUIRE_SHIFT"]).optional(),
  shippingSackSeqShowTotal: z.boolean().optional(),
  packingPoolPackageNo: z.enum(["sevkte", "acilista"]).optional(),
  sackDumpNameMode: z.enum(["ikisi", "bizdeki", "musterideki"]).optional(),
  // shipping.allocWidthTolerance* — tahsiste EN toleransı (default kapalı = tam eşitlik).
  // ⚠️ Kumaş ve renk toleranstan ETKİLENMEZ.
  shippingAllocWidthToleranceEnabled: z.boolean().optional(),
  shippingAllocWidthToleranceCm: z.number().positive().max(10).nullable().optional(),
  // shipping.allowOverAllocation — fazla sevk deftere yazilsin mi (default false).
  shippingAllowOverAllocation: z.boolean().optional(),
  // Sevke hazır işler (D4-J1). Tolerans null = varsayılana (%2) dön; 0 GEÇERLİ.
  shippingReadyRule: z
    .enum(["ALL_DONE", "METER_THRESHOLD"], { message: "Sevke hazırlık kuralı ALL_DONE ya da METER_THRESHOLD olmalı" })
    .optional(),
  shippingReadyTolerancePct: z
    .number({ message: "Sevke hazırlık toleransı sayı olmalı" })
    .min(0, { message: "Sevke hazırlık toleransı 0 ile 20 arasında olmalı (%)" })
    .max(20, { message: "Sevke hazırlık toleransı 0 ile 20 arasında olmalı (%)" })
    .nullable()
    .optional(),
  // Sipariş teslim toleransı — yalnız planlanan pay durum görünümü. null = varsayılana (0) dön; 0 GEÇERLİ.
  orderDeliveryTolerancePct: z
    .number({ message: "Teslim toleransı sayı olmalı" })
    .min(0, { message: "Teslim toleransı 0 ile 20 arasında olmalı (%)" })
    .max(20, { message: "Teslim toleransı 0 ile 20 arasında olmalı (%)" })
    .nullable()
    .optional(),
  shippingReadyNotifyUnits: z
    .array(z.enum(["IE", "GB", "PARTI"], { message: "Sevke hazır bildirim birimi IE, GB ya da PARTI olmalı" }))
    .max(3, { message: "Sevke hazır bildirim birimleri en çok 3 olabilir" })
    .optional(),
  shippingReadyScanMinutes: z
    .number({ message: "Sevke hazır tarama periyodu sayı olmalı" })
    .int({ message: "Sevke hazır tarama periyodu tam sayı olmalı" })
    .min(1, { message: "Sevke hazır tarama periyodu 1 ile 60 dakika arasında olmalı" })
    .max(60, { message: "Sevke hazır tarama periyodu 1 ile 60 dakika arasında olmalı" })
    .optional(),
  // customers.branchesEnabled — müşteri şubeleri (sevk noktaları) UI'da açık mı (default true, UI rehberi).
  customerBranchesEnabled: z.boolean().optional(),
  // tambur.overQuantityEnabled — çıkan top metresi giriş metresini aşabilsin mi (ENFORCE).
  tamburOverQuantityEnabled: z.boolean().optional(),
  // Kısa kesim → otomatik A1 (2026-08-19). ⚠️ `strictObject`: bu iki satır
  // eklenmezse panel PATCH'i 400 alır ve ayar hiç kaydedilemez.
  tamburShortCutA1Enabled: z.boolean().optional(),
  // `null` = eşiği temizle (kural inert kalır) — bilinçli olarak geçerli değer.
  tamburShortCutA1ThresholdM: z.number().positive().max(10_000).nullable().optional(),
  // Tambur plan kapısı en kolu (D4-E1). `min(0)` — 0 GEÇERLİ ("her farkta sor");
  // null = varsayılana (10) dön. Üst sınır servisteki TAMBUR_PLAN_WIDTH_TOLERANCE_MAX_CM.
  tamburPlanGateWidthToleranceCm: z
    .number({ message: "Tambur en eşiği sayı olmalı" })
    .min(0, { message: "Tambur en eşiği 0 ile 100 cm arasında olmalı" })
    .max(100, { message: "Tambur en eşiği 0 ile 100 cm arasında olmalı" })
    .nullable()
    .optional(),
  tamburPlanGateWidthCheck: z
    .enum(["ENFORCE", "OFF"], { message: "Tambur en kontrolü ENFORCE ya da OFF olmalı" })
    .optional(),
  // Tambur finalize çocuk top en kaynağı (D4-E3); servisteki TAMBUR_CHILD_WIDTH_SOURCES aynası.
  tamburChildWidthSource: z
    .enum(["WO_TARGET_FIRST", "MEASURED_FIRST"], {
      message: "Tambur çocuk top en kaynağı WO_TARGET_FIRST ya da MEASURED_FIRST olmalı",
    })
    .optional(),
  // Tambur etiket basım zamanı (Gülkesim S5); servisteki TAMBUR_LABEL_PRINT_TIMINGS aynası.
  tamburLabelPrintTiming: z
    .enum(["EACH", "END"], { message: "Tambur etiket basım zamanı EACH ya da END olmalı" })
    .optional(),
  // Müşteri kodunun doğduğu yer (D4-F2); servisteki LABEL_CUSTOMER_CODE_AT_MODES aynası.
  labelCustomerCodeAt: z
    .enum(["NONE", "TAMBUR_OUTPUT"], { message: "Müşteri barkodunun doğduğu yer NONE ya da TAMBUR_OUTPUT olmalı" })
    .optional(),
  // Tablet Tambur listesi istasyon süzgeci (ister 2.8).
  tamburListByStationEnabled: z.boolean().optional(),
  // Dokumasız fabrikada makine duruşu takibi (D4-A1, ister 5.5).
  machineStopTrackingEnabled: z.boolean({ message: "Makine duruşu takibi açık/kapalı olmalı" }).optional(),
  // Açık duruşta tablet dokunuş uyarısı (D4-A2b; K2 — yalnız uyarı).
  machineStopOpenWarningEnabled: z.boolean({ message: "Açık duruş uyarısı açık/kapalı olmalı" }).optional(),
  // Fason kabulünde çekme uyarısı (2026-08-21). Bayrak = uyarı görünürlüğü,
  // yüzde = eşik. ⚠️ `min(0)` — 0 GEÇERLİ ("tolerans yok, her fark uyarır");
  // `positive()` yazılsaydı panelden sıfır tolerans seçilemezdi.
  fasonShrinkWarnEnabled: z.boolean().optional(),
  // Dış brode kabulünde hedef desen doğan topa (D4-D3, K8).
  fasonReceiptApplyTargetVariant: z.boolean({ message: "Fason kabulünde hedef desen açık/kapalı olmalı" }).optional(),
  fasonShrinkTolerancePct: z.number().min(0).max(100).nullable().optional(),
  // F6: genel fason termin günü; 0 = termin yok (varsayılan).
  fasonExpectedReturnDays: z
    .number({ message: "Fason beklenen dönüş süresi sayı olmalı" })
    .int({ message: "Fason beklenen dönüş süresi tam sayı olmalı" })
    .min(0, { message: "Fason beklenen dönüş süresi 0 ile 365 gün arasında olmalı" })
    .max(365, { message: "Fason beklenen dönüş süresi 0 ile 365 gün arasında olmalı" })
    .optional(),
  // Mükerrer paneli (2026-08-22): bulanık ad eşleştirme bayrağı + eşik (yüzde).
  // `null` = eşiği temizle → fabrika varsayılanı (90). Alt sınır 50 (gürültü).
  demoModeEnabled: z.boolean().optional(),
  duplicatesFuzzyEnabled: z.boolean().optional(),
  duplicatesFuzzyThresholdPct: z.number().min(50).max(100).nullable().optional(),
  // ⚠️ Bu satır UNUTULURSA bayrak panelden AÇILAMAZ **ve daha kötüsü
  // KAPATILAMAZ** (`z.strictObject` → PATCH 400). 2026-08-05'te
  // `kk1DuplicateGuardEnabled` tam bu boşluktan geçti; bekçi:
  // `scripts/test_feature_flag_contract.ts`.
  tamburUndoFullSameDayOnly: z.boolean().optional(),
  /** D4-B1: Tambur simüle metre kabulü (varsayılan açık) · ölçüm kaynağı zorunluluğu (varsayılan kapalı). */
  tamburSimulatedMeterEnabled: z.boolean().optional(),
  tamburMeasureSourceRequired: z.boolean().optional(),
  tamburCalibrationCheck: z.enum(["KAPALI", "UYAR"], { message: "Sayaç kalibrasyon kontrolü KAPALI ya da UYAR olmalı" }).optional(),
  // production.kursunBypassEnabled — kurşun istasyonuna tablet konulmayan düzen (default false).
  // ENFORCE edilir ama yalnız YENİ dağıtım oluşturmayı kapılar; dağıtılmış iş emirleri
  // bayrak kapansa da bypass rejiminde biter.
  kursunBypassEnabled: z.boolean().optional(),
  /** H1: kurşun metre ölçümü (enum; `KURSUN_METER_CAPTURE_MODES` ile birebir). */
  kursunMeterCapture: z.enum(["OFF", "OUT", "IN_OUT"]).optional(),
  /** H1: SIMULATED metre okuması (varsayılan kapalı). */
  kursunSimulatedMeterEnabled: z.boolean().optional(),
  /** H2: sapma eşiği (metre / yüzde) — 0 = eşik yok. */
  kursunMeterVarianceThresholdM: z.number().min(0).max(10_000).optional(),
  kursunMeterVarianceThresholdPct: z.number().min(0).max(100).optional(),
  /** H2: sapma tabanı ve onay kipi (enum; servis kümeleriyle birebir; OFFICE servis tarafında H4'e dek 400). */
  kursunMeterVarianceBasis: z.enum(["DECLARED_IN", "MEASURED_IN"]).optional(),
  kursunMeterVarianceApproval: z.enum(["NONE", "OPERATOR_REASON", "SUPERVISOR_PIN", "OFFICE"]).optional(),
  /** H1b: çıkış metresi stok kipi (enum; `KURSUN_METER_STOCK_MODES` ile birebir; varsayılan RECORD). */
  kursunMeterStockMode: z.enum(["RECORD", "APPLY"]).optional(),
  /** K16: atanan kurşun makinesi (enum; `KURSUN_MACHINE_ASSIGN_MODES` ile birebir; varsayılan SUGGEST). */
  kursunMachineAssignMode: z.enum(["SUGGEST", "ASSIGNED_ONLY_WARN"]).optional(),
  /** K29: rota uygulaması (enum; `PRODUCTION_ROUTE_MODES` ile birebir; varsayılan SEQUENTIAL). */
  productionRouteMode: z.enum(["SEQUENTIAL", "SCAN"]).optional(),
  /** K29: okutmayla rota kapsamı (`PRODUCTION_SCAN_ROUTE_STATIONS_VALUES`; varsayılan SELECTED). */
  productionScanRouteStations: z.enum(["SELECTED", "ALL"]).optional(),
  /** D4-F1: okutmada müşteri barkodu araması (varsayılan kapalı = bugün). */
  scanCustomerCodeLookupEnabled: z.boolean().optional(),
  // batch.shortNumberEnabled — parti no kısa ve DÖNEN (P01…P99) mi (default TRUE/AÇIK).
  // Backend ENFORCE eder (generateBatchNumberTx). Kapalıyken eski P+GGAAYY+sıra kalıbı.
  // ⚠️ Bu satır ACİL KAPATMA anahtarıdır — kısa numara sahada sorun çıkarırsa tek
  // geri dönüş yolu budur (kk1DuplicateGuardEnabled ile aynı gerekçe).
  batchShortNumberEnabled: z.boolean().optional(),
  // batch.lastNumberHintEnabled — iş emri formundaki "Son Kullanılan Parti No"
  // rozeti (default TRUE). YALNIZ GÖSTERİM; numara üretimine dokunmaz.
  batchLastNumberHintEnabled: z.boolean().optional(),
  // quality.gradeRequiredEnabled — top kalitesi ZORUNLU mu (default FALSE = bugün).
  // Backend ENFORCE eder ama DAR kapsamda: KK1/manuel giriş · Tambur kalan-kuyruk
  // topu · depo kesimi · WO kapanışının WAREHOUSE/A1_STOCK satırları. Kapsam dışı
  // yüzeyler (cutOpenFabric · fason kabul doğumu · son-adım finalize · iade kabulü)
  // gerekçeleriyle system-setting.service SETTING_KEYS yorumunda.
  // ⚠️ ÖNKOŞUL: Tambur kalan-kuyruk dalı için tablette "kalan parça kalitesi" alanı
  // olan APK gerekir — bkz. panel açıklaması.
  qualityGradeRequiredEnabled: z.boolean().optional(),
  // batch.autoCreateEnabled — açık parti yokken sunucu partiyi KENDİSİ açsın mı
  // (default FALSE = bugün: top partisiz doğar). "Parti zorunlu" DEĞİL: elle parti
  // yaratan uç olmadığı için "zorunlu" çıkışsız bir kapı olurdu.
  batchAutoCreateEnabled: z.boolean().optional(),
  // auth.sessionDurationMinutes — oturum (JWT) ömrü, dakika (1–43200 = 30 gün). Backend ENFORCE (login).
  sessionDurationMinutes: z.number().int().min(1).max(43200).optional(),
  // auth.sessionDurationHours — oturum (JWT) ömrü, saat (1–720). GERİYE-UYUM (dakika alanı öncelikli).
  sessionDurationHours: z.number().int().min(1).max(720).optional(),
  // auth.idleTimeoutMinutes — hareketsizlik zaman aşımı, dakika (0=kapalı, 0–1440). Frontend ENFORCE.
  idleTimeoutMinutes: z.number().int().min(0).max(1440).optional(),
  // workSession.idleTimeoutMinutes — çalışma oturumu idle zaman aşımı, dakika (default 20, 0=kapalı). Backend TEMBEL ENFORCE.
  workSessionIdleTimeoutMinutes: z.number().int().min(0).max(1440).optional(),
  // auth.sameTypeSessionPolicy — aynı-tip 2. girişte davranış (default kick). Backend ENFORCE (login).
  sameTypeSessionPolicy: z.enum(["kick", "notify", "off"]).optional(),
  // auth.autoLogoutOnExpiry — token dolunca istemci otomatik çıkış (default true). Client ENFORCE.
  autoLogoutOnExpiry: z.boolean().optional(),
  // auth.mobileIdleLockEnabled — mobil idle ekran kilidi (default true). Client (mobil) ENFORCE.
  mobileIdleLockEnabled: z.boolean().optional(),
  // auth.mobileIdleLockMinutes — mobil idle kilit süresi, dakika (default 10, 1–120). Client (mobil) ENFORCE.
  mobileIdleLockMinutes: z.number().int().min(1).max(120).optional(),
  // auth.mobileLockOnBackground — uygulama arka plana geçince anında kilitle (default true). Client (mobil) ENFORCE.
  mobileLockOnBackground: z.boolean().optional(),
  // auth.mobileOfflineLockDefer — çevrimdışıyken tablet kilidi ertelenir (default false). Client (mobil) ENFORCE.
  mobileOfflineLockDefer: z.boolean().optional(),
  // auth.rememberLastUser — masaüstü/web giriş ekranı son kullanıcıyı hatırlar (default false). Client (panel) ENFORCE.
  rememberLastUser: z.boolean().optional(),
  // label.mobileRasterEnabled — mobil (HC-06/BT) baskıda raster GW bitmap gönder (default false → komut yolu). Client (mobil) ENFORCE.
  mobileRasterEnabled: z.boolean().optional(),
  // label.scrapGradeLabelEnabled — fire (QualityGrade.skipLabel) kalitede de OTOMATİK etiket bas (default false → fire topa kâğıt çıkmaz). Client (mobil) ENFORCE; elle baskı onayla mümkün.
  scrapGradeLabelEnabled: z.boolean().optional(),
  // patronBulut.olayGudumluEnabled — patron bulutuna değişiklik olunca kısa tur (default false → yalnız kira aralığı). Backend ENFORCE (cloud-sync.job).
  patronBulutOlayGudumluEnabled: z.boolean().optional(),
  // auth.absoluteSessionCapDays — mutlak oturum tavanı, gün (0 = 30 gün sert tavan, 0–365). Backend ENFORCE (issueToken).
  absoluteSessionCapDays: z.number().int().min(0).max(365).optional(),
  // auth.pinLockoutEnabled — giriş deneme kilidi KAPATILAMAZ (O-04): false → 400 PIN_LOCKOUT_REQUIRED.
  pinLockoutEnabled: z.boolean().optional(),
  // auth.pinLockoutAttempts — izin verilen yanlış deneme (default 5, 1–20).
  pinLockoutAttempts: z.number().int().min(1).max(20).optional(),
  // backup.hour — otomatik gece yedeğinin saati (0–23, sunucu yerel saati; default 3).
  // Backend ENFORCE eder (backup-scheduler her turda okur → restart gerekmez).
  backupHour: z.number().int().min(0).max(23).optional(),
  // auth.pinLockoutPenaltySec — kısa ceza süresi, saniye (default 60, 5–3600).
  pinLockoutPenaltySec: z.number().int().min(5).max(3600).optional(),
  // auth.pinLockoutEscalateAfter — kaç turdan sonra uzun cezaya geçilir (default 3, 1–20).
  pinLockoutEscalateAfter: z.number().int().min(1).max(20).optional(),
  // auth.pinLockoutLongPenaltyMin — uzun ceza süresi, dakika (default 15, 1–1440).
  pinLockoutLongPenaltyMin: z.number().int().min(1).max(1440).optional(),
  // auth.loginMethods — mobil giriş yöntemleri: list/pin/card + öncelikli. Backend ENFORCE
  // (en az bir etkin + primary ∈ enabled — servis ayrıca doğrular).
  loginMethods: z
    .object({
      enabled: z.array(z.enum(["list", "pin", "card"])).min(1),
      primary: z.enum(["list", "pin", "card"]),
    })
    // F228: cross-field kurallar Zod'a taşındı → servis orta-döngüde throw edemez
    // (kısmi commit imkânsız). Servisteki karşılıkları savunma olarak kalır.
    .refine((v) => v.enabled.includes(v.primary), {
      message: "Öncelikli giriş yöntemi etkin yöntemlerden biri olmalı",
    })
    .refine((v) => new Set(v.enabled).size === v.enabled.length, {
      message: "Giriş yöntemleri listesinde tekrar olamaz",
    })
    .optional(),
  // Saha #6: top etiketi kopya adedi (1–5). (Servis ayrıca doğrular.)
  labelCopies: z.number().int().min(1).max(5).optional(),
  labelCopiesSource: z.enum(["GLOBAL", "STATION"]).optional(),
  // D4-F3: müşteri barkodu basan şablonda kod yoksa.
  labelCustomerCodeMissing: z.enum(["BLOCK", "ROLL_BARCODE"], { message: "Müşteri barkodu yoksa davranışı BLOCK ya da ROLL_BARCODE olmalı" }).optional(),
  // label.nativeSendEnabled — Faz-2 doğrudan yazıcıya gönderim (default false).
  nativeSendEnabled: z.boolean().optional(),
  // label.defaultMedia — cihazsız baskı/önizleme için sistem varsayılan etiket medyası.
  // Yazıcı cihazı seçildiğinde onun medyası önceliklidir; bu yalnız fallback. (Servis ayrıca doğrular.)
  defaultLabelMedia: z
    .object({
      widthMm: z.number().min(10).max(500),
      heightMm: z.number().min(10).max(500),
      dpi: z.number().int().min(50).max(1200),
      gapMm: z.number().min(0).max(50),
      marginMm: z.number().min(0).max(50),
    })
    .optional(),
  // Refakat kartı marka/içerik ayarı (firma adı + bölüm görünürlükleri).
  travelerCardConfig: z
    .object({
      companyName: z.string().trim().max(120),
      addressLine: z.string().trim().max(200).default(""),
      phone: z.string().trim().max(60).default(""),
      pageSize: z.enum(["A4", "A5"]).default("A5"),
      margins: z
        .object({
          top: z.number().min(0).max(40),
          right: z.number().min(0).max(40),
          bottom: z.number().min(0).max(40),
          left: z.number().min(0).max(40),
        })
        .default({ top: 8, right: 8, bottom: 8, left: 8 }),
      fontScale: z.number().min(0.7).max(1.4).default(1),
      fontWeight: z.enum(["light", "normal", "bold"]).default("normal"),
      showOperationGrid: z.boolean(),
      showNotes: z.boolean(),
      showOrders: z.boolean(),
      showProperties: z.boolean().default(true),
      specFields: z
        .object({
          color: specFieldSchema,
          width: specFieldSchema,
          targetQuantity: specFieldSchema,
          targetWeight: specFieldSchema,
          foldType: specFieldSchema,
          startDate: specFieldSchema,
          endDate: specFieldSchema,
        })
        .default({
          color: DEF_SPEC_FIELD,
          width: DEF_SPEC_FIELD,
          targetQuantity: DEF_SPEC_FIELD,
          targetWeight: DEF_SPEC_FIELD,
          foldType: DEF_SPEC_FIELD,
          startDate: DEF_SPEC_FIELD,
          endDate: DEF_SPEC_FIELD,
        }),
      specColumns: z.number().int().min(1).max(4).default(3),
      orderFields: z
        .object({
          orderNumber: specFieldSchema,
          customer: specFieldSchema,
          item: specFieldSchema,
          color: specFieldSchema,
          quantity: specFieldSchema,
        })
        .default({
          orderNumber: DEF_SPEC_FIELD,
          customer: DEF_SPEC_FIELD,
          item: DEF_SPEC_FIELD,
          color: DEF_SPEC_FIELD,
          quantity: DEF_SPEC_FIELD,
        }),
      orderTotal: specFieldObj.default({ show: true, size: "md", weight: "bold" }),
      // Partiler tablosu — İÇERİK baskı anında canlı çözülür (kart iş emri
      // açılışında donar, parti sonra doğar); burada yalnız GÖRÜNÜM kararı.
      showBatches: z.boolean().default(true),
      batchFields: z
        .object({
          batchNumber: specFieldSchema,
          rollCount: specFieldSchema,
          quantity: specFieldSchema,
          dispatch: specFieldSchema,
        })
        .default({
          batchNumber: DEF_SPEC_FIELD,
          rollCount: DEF_SPEC_FIELD,
          quantity: DEF_SPEC_FIELD,
          dispatch: DEF_SPEC_FIELD,
        }),
      batchTotal: specFieldObj.default({ show: true, size: "md", weight: "bold" }),
      // ALAN BAZLI yazı ayarı (punto/kalınlık) — anahtar kataloğu
      // `document-render/traveler-card.fields.ts`, süzgeç `sanitizeDocFields`.
      // ⚠️ Bu satır olmadan iç nesne düz `z.object` olduğu için anahtar SESSİZCE
      // atılırdı: panel kaydeder, uç 200 der, hiçbir şey yazılmaz (bu şemanın en
      // üstündeki `strictObject` gerekçesinin iç-nesne ikizi).
      // Şekil bilerek AÇIK (komşu `specFields` gibi gevşek değil): bu anahtarın
      // geriye-uyum yükü YOK (2026-08-05'te doğdu), o yüzden "eski istemci 400
      // alır" gerekçesi burada geçerli değil ve tip `TravelerCardConfig["fields"]`
      // ile birebir tutulabiliyor. SINIR (5–48 px) BİLEREK burada değil
      // `sanitizeDocFields`te: sınır aşımı 400 değil KIRPMA olmalı — punto
      // yüzünden ayar kaydının tamamı reddedilmemeli.
      fields: travelerFieldStyleSchema.optional(),
      // BOŞ TABLO (2026-08-13) — şekil belgelerdeki `blankGrid` ile BİREBİR
      // (`printed-document.controller.docConfigSchema`), çünkü tip, sanitize ve
      // renderer da ortak. Sınırlar burada DEĞİL `sanitizeBlankGrid`te: aralık
      // dışı satır/sütun 400 değil KIRPMA olmalı (ayar kaydı bir yazım hatası
      // yüzünden tümden reddedilmemeli — `gridRows` emsali).
      blankGrid: z
        .object({
          enabled: z.boolean().optional(),
          title: z.string().optional(),
          rows: z.number().optional(),
          columns: z.number().optional(),
          columnWidths: z.array(z.number()).optional(),
          headers: z.array(z.string()).optional(),
          position: z.enum(["afterHeader", "beforeSignatures"]).optional(),
        })
        .optional(),
      footerNote: z.string().trim().max(500).default(""),
    })
    .optional(),
  // Belge künyesi — irsaliye/çeki üst bloğunda firma adının altına basılır.
  companyLetterhead: z
    .object({
      addressLine: z.string().trim().max(200),
      phone: z.string().trim().max(60),
      taxInfo: z.string().trim().max(120),
      // NEDEN sonradan eklendi (2026-07-31 denetimi): servis `setFeatureFlags`
      // `extraLines`'ı zaten temizleyip kaydediyordu ama Zod şemasında alan
      // OLMADIĞI için parse aşamasında sessizce atılıyordu → panelden girilen
      // IBAN/Mersis/web satırları "kaydedildi" deyip kayboluyordu. Şema aynası
      // eksik kalınca servisteki mantık HİÇ çalışmıyor. Sınırlar Electron
      // formuyla aynı (en fazla 5 satır × 120 karakter).
      extraLines: z
        .array(z.string().max(120, "Ek künye satırı en fazla 120 karakter olabilir"))
        .max(5, "En fazla 5 ek künye satırı girilebilir")
        .optional(),
    })
    .optional(),
  // Gönderici resmi künyesi (E3-AYAR). Sınırlar servisin `LEGAL_IDENTITY_LIMITS` tablosundan —
  // şema ile temizleyici aynı tavanı okur; rakam süzme ve kırpma servisin işi.
  companyLegalIdentity: z
    .strictObject(
      {
        kimlikTuru: z.enum(["VKN", "TCKN"], { error: "Kimlik türü VKN ya da TCKN olmalı" }),
        ...legalIdentityTextShape(),
      },
      { error: (iss) => (iss.code === "unrecognized_keys" ? `Resmi künyede tanınmayan alan: ${iss.keys.join(", ")}` : undefined) },
    )
    .optional(),
  // e-İrsaliye yapılandırması — tanınmayan bağdaştırıcı 400 (fail-closed; `yok`a düşürülmez).
  eIrsaliyeConfig: z
    .strictObject({
      adapter: z.enum(EIRSALIYE_ADAPTERS, { error: "Bağdaştırıcı tanınmıyor; Kapalı, Dışa aktar ya da Simülasyon seçilmeli" }),
      yururlukTarihi: z
        .string()
        .refine(isCalendarDate, "Yürürlük tarihi geçerli bir gün olmalı (YYYY-AA-GG)")
        .nullable(),
    })
    .optional(),
  // Yazdırılan belge içerik ayarı — ham map. Alan doğrulaması TEK KAYNAK olan servis
  // katmanı sanitizeDocumentsConfig'te yapılır. Burada alan-alan Zod whitelist'i DRIFT
  // yaratıyordu: footerNotePlacement/style/logoPosition/columns/qr/stamps/blocks/
  // language/blankWidths şemada yoktu → Zod bunları SESSİZCE soyup kaydı engelliyordu.
  // Gevşek record → alanlar geçer, sanitize karar verir (z.any tipi DocumentsConfig'e uyumlu).
  documentsConfig: z.record(z.string(), z.any()).optional(),
  // bildirim: bildirim.gelenKutusuEnabled — kişisel gelen kutusu + yeni zil (default false → bugünkü zil). Kapsamsız: yalnız admin:settings yazar.
  bildirimGelenKutusuEnabled: z.boolean().optional(),
  // bildirim: bildirim.patronPushEnabled — patron telefonuna push (köprü P2; default false). Kapsamsız: yalnız admin:settings yazar.
  bildirimPatronPushEnabled: z.boolean().optional(),
  // bildirim: bildirim.stokYaslanan.kaynak — `stok.yaslanan` yaş çıpası (default depo-giris). Kapsamsız: yalnız admin:settings yazar.
  notificationStockAgingSource: z.enum(["depo-giris", "durum-degisimi"]).optional(),
  // bildirim: bildirim.stokYaslanan.kapsam — `stok.yaslanan` top kapsamı (default raf = Stok & Ölü Stok raf kümesi). Kapsamsız: yalnız admin:settings yazar.
  notificationStockAgingScope: z.enum(["raf", "depodaki-her-top"]).optional(),
  // bildirim: bildirim.gunSonuOzeti.saat — `genel.gun-sonu-ozeti` pencere saati (default 00:00 = biten fabrika günü). Kapsamsız: yalnız admin:settings.
  notificationDailySummaryTime: z.enum(NOTIFICATION_DAILY_SUMMARY_TIMES).optional(),
  // belge-sablon T1C: documents.designerEnabled / documents.publishSodEnabled (default false). Kapsamsız: yalnız admin:settings yazar.
  documentDesignerEnabled: z.boolean().optional(),
  documentPublishSodEnabled: z.boolean().optional(),
}, {
  // Türkçe mesaj + hangi anahtarın tanınmadığını SÖYLE (rota kuralı: hata
  // mesajları Türkçe). Diğer issue kodlarında `undefined` → Zod varsayılanı.
  error: (issue) =>
    issue.code === "unrecognized_keys"
      ? `Tanınmayan ayar anahtarı: ${issue.keys.join(", ")}. ` +
        "Bu alan feature-flag şemasına eklenmemiş — eklemeden gönderilirse kaydedilmez."
      : undefined,
});

/**
 * @openapi
 * /api/feature-flags:
 *   get:
 *     tags: [Feature Flags]
 *     summary: Tüm public feature flag değerleri
 *     description: |
 *       Her kullanıcının erişimi var (auth-only). Frontend app start'ta okuyup
 *       context'e koyar. Şu an: { pricingEnabled }.
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: { pricingEnabled: boolean } }
 */
router.get(
  "/",
  verifyToken,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await systemSettingService.getFeatureFlags();
      // ⚠️ `settingsPasswordRequired` FeatureFlags'IN İÇİNDE DEĞİL, yanıta
      // EKLENİR — iki bağımsız gerekçe:
      //  ① O bir bayrak değil, bir DURUM: `getFeatureFlags` 30 sn önbelleklidir
      //     ve şifre iptal edildiği an kapı uyumalıdır. Önbelleğe girseydi panel
      //     TTL boyunca kaldırılmış bir şifreyi sormaya devam ederdi.
      //  ② Bayrak olsaydı DÖRT KAPIDAN geçmesi gerekirdi (SETTING_KEYS +
      //     sanitize + Zod + Electron aynası) ve o zincir onu YAZILABİLİR
      //     yapardı — hash'in tanımlı olup olmadığı yazılacak bir ayar değildir.
      // SIR DEĞİLDİR: istemci "kaydederken şifre soracağım" kararını buradan
      // verir; bilgi zaten ilk 403 `SETTINGS_PASSWORD_REQUIRED` ile de öğrenilir.
      res.status(200).json({
        ...result,
        data: {
          ...result.data,
          // Saat dilimi DÖNEMLERİ de bayrak değil DURUM: önbellekten değil süreç değerinden — bekleyen değişiklik
          // yürürlüğe girdiği an `factoryTimezone` yeni dilimi söyler (30 sn TTL'yi beklemez).
          ...publicFactoryTimezone(),
          settingsPasswordRequired: await isSettingsPasswordConfigured(),
          // ⚠️ `numberSources` da bayrak DEĞİL, DURUM — ve aynı gerekçeyle
          // burada: istemci "elle numara alanını çizeyim mi, zorunlu mu" kararını
          // bundan verir. Yeni bir uç açmak, izin guard'sız uç tabanını (cırcırlı)
          // bir form ayrıntısı için yükseltmek olurdu. Okuma SENKRON'dur
          // (`number_series` önbelleği), DB'ye gitmez.
          numberSources: manualNumberModes(),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags:
 *   patch:
 *     tags: [Feature Flags]
 *     summary: Feature flag toggle (admin)
 *     description: |
 *       Verilmeyen flag'ler dokunulmaz. Kural olarak `admin:settings` gerekli;
 *       gövde YALNIZ belge tasarım anahtarlarını (documentsConfig,
 *       travelerCardConfig) taşıyorsa `document-template:write` de yeterlidir.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               pricingEnabled: { type: boolean }
 *     responses:
 *       200: { description: Güncel flag değerleri }
 */
router.patch(
  "/",
  verifyToken,
  flagWriteGuard,
  // ⚠️ `flagWriteGuard`DAN SONRA (2026-09-03 / P3). Sıra load-bearing: izin
  // kararı ÖNCE verilir, yoksa yetkisiz bir kullanıcı da şifre denemesi yaparak
  // kilit sayacını doldurur (meşru yöneticiye DoS). Ayrıca guard SENKRON
  // kalmak zorundadır (bekçi harness'ı `next`i aynı tick'te bekler) — bu kapı
  // ondan sonra geldiği için kendi DB okumasını serbestçe yapabilir.
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = updateSchema.parse(req.body);
      const result = await systemSettingService.setFeatureFlags(
        body,
        req.user?.userId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

// ── Belge logosu ──────────────────────────────────────────────────────────────
// Base64 data-url tek SystemSetting'de hash-anahtarlı kütüphanede tutulur;
// FeatureFlags yanıtına bilerek KONMAZ (app-start yükünü şişirmesin) — ayrı uç.

const logoSchema = z.object({
  dataUrl: z.string().max(200_000).nullable(),
});

/**
 * @openapi
 * /api/feature-flags/documents-logo:
 *   get:
 *     tags: [Feature Flags]
 *     summary: Güncel belge logosu (data-url; yoksa null)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ dataUrl: string|null }" }
 */
router.get(
  "/documents-logo",
  verifyToken,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await systemSettingService.getDocumentsLogo();
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/tezgah-alarm-shift-status:
 *   get:
 *     tags: [Feature Flags]
 *     summary: Tezgah alarmının vardiya durumu — vardiya tanımlı mı, şu an vardiya var mı, uyarı şeridi, açmanın engelli olduğu kipler
 *     description: |
 *       Salt okuma; ayar ekranının şeridi ve "Vardiya olmadan açılamasın" kipinde pasif anahtar buradan çizilir.
 *       Uyarı kararı Tezgah Salonu'yla aynıdır (`alarmShiftNotice`).
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ alarmEnabled, mode, shiftDefined, currentShift, notice, enableBlockedModes }" }
 *       403: { description: Tezgah izleme modülü kapalı (MODULE_DISABLED) ya da ayar yazma izni yok }
 */
router.get(
  "/tezgah-alarm-shift-status",
  verifyToken,
  requireTezgahEnabled,
  requireAnyPermission(...flagKeyWriters("tezgahAlarmEnabled")),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(await getAlarmShiftStatus());
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/documents-logo:
 *   put:
 *     tags: [Feature Flags]
 *     summary: Belge logosunu güncelle/kaldır (admin)
 *     description: |
 *       dataUrl=null → logo kaldırılır. PNG/JPEG/SVG base64 data-url, en fazla ~100KB.
 *       Kütüphane append-only: eski donmuş belgeler kendi logolarıyla basılmaya devam eder.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [dataUrl]
 *             properties:
 *               dataUrl: { type: string, nullable: true }
 *     responses:
 *       200: { description: Güncel logo }
 *       400: { description: Format/boyut hatası }
 */
// ⚠️ BİLEREK `admin:settings` — `document-template:write` buraya EKLENMEDİ.
// Logo firmanın KİMLİĞİDİR, bir şablon ayarı değil — belge tasarım izni
// açmaz; yazan ekran Şirket Bilgileri, izni `companyName` ile aynı.
router.put(
  "/documents-logo",
  verifyToken,
  requireAnyPermission("admin:settings", "settings:company"),
  // Firma kimliği de ayar şifresine tabidir (gövde belge-tasarım anahtarı
  // TAŞIMAZ → muafiyet dalına düşmez; `{ dataUrl }` yabancı anahtardır).
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = logoSchema.parse(req.body);
      const result = await systemSettingService.setDocumentsLogo(
        body.dataUrl,
        req.user?.userId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/factory-timezone/preview:
 *   get:
 *     tags: [FeatureFlags]
 *     summary: Fabrika saat dilimi değişikliğinin önizlemesi (hiçbir şey yazmaz)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: timeZone, required: true, schema: { type: string }, description: "IANA adı, ör. Europe/Berlin" }
 *     responses:
 *       200: { description: "{ current, proposed, changed, storedInvalid, pending, currentOffset, proposedOffset, todayCurrent, effectiveFrom, effectiveFromCurrentLocal, effectiveFromProposedLocal, transitionDays[], warnings[] }" }
 *       400: { description: "FACTORY_TIMEZONE_INVALID" }
 */
// Saat dilimi KURULUM DEĞERİ: gün anahtarlarını kaydırır → yalnız `admin:settings` (settings:company AÇMAZ).
router.get(
  "/factory-timezone/preview",
  verifyToken,
  requirePermission("admin:settings"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { timeZone } = factoryTimezonePreviewQuery.parse(req.query);
      res.status(200).json({ success: true, data: await previewFactoryTimezone(timeZone) });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/work-order-default-item:
 *   put:
 *     tags: [FeatureFlags]
 *     summary: İE varsayılan stok kartını yaz (admin:settings ya da settings:work-orders + ayar şifresi); top doğuramayan kart 400 WORK_ORDER_DEFAULT_ITEM_INVALID
 *     description: Boş hedef kumaşta sıra elle > müşteri varsayılanı > bu kart > gelen belge fabrika varsayılanı. Okuma GET /api/work-orders/default-target-item.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [itemId]
 *             properties:
 *               itemId: { type: string, format: uuid, nullable: true }
 *     responses:
 *       200: { description: Güncel varsayılan kart (null = kapalı) }
 *       400: { description: WORK_ORDER_DEFAULT_ITEM_INVALID }
 */
// Kapılı ayar yazımı ayar ucunda; `/api/work-orders` altına konsaydı o önekteki `:id` çağrılarıyla karışırdı.
const WorkOrderDefaultItemBody = z.strictObject({ itemId: z.uuid("Geçersiz ürün kimliği").nullable() });
router.put(
  "/work-order-default-item",
  verifyToken,
  requireAnyPermission("admin:settings", "settings:work-orders"),
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { itemId } = WorkOrderDefaultItemBody.parse(req.body);
      res.status(200).json({ success: true, data: await setWorkOrderDefaultItem(itemId, req.user!.userId) });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/feature-flags/emanet-default-warehouse:
 *   get:
 *     tags: [FeatureFlags]
 *     summary: Emanet varsayılan deposu (admin:settings ya da settings:warehouse) — sahipli top depo söylenmeden doğunca girdiği depo
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ warehouse: { id, code, name, isActive } | null (null = varsayılan depo, bugünkü), problem: string | null (pasif/silinmiş → sahipli doğum 400), emanetEnabled }" }
 *   put:
 *     tags: [FeatureFlags]
 *     summary: Emanet varsayılan deposunu yaz (admin:settings ya da settings:warehouse + ayar şifresi); pasif/olmayan depo 400 EMANET_DEFAULT_WAREHOUSE_INVALID, null temizler
 *     description: Emanet kapalıyken ayar etkisiz. Açık depo seçimi (mal kabul) her zaman kazanır. Ham ayar ucu bu anahtarı reddeder.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [warehouseId]
 *             properties:
 *               warehouseId: { type: string, format: uuid, nullable: true }
 *     responses:
 *       200: { description: Güncel görünüm (GET ile aynı) }
 *       400: { description: EMANET_DEFAULT_WAREHOUSE_INVALID }
 */
router.get(
  "/emanet-default-warehouse",
  verifyToken,
  requireAnyPermission("admin:settings", "settings:warehouse"),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ success: true, data: await getEmanetDefaultWarehouse() });
    } catch (err) {
      next(err);
    }
  },
);
const EmanetDefaultWarehouseBody = z.strictObject({ warehouseId: z.uuid("Geçersiz depo kimliği").nullable() });
router.put(
  "/emanet-default-warehouse",
  verifyToken,
  requireAnyPermission("admin:settings", "settings:warehouse"),
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { warehouseId } = EmanetDefaultWarehouseBody.parse(req.body);
      res.status(200).json({ success: true, data: await setEmanetDefaultWarehouse(warehouseId, req.user!.userId) });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @openapi
 * /api/feature-flags/factory-timezone:
 *   put:
 *     tags: [FeatureFlags]
 *     summary: Fabrika saat dilimi değişikliği planla — yeni dilim bir sonraki gün başından geçerli DÖNEM olur, geçmiş kayıtlar değişmez (tek yazma yolu; 8037 kilidi, audit'li)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [timeZone, expectedCurrent]
 *             properties:
 *               timeZone: { type: string }
 *               expectedCurrent: { type: string, description: "Önizlemede görülen mevcut dilim" }
 *               reason: { type: string }
 *     responses:
 *       200: { description: "{ timeZone, changed, effectiveFrom, pending }" }
 *       400: { description: "FACTORY_TIMEZONE_INVALID" }
 *       409: { description: "FACTORY_TIMEZONE_CHANGED — arada başka biri değiştirdi · FACTORY_TIMEZONE_PENDING — bekleyen değişiklik var" }
 */
router.put(
  "/factory-timezone",
  verifyToken,
  requirePermission("admin:settings"),
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = factoryTimezoneUpdateSchema.parse(req.body);
      const data = await setFactoryTimezone(body, req.user?.userId);
      res.status(200).json({ success: true, data, message: data.changed ? "Saat dilimi değişikliği planlandı" : "Değişiklik yok" });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/factory-timezone/cancel:
 *   post:
 *     tags: [FeatureFlags]
 *     summary: Bekleyen saat dilimi değişikliğini iptal et — SİLMEZ, aynı anda önceki dilimle ters kayıt yazar
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [periodId]
 *             properties:
 *               periodId: { type: string, format: uuid }
 *               reason: { type: string }
 *     responses:
 *       200: { description: "{ cancelledId, timeZone, validFrom }" }
 *       409: { description: "FACTORY_TIMEZONE_NOT_PENDING — iptal edilmiş ya da yürürlüğe girmiş" }
 */
router.post(
  "/factory-timezone/cancel",
  verifyToken,
  requirePermission("admin:settings"),
  requireSettingsPassword,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = factoryTimezoneCancelSchema.parse(req.body);
      const data = await cancelFactoryTimezoneChange(body, req.user?.userId);
      res.status(200).json({ success: true, data, message: "Saat dilimi değişikliği iptal edildi" });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/feature-flags/factory-timezone/periods:
 *   get:
 *     tags: [FeatureFlags]
 *     summary: Saat dilimi dönem defteri (en yeni önce; iptal ve ters kayıtlar dahil)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "[{ id, timeZone, validFrom, createdAt, reason, reversesPeriodId, valid, status, createdBy }]" }
 */
router.get(
  "/factory-timezone/periods",
  verifyToken,
  requirePermission("admin:settings"),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ success: true, data: await listFactoryTimezonePeriods() });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
