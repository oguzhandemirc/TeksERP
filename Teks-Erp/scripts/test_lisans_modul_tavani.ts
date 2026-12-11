// =============================================================================
// BEKÇİ — LİSANS MODÜL TAVANI (`readX = readXRaw ∧ tavan`, yazma tavanı, panel bloğu)
// =============================================================================
// Çalıştırma: npx tsx scripts/run-all-tests.ts lisans_modul_tavani   (kendi _test DB'si;
// modül satırlarını try İÇİNDE yazar, finally'de önceki hâline döndürür; audit bellekte yutulur)
//
// NE ÖLÇER:
//   §1 her modül anahtarı için ham ↔ enforcement çifti: ham gövde DB anahtarını
//      okur ve tavansızdır, enforcement AYNI anahtarla tavandan geçirir.
//   §2 ⭐ `src/**`teki HER çağıran doğru varyantta (AST): ham okuyucu yalnız beyanlı ham
//      çağıranlarda (panel geri-okuması `getFeatureFlags`, bağımlılık doğrulaması
//      `effectiveModuleValue`); enforcement okuyucusu ham çağıranda yok; çağrı dışı anılış yok;
//      ölü beyan yok. Her adlı kapıda okunan her modülün `licenseModuleError` eşi var.
//   §3 ⭐ DB'ye elle bayrak + geçerli HAK (modül yok) → okuyucu kapalı, kapı 403 LICENSE_MODULE,
//      yazma tavanı 403, panel ham değeri + lisans bloğunu görür; kapatmak serbest.
//   §4 belirsizlikte (ölçülemedi) ham değer · §5 ⭐ K2 dondurması ek sürede de, belirsizlikte de
//      kapalı; HAK tavanı ek sürede SÜRER · §6 gözlemde ham değer + "reddederdim" sayacı.
//   §7 ⭐ LICENSE_MODULE TEK BİÇİM: `details.modul` DB anahtarıdır (`finance.enabled`), tek üretici
//      `licenseModuleError` (literal başka dosyada yok), her çağrı `SETTING_KEYS.X` modül anahtarıyla;
//      adlı kapı DIŞINDAKİ her `MODULE_DISABLED` reddinin (satır içi kapılar) önünde lisans sorusu
//      var ve anahtarı `if` koşulundaki okuyucuyla aynı; çalışırken iki satır içi kapı DB anahtarı döner.
//
// NEGATİF SONDA — dosya DIŞI mutasyon (cp + shasum ile birebir geri alındı; sonuçlar commit
// mesajında): T1 bir enforcement çağıranı ham varyanta · T2 `getFeatureFlags` enforcement'a ·
// T3 enforcement gövdesinde yanlış anahtar · T4 bir kapıdan `licenseModuleError` kaldırılır ·
// T5 tavan HAK'ı ek sürede gevşetir · T6 yazma tavanı kaldırılır · (§7) U1 satır içi kapıdan lisans
// sorusu kaldırılır · U2 satır içi kapıda yanlış anahtar · U3 kısa kodlu LICENSE_MODULE literali eklenir.
// =============================================================================
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/lib/prisma";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { AuditService } from "../src/services/audit.service";
import { AuthService } from "../src/services/auth.service";
import {
  SETTING_KEYS,
  invalidateFeatureFlagsCache,
  readFinanceEnabled,
  readFinanceEnabledRaw,
  readIplikEnabled,
  readProductionEnabled,
  readTicaretEnabled,
  systemSettingService,
} from "../src/services/system-setting.service";
import { MODULE_SETTING_KEYS } from "../src/constants/module-flags";
import { requireFinanceEnabled } from "../src/middlewares/finance.middleware";
import { requireGelenBelgeEnabled, requireMaliyetEnabled } from "../src/middlewares/module.middleware";
import { peekObservationCounters, resetObservationCounters } from "../src/lib/license/runtime";
import { lisansKipKur, temizleLisansKipDizini } from "./lib/lisans-kip-fikstur";
import { SERVIS, SRC_KOKU, anilislar, kapiGovdesi, lisansModulTaramasi, okuyucuCiftleri } from "./lib/modul-okuyucu-tarama";
import { randomUUID } from "node:crypto";
import { licenseModuleError } from "../src/lib/license/module-ceiling";
import { assertEmanetWritableTx } from "../src/services/helpers/emanet-owner.helper";
import { getWeavingTabletContext } from "../src/services/subcontractor-weaving-tablet.service";

