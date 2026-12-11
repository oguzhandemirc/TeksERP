// =============================================================================
// BEKÇİ — EKRAN YOLU: backend mesajındaki menü yolu panelin menüsünde VAR mı (DB'siz)
// =============================================================================
// Kullanıcıya dönen "şu ekrandan yapın" cümleleri tek kaynaktan (`src/constants/panel-ekran-yolu.ts`,
// ayar ekranları `panel-ayar-yolu.ts` → `test_ayar_yol_tarifi`) gelir. Doğduğu gün 14 cümle elle
// yazılmıştı; 7'si panelde olmayan yolu gösteriyordu ("Sistem → Kalite Sınıfları", "Kalite → Hata
// Tipleri", "Sistem → Raporlar", "Tanımlar → Cihaz Kaydı", "Makine Donanımı", "Envanter", "Etiketler →
// Atamalar") (arşiv 2026-10-13).
//   §1 panel menü kaynakları okunur (AST): `nav-config` sol menü + hub karoları (Tanımlar · Maliyet ·
//      Muhasebe · Yetkilendirme · Sistem · …); T5 (2026-11-11) Operasyon karoları `group` alanıyla dört
//      menü köküne (Satış · Üretim · Depo · Sevkiyat) bölünür, Satış'a Maliyet'ten Teklifler eklenir
//      (`sections.ts` aynası); `TERIM.x.y` başlıkları backend TERIM'iyle çözülür (`test_terim_eski_ad`)
//   §2 `PANEL_EKRAN` her girişi: menü sol menüde, karo o menünün hub'ında, alt etiket beyanlı
//      panel dosyasında; `ALT_KAYNAK` ile tablo birebir
//   §3 backend `src/` dizgelerinde (yorum değil) elle yazılmış menü yolu YOK — beyanlı istisna hariç
//   §4 her istisna satırı hâlâ bir dizgeyle eşleşiyor (ölü muaf birikmez)
//   §5 sondalar (dosyada yaşar)
// NEGATİF SONDA (B, bu commit): tabloda "Hata Tipleri" → "Hata Tipi" → §2a ❌; warehouse.helper'a
// elle "Tanımlar → Depolar'dan" geri yazıldı → §3a ❌.
// =============================================================================
import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import { PANEL_EKRAN, YOL_AYRACI, ekranYolu, type PanelEkran } from "../src/constants/panel-ekran-yolu";
import { IS_EMRI_UST, TERIM, TERIM_AD } from "../src/constants/terim";
import { hubKaroDosyalari } from "./lib/panel-karo-dosyalari";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const KOK = path.join(__dirname, "..");
const SRC = path.join(KOK, "src");
const PANEL_SRC = path.join(KOK, "..", "Electron", "src");
const NAV = "components/layout/nav-config.ts";
/** Sol menü satırının `to`su → o hub'ın klasörü (karo dosyaları `scripts/lib/panel-karo-dosyalari.ts`ten; UX-2 bölünmesi). */
const HUB: Record<string, string> = {
  "/definitions": "Definitions",
  "/cost": "Cost",
  "/finance": "Finance",
  "/access": "Access",
  "/system": "System",
  "/quality": "Quality",
  "/documents": "Documents",
};
/** T5 menü kökü → Operasyon karo `group` değeri (`nav-config` `section`, `sections.ts` `sectionTiles`). */
const BOLUM: Record<string, string> = { "/sales": "planning", "/production": "production", "/warehouse": "warehouse", "/shipping": "shipping" };
/** Maliyet karolarından Satış bölümüne giden anahtarlar (`sections.ts` `SALES_COST_TILE_KEYS`); Maliyet hub'ı bunları çizmez. */
const SATIS_MALIYET_KAROLARI = ["quotes"];
/** Karo içi alt etiketin (sekme/bölüm/düğme) paneldeki yeri. */
const ALT_KAYNAK: Partial<Record<PanelEkran, string>> = {
  etiketDuzenleri: "pages/Labels/tabs-config.ts",
  etiketAtamalari: "pages/Labels/tabs-config.ts",
  kisaKimlikler: "pages/Access/Users/AccessUsersPage.tsx",
  raporGorunurlugu: "pages/System/ModuleProfile/ModuleProfilePage.tsx",
};
const TABLOLAR = ["constants/panel-ekran-yolu.ts", "constants/panel-ayar-yolu.ts"];
/** Menü yolu GİBİ görünen ama menü yolu olmayan (ya da kökü tablodan gelen) dizgeler — dosya + parça + neden. */
const ISTISNA: ReadonlyArray<{ dosya: string; parca: string; neden: string }> = [
  { dosya: "constants/report-catalog.ts", parca: "Sipariş → Teslim Süresi", neden: "rapor başlığı (süre aralığı), menü yolu değil" },
  { dosya: "constants/audit-tablo-etiketleri.ts", parca: "Top → Çuval Atama", neden: "audit modül adı (atama yönü), menü yolu değil — B2 sözlük taşıması" },
  { dosya: "constants/audit-tablo-etiketleri.ts", parca: "Kartela → Çuval", neden: "audit modül adı (atama yönü), menü yolu değil" },
  { dosya: "constants/audit-tablo-etiketleri.ts", parca: "Çuval → Sevkiyat", neden: "audit modül adı (atama yönü), menü yolu değil" },
  { dosya: "services/helpers/targetable-property.helper.ts", parca: "Kat → Tambur, Gramaj → Kurşun", neden: "özellik → istasyon eşlemesi örneği" },
  { dosya: "services/import/adapters/station.adapter.ts", parca: "Hayır → KK1", neden: "içe aktarım sütun yardımı (değer → anlam)" },
  { dosya: "services/subcontractor/receipt-cancel.ts", parca: "Partiler → Birleştir", neden: "karo içi gezinme; kökü `ekranYolu(\"terbiyeIsEmirleri\")`" },
  { dosya: "constants/permission-catalog.ts", parca: "Sistem → ", neden: "izin açıklaması (izin kataloğu ekranında kısa ekran adı); ayrı tur" },
  { dosya: "constants/permission-catalog.ts", parca: "Özellik Anahtarları → ", neden: "izin açıklaması; ayrı tur" },
  { dosya: "constants/permission-catalog.ts", parca: "Baskı & Cihazlar → ", neden: "izin açıklaması; ayrı tur" },
  { dosya: "constants/permission-catalog.ts", parca: "Şirket & Güvenlik → ", neden: "izin açıklaması; ayrı tur" },
];