const engel = hedefDbEngeli();
if (engel) {
  console.error(`⛔ DURDURULDU — ${engel}`);
  process.exit(1);
}

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detay = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detay ? ` — ${detay}` : ""}`);
}

/** Ham okuyucunun MEŞRU olduğu yerler — her biri gerekçeli; ölü beyan kırmızı. */
const HAM_CAGIRANLAR: Record<string, string> = {
  "services/system-setting.service.ts#getFeatureFlags": "panel geri-okuması: şalter kendi yazdığını okur (lisans ayrı blokta)",
  "services/system-setting.service.ts#effectiveModuleValue": "bağımlılık doğrulaması: yazılan gövdeyle DB'nin ham birleşimi",
};

/** Adlı modül kapıları (dosya → fonksiyon). */
const ADLI_KAPILAR: ReadonlyArray<[string, string]> = [
  ["middlewares/module.middleware.ts", "requireTicaretEnabled"],
  ["middlewares/module.middleware.ts", "requireIplikEnabled"],
  ["middlewares/module.middleware.ts", "requireDevereEnabled"],
  ["middlewares/module.middleware.ts", "requireDepoMultiEnabled"],
  ["middlewares/module.middleware.ts", "requireProductionEnabled"],
  ["middlewares/module.middleware.ts", "requireDokumaEnabled"],
  ["middlewares/module.middleware.ts", "requireMaliyetEnabled"],
  ["middlewares/module.middleware.ts", "requireGelenBelgeEnabled"],
  ["middlewares/finance.middleware.ts", "requireFinanceEnabled"],
];

function statikAyak(): void {
  console.log("\n§1 — ham ↔ enforcement çiftleri");
  const ciftler = okuyucuCiftleri();
  const anahtarlar = new Set(ciftler.map((c) => (SETTING_KEYS as Record<string, string>)[c.sabit]));
  check("§1a ⭐ her modül anahtarı için tam bir çift", ciftler.length === MODULE_SETTING_KEYS.size && [...MODULE_SETTING_KEYS].every((k) => anahtarlar.has(k)), `${ciftler.length} çift`);
  for (const c of ciftler) {
    check(`§1b ${c.ad}: ham ${c.sabit} okur ve tavansız; enforcement aynı anahtarla hamdan geçer`, c.hamOkur && c.hamTavansiz && c.tavanAyniSabit && c.hamdanGecer);
  }

  console.log("\n§2 — her çağıran doğru varyantta (AST)");
  const hamAdlar = new Set(ciftler.map((c) => `${c.ad}Raw`));
  const tavanAdlar = new Set(ciftler.map((c) => c.ad));
  const hepsi = anilislar(new Set([...hamAdlar, ...tavanAdlar]));
  const yer = (a: { dosya: string; fonksiyon: string }): string => `${a.dosya}#${a.fonksiyon}`;
  const hamMesru = (a: { ad: string; fonksiyon: string; dosya: string }): boolean =>
    yer(a) in HAM_CAGIRANLAR || (a.dosya === path.relative(SRC_KOKU, SERVIS) && `${a.fonksiyon}Raw` === a.ad);
  const cagriDisi = hepsi.filter((a) => !a.cagri);
  check("§2a çağrı dışı anılış yok (okuyucu değer olarak dolaştırılmıyor)", cagriDisi.length === 0, cagriDisi.map((a) => `${yer(a)}:${a.ad}`).join(" | "));
  const yanlisHam = hepsi.filter((a) => hamAdlar.has(a.ad) && !hamMesru(a));
  check("§2b ⭐ ham okuyucu yalnız beyanlı ham çağıranlarda (enforcement ham değer okumaz)", yanlisHam.length === 0, yanlisHam.map((a) => `${yer(a)}:${a.ad}`).join(" | "));
  const yanlisTavan = hepsi.filter((a) => tavanAdlar.has(a.ad) && yer(a) in HAM_CAGIRANLAR);
  check("§2c ⭐ ham çağıranda enforcement okuyucusu yok (panel tavanlı değeri geri okumaz)", yanlisTavan.length === 0, yanlisTavan.map((a) => `${yer(a)}:${a.ad}`).join(" | "));
  for (const [beyan, neden] of Object.entries(HAM_CAGIRANLAR)) {
    const okunan = new Set(hepsi.filter((a) => yer(a) === beyan && hamAdlar.has(a.ad)).map((a) => a.ad));
    check(`§2d ölü beyan yok ve her ham okunuyor: ${beyan} (${neden})`, okunan.size === hamAdlar.size, `${okunan.size}/${hamAdlar.size}`);
  }
  const tavanCagri = hepsi.filter((a) => tavanAdlar.has(a.ad) && a.cagri && !(yer(a) in HAM_CAGIRANLAR));
  const dosyalar = new Set(tavanCagri.map((a) => a.dosya));
  check("§2e körlük zemini: ≥ 45 enforcement çağrısı, ≥ 15 dosya", tavanCagri.length >= 45 && dosyalar.size >= 15, `${tavanCagri.length} çağrı · ${dosyalar.size} dosya`);
  const sabitOf = new Map(ciftler.map((c) => [c.ad, c.sabit] as const));
  for (const [dosya, fonk] of ADLI_KAPILAR) {
    const g = kapiGovdesi(path.join(SRC_KOKU, dosya), fonk);
    const okunan = [...new Set(g.okuyucular.map((o) => sabitOf.get(o) ?? `?${o}`))].sort();
    const lisans = [...new Set(g.lisansSabitleri)].sort();
    check(`§2f ${fonk}: okunan her modülün LICENSE_MODULE eşi var`, okunan.length > 0 && okunan.join() === lisans.join(), `okunan=${okunan.join()} lisans=${lisans.join()}`);
  }

  // §2g (K1, 2026-10-29): "gelen belge etkin mi" = emanet ∧ gelenBelge — TEK resolver `effectiveIncomingDocsEnabled`.
  // Tavanlı `readGelenBelgeEnabled` yalnız beyanlı yerlerde; başka yerde yeniden yazılan ikili ön koşulu unutabilir.
  const gbIzinli: Record<string, string> = {
    "services/system-setting.service.ts#effectiveIncomingDocsEnabled": "tek resolver",
    "middlewares/module.middleware.ts#requireGelenBelgeEnabled": "kapı 403'te EKSİK olanı söyler (test_module_flag_off §1c/§1e ikiliyi ölçer)",
    "services/helpers/notification-visibility.helper.ts#gelenBelgeEnabled": "modül→okuyucu haritası (her modül kendi okuyucusu)",
  };
  const gbCagri = hepsi.filter((a) => a.ad === "readGelenBelgeEnabled");
  const gbYabanci = gbCagri.filter((a) => !(yer(a) in gbIzinli));
  check("§2g ⭐ readGelenBelgeEnabled yalnız resolver/kapı/bildirim haritasında (başkası effectiveIncomingDocsEnabled çağırır)", gbYabanci.length === 0, gbYabanci.map(yer).join(" | "));
  const gbOlu = Object.keys(gbIzinli).filter((b) => !gbCagri.some((a) => yer(a) === b));
  check("§2g2 §2g beyanlarında ölü satır yok", gbOlu.length === 0, gbOlu.join(" | "));
}

/** `licenseModuleError`in `SETTING_KEYS.X` dışı argümanla MEŞRU çağrıldığı yer — gerekçeli; ölü beyan kırmızı. */
const DOLAYLI_ANAHTARLI_URETICILER: Record<string, string> = {
  "services/system-setting.service.ts#assertModuleWritesLicensed": "yazma tavanı: `MODULE_SETTING_KEY_BY_FLAG` değerleri (hepsi `SETTING_KEYS.*`) üstünde döner",
  "services/production-plan.service.ts#moduleClosed": "ana iş emri aşama kapısı: üç çağıran da `SETTING_KEYS.DEVERE_ENABLED/DOKUMA_ENABLED/PRODUCTION_ENABLED` geçirir",
};

/**
 * LİSANS MODÜLÜ OLMAYAN `MODULE_DISABLED` reddi — bayrağı DB modül ayarı değil, lisansta karşılığı yok;
 * gerekçeli, ölü beyan kırmızı. Yeni satır yalnız `.env`/dış entegrasyon kapısı için açılır.
 */
const LISANS_DISI_KAPILAR: Record<string, string> = {
  "middlewares/destek.middleware.ts#requireSupportDeskEnabled": "Etkili Destek: `.env` (DESTEK_API_URL/KEY) + lisans tesis kimliği; lisans modülü değil",
  "services/destek.service.ts#moduleDisabled": "Etkili Destek servis içi ikinci hat (aynı koşul, `readSupportDeskConfig`)",
};