function kaynak(rel: string): ts.SourceFile {
  const tam = path.join(PANEL_SRC, rel);
  return ts.createSourceFile(rel, fs.readFileSync(tam, "utf8"), ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** `TERIM.a.b` · `TERIM_AD.a` · `IS_EMRI_UST.a.b` (tek iş emri üst adı) → değer; çözülemezse null. */
function terimCoz(e: ts.Expression): string | null {
  const zincir: string[] = [];
  let n: ts.Expression = e;
  while (ts.isPropertyAccessExpression(n)) { zincir.unshift(n.name.text); n = n.expression; }
  const kokler: Record<string, unknown> = { TERIM, TERIM_AD, IS_EMRI_UST };
  if (!ts.isIdentifier(n) || !(n.text in kokler)) return null;
  let v: unknown = kokler[n.text];
  for (const k of zincir) v = (v as Record<string, unknown> | undefined)?.[k];
  return typeof v === "string" ? v : null;
}
/** Başlık ifadesi: düz dizge · `TERIM.x.y` · `${TERIM.x.y} Şablonları`. */
function metinCoz(e: ts.Expression): string | null {
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return terimCoz(e);
  if (ts.isTemplateExpression(e)) {
    let s = e.head.text;
    for (const sp of e.templateSpans) {
      const v = terimCoz(sp.expression);
      if (v === null) return null;
      s += v + sp.literal.text;
    }
    return s;
  }
  return null;
}
function prop(o: ts.ObjectLiteralExpression, ad: string): ts.Expression | null {
  for (const p of o.properties) {
    if (ts.isPropertyAssignment(p) && p.name.getText() === ad) return p.initializer;
    // Terim-rejimli başlık getter'dır: `get title() { return TERIM.x.y; }` → dönüş ifadesi.
    if (ts.isGetAccessorDeclaration(p) && p.name.getText() === ad) {
      const ilk = p.body?.statements[0];
      if (p.body?.statements.length === 1 && ilk && ts.isReturnStatement(ilk) && ilk.expression) return ilk.expression;
    }
  }
  return null;
}
interface Karo { title: string; key: string | null; group: string | null }
/** `export const <ad>Tiles = [ {…}, … ]` öğeleri (başlık çözülemezse "?"); birleşim dizileri (`...x`) öğe değildir. */
function karolar(sf: ts.SourceFile): Karo[] {
  const out: Karo[] = [];
  const duz = (o: ts.ObjectLiteralExpression, ad: string): string | null => {
    const v = prop(o, ad);
    return v && ts.isStringLiteral(v) ? v.text : null;
  };
  const visit = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text.endsWith("Tiles") && n.initializer && ts.isArrayLiteralExpression(n.initializer)) {
      for (const el of n.initializer.elements) {
        if (!ts.isObjectLiteralExpression(el)) continue;
        const v = prop(el, "title");
        out.push({ title: v ? metinCoz(v) ?? "?" : "?", key: duz(el, "key"), group: duz(el, "group") });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const hubKarolari = (hub: string): Karo[] => hubKaroDosyalari(PANEL_SRC, hub).flatMap((f) => karolar(kaynak(f)));
/** Menü kökünün karoları: klasik hub ya da T5 bölümü (Operasyon karoları `group`a göre + Satış'a Teklifler). */
function menuKarolari(to: string): Karo[] | null {
  const bolum = BOLUM[to];
  if (bolum) {
    const own = hubKarolari("Operations").filter((k) => k.group === bolum);
    return bolum === "planning" ? [...own, ...hubKarolari("Cost").filter((k) => k.key !== null && SATIS_MALIYET_KAROLARI.includes(k.key))] : own;
  }
  const hub = HUB[to];
  if (!hub) return null;
  const tum = hubKarolari(hub);
  return hub === "Cost" ? tum.filter((k) => k.key === null || !SATIS_MALIYET_KAROLARI.includes(k.key)) : tum;
}

interface Menu { label: string; to: string }
function solMenu(): Menu[] {
  const out: Menu[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isObjectLiteralExpression(n)) {
      const l = prop(n, "label");
      const t = prop(n, "to");
      const lv = l ? metinCoz(l) : null;
      if (lv !== null && t && ts.isStringLiteral(t)) out.push({ label: lv, to: t.text });
    }
    ts.forEachChild(n, visit);
  };
  visit(kaynak(NAV));
  return out;
}
/** Dosyada dizge ya da JSX metni olarak geçen bütün etiketler (kırpılmış). */
function dosyaEtiketleri(rel: string): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.add(n.text.trim());
    if (ts.isJsxText(n)) out.add(n.text.trim());
    ts.forEachChild(n, visit);
  };
  visit(kaynak(rel));
  return out;
}

interface PanelMenusu { menu: Map<string, string[]>; okunamayan: string[] }
function paneliOku(): PanelMenusu {
  const menu = new Map<string, string[]>();
  const okunamayan: string[] = [];
  for (const m of solMenu()) {
    const k = menuKarolari(m.to);
    if (!k) continue;
    const basliklar = k.map((x) => x.title);
    basliklar.forEach((b, i) => { if (b === "?") okunamayan.push(`${m.label}#${i}`); });
    menu.set(m.label, basliklar);
  }
  return { menu, okunamayan };
}

type Giris = { menu: string; karo: string; alt?: string };
function girisFarklari(p: PanelMenusu, tablo: Record<string, Giris>, alt: Record<string, string | undefined>, etiket: (rel: string) => Set<string>): string[] {
  return Object.entries(tablo).flatMap(([k, e]) => {
    const karolar = p.menu.get(e.menu);
    if (!karolar) return [`${k}: sol menüde "${e.menu}" hub'ı yok`];
    if (!karolar.includes(e.karo)) return [`${k}: "${e.menu}" hub'ında "${e.karo}" karosu yok`];
    if (e.alt === undefined) return alt[k] ? [`${k}: ALT_KAYNAK var ama tabloda alt yok`] : [];
    const dosya = alt[k];
    if (!dosya) return [`${k}: alt "${e.alt}" için ALT_KAYNAK beyanı yok`];
    return etiket(dosya).has(e.alt) ? [] : [`${k}: "${e.alt}" ${dosya} içinde yok`];
  });
}

// UX-2 (2026-10-26): + Kalite Güvence · Belgeler; "Muhasebe" → "Ön Muhasebe"; "Bildirimler" satırı kalktı.
// T5 (2026-11-11): "Operasyon" → Satış · Üretim · Depo · Sevkiyat; "Maliyet & Teklif" → "Maliyet".
const KOK_MENU = ["Anasayfa", "Satış", "Üretim", "Depo", "Sevkiyat", "Kalite Güvence", "Maliyet", "Ön Muhasebe", "Raporlar", "Tanımlar", "Belgeler", "Yetkilendirme", "Sistem"];
function desenler(kokler: readonly string[]): RegExp[] {
  return [
    new RegExp(`(^|[^\\p{L}])(${kokler.join("|")})\\s*[→›>]\\s*\\S`, "u"),
    /(^|[^\p{L}])\p{Lu}\p{Ll}+\s*[→›]\s*[\p{Lu}"]/u,
    /(^|[^\p{L}])\p{Lu}\p{Ll}+ > \p{Lu}/u,
  ];
}
let DESEN = desenler(KOK_MENU);
interface Bulgu { dosya: string; satir: number; metin: string }
function elleYollar(src: string, ad: string): Bulgu[] {
  const sf = ts.createSourceFile(ad, src, ts.ScriptTarget.Latest, true);
  const out: Bulgu[] = [];
  const visit = (n: ts.Node): void => {
    let metin: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) metin = n.text;
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) metin = n.text;
    if (metin !== null && DESEN.some((d) => d.test(metin))) out.push({ dosya: ad, satir: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, metin });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const muafMi = (b: Bulgu): boolean => ISTISNA.some((i) => i.dosya === b.dosya && b.metin.includes(i.parca));

function tsDosyalari(dizin: string): string[] {
  return fs.readdirSync(dizin, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dizin, e.name);
    return e.isDirectory() ? tsDosyalari(p) : e.name.endsWith(".ts") ? [p] : [];
  });
}