function tekBicimAyagi(): void {
  console.log("\n§7 — LICENSE_MODULE tek biçim (DB anahtarı) · satır içi kapılar");
  const t = lisansModulTaramasi();
  check("§7a ⭐ \"LICENSE_MODULE\" kodu tek dosyada doğar (module-ceiling)", t.literalDosyalari.join() === path.join("lib", "license", "module-ceiling.ts"), t.literalDosyalari.join(" | "));
  const modulSabiti = (x: string | null): boolean => x !== null && MODULE_SETTING_KEYS.has((SETTING_KEYS as Record<string, string>)[x] ?? "");
  const kural = t.ureticiler.filter((u) => !modulSabiti(u.sabit) && !(u.yer in DOLAYLI_ANAHTARLI_URETICILER));
  check("§7b ⭐ her `licenseModuleError` çağrısı modül DB anahtarıyla (SETTING_KEYS.X)", t.ureticiler.length >= 15 && kural.length === 0, `${t.ureticiler.length} çağrı; kural dışı: ${kural.map((u) => `${u.yer}(${u.argMetni})`).join(" | ")}`);
  for (const [yer, neden] of Object.entries(DOLAYLI_ANAHTARLI_URETICILER)) {
    check(`§7b2 ölü beyan yok: ${yer} (${neden})`, t.ureticiler.some((u) => u.yer === yer && u.sabit === null));
  }
  for (const [yer, neden] of Object.entries(LISANS_DISI_KAPILAR)) {
    check(`§7c2 lisans dışı kapı beyanı ölü değil ve gerçekten lisans sorusuz: ${yer} (${neden})`, t.kapaliSiteleri.some((k) => k.yer === yer && !k.lisansOnde));
  }
  const lisanssiz = t.kapaliSiteleri.filter((k) => !k.lisansOnde && !(k.yer in LISANS_DISI_KAPILAR));
  check("§7c ⭐ her MODULE_DISABLED reddinin önünde lisans sorusu var (lisans kapattıysa LICENSE_MODULE)", t.kapaliSiteleri.length >= 12 && lisanssiz.length === 0, `${t.kapaliSiteleri.length} site; lisanssız: ${lisanssiz.map((k) => k.yer).join(" | ")}`);
  const sabitOf = new Map(okuyucuCiftleri().map((c) => [c.ad, c.sabit] as const));
  const adli = new Set(ADLI_KAPILAR.map(([d, f]) => `${d}#${f}`));
  const satirIci = t.kapaliSiteleri.filter((k) => k.kosulOkuyuculari.length > 0);
  const olculemedi = t.kapaliSiteleri.filter((k) => k.kosulOkuyuculari.length === 0 && !adli.has(k.yer) && k.lisansSabitleri.length === 0 && !(k.yer in LISANS_DISI_KAPILAR));
  check("§7d ÖLÇÜLEMEDİ yok: koşulunda okuyucu görülmeyen red yalnız adlı kapıda (§2f ölçer)", olculemedi.length === 0, olculemedi.map((k) => k.yer).join(" | "));
  const yanlisAnahtar = satirIci.filter((k) => !k.kosulOkuyuculari.some((o) => k.lisansSabitleri.includes(sabitOf.get(o) ?? `?${o}`)));
  check("§7e ⭐ satır içi kapıda lisans anahtarı = koşuldaki okuyucunun anahtarı", satirIci.length >= 6 && yanlisAnahtar.length === 0, `${satirIci.length} satır içi; yanlış: ${yanlisAnahtar.map((k) => `${k.yer} okur=${k.kosulOkuyuculari.join(",")} lisans=${k.lisansSabitleri.join(",")}`).join(" | ")}`);
}

async function tekBicimDavranisi(): Promise<void> {
  console.log("\n§7f — çalışırken: kapalı modülün LICENSE_MODULE yanıtı DB anahtarı taşır");
  lisansKipKur({ zorlama: true, moduller: ["production.enabled"] });
  const kapali = [...MODULE_SETTING_KEYS].filter((k) => k !== "production.enabled");
  const bicimsiz = kapali.filter((k) => (licenseModuleError(k, "x")?.details as { modul?: string } | undefined)?.modul !== k);
  check("§7f1 ⭐ üretici her modülde `modul` = DB anahtarı", kapali.length === MODULE_SETTING_KEYS.size - 1 && bicimsiz.length === 0, bicimsiz.join(","));
  const ayrinti = async (fn: () => Promise<unknown>): Promise<Record<string, unknown> | null> => {
    try {
      await fn();
      return null;
    } catch (e) {
      return ((e as { details?: Record<string, unknown> }).details ?? null);
    }
  };
  const emanet = await ayrinti(() => assertEmanetWritableTx(prisma, randomUUID(), "top"));
  check("§7f2 ⭐ satır içi kapı (emanet sahibi) → LICENSE_MODULE emanet.enabled", emanet?.code === "LICENSE_MODULE" && emanet.modul === "emanet.enabled", JSON.stringify(emanet));
  const dokuma = await ayrinti(() => getWeavingTabletContext());
  check("§7f3 ⭐ satır içi kapı (fason dokuma tableti) → LICENSE_MODULE dokuma.enabled", dokuma?.code === "LICENSE_MODULE" && dokuma.modul === "dokuma.enabled", JSON.stringify(dokuma));
}

/** Maliyet kapısının red ayrıntısı (`details`); geçerse `null`. */
async function maliyetKapisi(): Promise<Record<string, unknown> | null> {
  let hata: unknown;
  await requireMaliyetEnabled({} as Request, {} as Response, ((e?: unknown) => {
    hata = e;
  }) as NextFunction);
  return (hata as { details?: Record<string, unknown> } | undefined)?.details ?? null;
}

/** Gelen belge kapısının red ayrıntısı (`details`); geçerse `null`. */
async function gelenBelgeKapisi(): Promise<Record<string, unknown> | null> {
  let hata: unknown;
  await requireGelenBelgeEnabled({} as Request, {} as Response, ((e?: unknown) => {
    hata = e;
  }) as NextFunction);
  return (hata as { details?: Record<string, unknown> } | undefined)?.details ?? null;
}

async function kapiKodu(): Promise<string | undefined> {
  let hata: unknown;
  await requireFinanceEnabled({} as Request, {} as Response, ((e?: unknown) => {
    hata = e;
  }) as NextFunction);
  return (hata as { details?: { code?: string } } | undefined)?.details?.code;
}

/** Yazan: bekçinin kendi geçici kullanıcısı (`updatedById` FK'si); satır ve kullanıcı teardown'da geri alınır. */
let yazanId = "";

async function yazmaKodu(input: Record<string, unknown>): Promise<string> {
  try {
    await systemSettingService.setFeatureFlags(input, yazanId);
    return "YAZDI";
  } catch (e) {
    return (e as { details?: { code?: string } }).details?.code ?? String(e);
  }
}

async function bayrakYaz(anahtar: string, deger: boolean): Promise<void> {
  await prisma.systemSetting.upsert({ where: { key: anahtar }, create: { key: anahtar, value: deger }, update: { value: deger } });
  invalidateFeatureFlagsCache();
}