function main(): void {
  console.log("\n=== Ekran yolu — backend mesajındaki menü yolu panelin menüsünde ===\n");
  const p = paneliOku();
  const karoSayisi = [...p.menu.values()].reduce((n, k) => n + k.length, 0);
  check("§1a panel menüsü okundu (körlük zemini: 11 kök, ≥ 90 karo)", p.menu.size === 11 && karoSayisi >= 90,
    `${[...p.menu.entries()].map(([m, k]) => `${m}:${k.length}`).join(" · ")}`);
  check("§1b her karo başlığı çözüldü (düz dizge / TERIM)", p.okunamayan.length === 0, p.okunamayan.join(" · "));
  check("§1c sol menü kökleri bekçinin bildiği kümede", solMenu().every((m) => KOK_MENU.includes(m.label)),
    solMenu().map((m) => m.label).filter((l) => !KOK_MENU.includes(l)).join(" · "));
  DESEN = desenler([...new Set([...KOK_MENU, ...solMenu().map((m) => m.label)])]);

  const fark = girisFarklari(p, PANEL_EKRAN, ALT_KAYNAK, dosyaEtiketleri);
  check("§2a `PANEL_EKRAN` her yolu panelde var (menü → karo → alt)", fark.length === 0, fark.join(" · "));
  check("§2b `ekranYolu` tek ayraçla biçimler", ekranYolu("etiketAtamalari") === ["Belgeler", "Etiketler", "Etiket Atamaları"].join(YOL_AYRACI) && YOL_AYRACI === " → ");

  const tumKaynak = tsDosyalari(SRC).filter((f) => !f.endsWith("panel-ekran-yolu.ts")).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const kullanilmayan = Object.keys(PANEL_EKRAN).filter((k) => !tumKaynak.includes(`ekranYolu("${k}")`));
  check("§2c tablodaki her ekran en az bir mesajda kullanılıyor (ölü ayna satırı yok)", kullanilmayan.length === 0, kullanilmayan.join(" · "));

  const dosyalar = tsDosyalari(SRC).map((f) => path.relative(SRC, f).split(path.sep).join("/"));
  const bulgular = dosyalar.filter((rel) => !TABLOLAR.includes(rel)).flatMap((rel) => elleYollar(fs.readFileSync(path.join(SRC, rel), "utf8"), rel));
  const elle = bulgular.filter((b) => !muafMi(b));
  check("§3a backend dizgelerinde elle yazılmış menü yolu YOK (yol `panel-ekran-yolu`ndan gelir)", elle.length === 0,
    elle.map((b) => `${b.dosya}:${b.satir} "${b.metin.slice(0, 70)}"`).join(" · "));
  check("§3b körlük zemini: taranan dosya ≥ 300", dosyalar.length >= 300, String(dosyalar.length));
  const olu = ISTISNA.filter((i) => !bulgular.some((b) => b.dosya === i.dosya && b.metin.includes(i.parca)));
  check("§4a her istisna satırı hâlâ bir dizgeyle eşleşiyor", olu.length === 0, olu.map((i) => `${i.dosya} "${i.parca}"`).join(" · "));

  check("§5a sonda: elle yol yakalanır (kök menü, eski '>' biçimi, uydurma kök, şablon parçası)",
    elleYollar(`const a = "Tanımlar → Depolar'dan açın";`, "s.ts").length === 1
      && elleYollar("const a = `x ${b} Muhasebe > Faturalar`;", "s.ts").length === 1
      && elleYollar(`const a = "Kalite → Hata Tipleri'nden";`, "s.ts").length === 1
      && elleYollar("const a = `${b} — Makine Donanımı → Yazıcı IP`;", "s.ts").length === 1);
  check("§5b sonda: yorum, durum geçişi ve ayraçsız metin yakalanmaz",
    elleYollar(`// Tanımlar → Depolar\nconst a = "OFF → SHADOW"; const b = "x > 0"; const c = "Tanımlar ekranı";`, "s.ts").length === 0);
  const sahte = (e: Giris): number => girisFarklari(p, { x: e }, { x: e.alt ? "pages/Labels/tabs-config.ts" : undefined }, dosyaEtiketleri).length;
  check("§5c sonda: uydurma menü, kaymış karo ve olmayan alt etiket yakalanır",
    sahte({ menu: "Kalite", karo: "Hata Tipleri" }) === 1 && sahte({ menu: "Sistem", karo: "Kalite Sınıfları" }) === 1
      && sahte({ menu: "Belgeler", karo: "Etiketler", alt: "Atamalar" }) === 1 && sahte({ menu: "Belgeler", karo: "Etiketler", alt: "Etiket Atamaları" }) === 0);
}

try {
  main();
} catch (err) {
  fail++;
  console.error("❌ Bekçi hata ile durdu:", err);
}
console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
process.exitCode = fail > 0 ? 1 : 0;