async function davranisAyagi(): Promise<void> {
  console.log("\n§3 — DB'ye elle bayrak + geçerli HAK (modül lisansta yok)");
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "ticaret.enabled"] });
  await bayrakYaz(SETTING_KEYS.FINANCE_ENABLED, true);
  check("§3a zemin: ham değer AÇIK", (await readFinanceEnabledRaw()) === true);
  check("§3b ⭐ enforcement okuyucusu KAPALI", (await readFinanceEnabled()) === false);
  check("§3c ⭐ adlı kapı 403 LICENSE_MODULE", (await kapiKodu()) === "LICENSE_MODULE");
  check("§3d lisanstaki modül açık (üretim: satır yok → açık)", (await readProductionEnabled()) === true);
  const ff = (await systemSettingService.getFeatureFlags()).data;
  const kapali = ff.license.kapaliModuller.map((k) => `${k.anahtar}:${k.neden}`);
  check("§3e panel HAM şalteri + lisans bloğunu görür", ff.financeEnabled === true && ff.license.kip === "zorla" && kapali.includes("finance.enabled:LISANSTA_YOK") && !kapali.some((k) => k.startsWith("production")), kapali.join(","));
  check("§3f ⭐ yazma tavanı: lisansta olmayan modül AÇILAMAZ", (await yazmaKodu({ financeEnabled: true })) === "LICENSE_MODULE");
  check("§3g kapatmak serbest", (await yazmaKodu({ financeEnabled: false })) === "YAZDI" && (await readFinanceEnabledRaw()) === false);
  // MAL-0: yeni modülün adlı kapısı da aynı tavandan geçer (açık bayrak + lisansta yok → LICENSE_MODULE).
  await bayrakYaz(SETTING_KEYS.PRODUCTION_ENABLED, true);
  await bayrakYaz(SETTING_KEYS.MALIYET_ENABLED, true);
  const maliyetRed = await maliyetKapisi();
  check("§3i ⭐ maliyet açık + lisansta yok → requireMaliyetEnabled 403 LICENSE_MODULE (maliyet.enabled)", maliyetRed?.code === "LICENSE_MODULE" && maliyetRed.modul === "maliyet.enabled", JSON.stringify(maliyetRed));
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "maliyet.enabled"] });
  check("§3j maliyet lisansta + bayrak açık → kapı geçer", (await maliyetKapisi()) === null);
  await bayrakYaz(SETTING_KEYS.MALIYET_ENABLED, false);
  const maliyetKapali = await maliyetKapisi();
  check("§3k maliyet lisansta ama bayrak kapalı → MODULE_DISABLED (lisans suçlanmaz)", maliyetKapali?.code === "MODULE_DISABLED" && maliyetKapali.modul === "maliyet", JSON.stringify(maliyetKapali));
  // D1: gelen belge (emanete bağımlı) — ön koşul lisans tavanında da ÖNCE ölçülür.
  await bayrakYaz(SETTING_KEYS.EMANET_ENABLED, true);
  await bayrakYaz(SETTING_KEYS.GELEN_BELGE_ENABLED, true);
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "gelenBelge.enabled"] });
  const gbEmanetYok = await gelenBelgeKapisi();
  check("§3l ⭐ gelen belge lisansta ama emanet lisansta yok → 403 LICENSE_MODULE (emanet.enabled) — ön koşul önce", gbEmanetYok?.code === "LICENSE_MODULE" && gbEmanetYok.modul === "emanet.enabled", JSON.stringify(gbEmanetYok));
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "emanet.enabled"] });
  const gbRed = await gelenBelgeKapisi();
  check("§3m ⭐ gelen belge açık + lisansta yok → requireGelenBelgeEnabled 403 LICENSE_MODULE (gelenBelge.enabled)", gbRed?.code === "LICENSE_MODULE" && gbRed.modul === "gelenBelge.enabled", JSON.stringify(gbRed));
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "emanet.enabled", "gelenBelge.enabled"] });
  check("§3n gelen belge + emanet lisansta, bayraklar açık → kapı geçer", (await gelenBelgeKapisi()) === null);
  await bayrakYaz(SETTING_KEYS.GELEN_BELGE_ENABLED, false);
  const gbKapali = await gelenBelgeKapisi();
  check("§3o gelen belge lisansta ama bayrak kapalı → MODULE_DISABLED (lisans suçlanmaz)", gbKapali?.code === "MODULE_DISABLED" && gbKapali.modul === "gelenBelge", JSON.stringify(gbKapali));
  await bayrakYaz(SETTING_KEYS.EMANET_ENABLED, false);
  lisansKipKur({ zorlama: true });
  check("§3h lisanstaki modül kapalıysa kod MODULE_DISABLED (lisans suçlanmaz)", (await kapiKodu()) === "MODULE_DISABLED");

  console.log("\n§4 — belirsizlik (ölçülemedi) HAK tavanını KALDIRMAZ (G12 §3.1-2); üretim her hâlde açık");
  await bayrakYaz(SETTING_KEYS.FINANCE_ENABLED, true);
  lisansKipKur({ zorlama: true, moduller: ["production.enabled"], parmakIziOlculdu: false });
  check("§4 ⭐ ÖLÇÜLEMEDİ'de HAK tavanı SÜRER: lisansta olmayan finans KAPALI, kapı 403 LICENSE_MODULE", (await readFinanceEnabled()) === false && (await kapiKodu()) === "LICENSE_MODULE");
  lisansKipKur({ zorlama: true, moduller: ["finance.enabled"], parmakIziOlculdu: false });
  check("§4b ⭐ üretim çekirdek modüldür: HAK'ta olmasa da ÖLÇÜLEMEDİ'de de AÇIK", (await readProductionEnabled()) === true);
  await bayrakYaz(SETTING_KEYS.IPLIK_ENABLED, true);
  await bayrakYaz(SETTING_KEYS.TICARET_ENABLED, true);
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "iplik.enabled"] });
  const yalniz = await readIplikEnabled();
  lisansKipKur({ zorlama: true, moduller: ["production.enabled", "iplik.enabled", "ticaret.enabled"] });
  check("§4c ⭐ bağımlılık TAVANDA: iplik lisansta ama ön koşulu ticaret değil → iplik okuyucusu KAPALI; ikisi lisansta → açık", yalniz === false && (await readIplikEnabled()) === true, `yalnız iplik=${yalniz}`);

  console.log("\n§5 — K2 dondurması ek sürede ve belirsizlikte kalıcı");
  await bayrakYaz(SETTING_KEYS.TICARET_ENABLED, true);
  const { snap } = lisansKipKur({ zorlama: true, kiraBitti: true, kademe: "K2", donmus: ["finance.enabled"], moduller: ["production.enabled", "finance.enabled"] });
  check("§5a zemin: kademe EK_SURE", snap.state.uygulananKademe === "EK_SURE", snap.state.uygulananKademe);
  check("§5b ⭐ dondurulan modül ek sürede KAPALI (DONDURULDU)", (await readFinanceEnabled()) === false && (await kapiKodu()) === "LICENSE_MODULE");
  check("§5c ⭐ HAK tavanı ek sürede SÜRER (ticaret lisansta yok)", (await readTicaretEnabled()) === false);
  lisansKipKur({ zorlama: true, kiraBitti: true, kademe: "K2", donmus: ["finance.enabled"], parmakIziOlculdu: false });
  check("§5d ⭐ dondurma belirsizlikte de kalıcı", (await readFinanceEnabled()) === false);

  console.log("\n§6 — gözlem: ham değer + sayaç");
  lisansKipKur({ zorlama: false, kademe: "K2", donmus: ["finance.enabled"] });
  resetObservationCounters();
  check("§6a ⭐ gözlemde ham değer (sıfır fark)", (await readFinanceEnabled()) === true && (await kapiKodu()) === undefined);
  check("§6b 'reddederdim' sayacı arttı", peekObservationCounters().reddedilecekModul >= 1);
  check("§6c gözlemde panel lisans bloğu boş", (await systemSettingService.getFeatureFlags()).data.license.kapaliModuller.length === 0);
}

async function main(): Promise<void> {
  console.log("=== Lisans modül tavanı ===");
  // Audit bellekte yutulur (gerçek imzayla atanır — tip kapısı menzilde kalır).
  AuditService.log = async () => undefined;
  AuditService.logEvent = async () => undefined;
  statikAyak();
  tekBicimAyagi();
  const izlenen = [SETTING_KEYS.FINANCE_ENABLED, SETTING_KEYS.TICARET_ENABLED, SETTING_KEYS.IPLIK_ENABLED, SETTING_KEYS.PRODUCTION_ENABLED, SETTING_KEYS.MALIYET_ENABLED, SETTING_KEYS.EMANET_ENABLED, SETTING_KEYS.GELEN_BELGE_ENABLED];
  const once = await prisma.systemSetting.findMany({ where: { key: { in: izlenen } } });
  const yazan = await prisma.user.create({
    data: { username: `TEST-lisans-tavan-${Date.now()}`, passwordHash: await AuthService.hashPassword("Deneme-12345"), fullName: "TEST Lisans Tavanı" },
    select: { id: true },
  });
  yazanId = yazan.id;
  try {
    await davranisAyagi();
    await tekBicimDavranisi();
  } finally {
    await temizleBayraklar(izlenen, once);
    await prisma.user.deleteMany({ where: { id: yazan.id } });
    temizleLisansKipDizini();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
}

type AyarSatiri = { key: string; value: unknown; description: string | null; updatedById: string | null };

/** Satırı yazımdan önceki hâline döndürür (yazan kullanıcı dahil — geçici kullanıcı ardından silinir). */
async function temizleBayraklar(anahtarlar: string[], once: AyarSatiri[]): Promise<void> {
  for (const k of anahtarlar) {
    const eski = once.find((r) => r.key === k);
    if (eski) {
      await prisma.systemSetting.update({
        where: { key: k },
        data: { value: eski.value as never, description: eski.description, updatedById: eski.updatedById },
      });
    } else await prisma.systemSetting.deleteMany({ where: { key: k } });
  }
  invalidateFeatureFlagsCache();
}

main()
  .catch((e) => {
    console.error(e);
    fail++;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exitCode ||= fail > 0 ? 1 : 0;
  });
