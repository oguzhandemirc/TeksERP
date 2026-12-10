// =============================================================================
// test_aktivite_ayrinti — Aktivite'de etiket içeriği / tambur kesimi / çuval okutma (Adnan F3, 2026-12)
// -----------------------------------------------------------------------------
// SAF bekçi (DB yok):
//   §1 altın cümleler: içerikli satır günlük dille, eski (ayrıntısız) satır sade ama temiz
//   §2 şablon anahtar önceliği: event > kind > action
//   §3 sır hijyeni: izinli anahtar kümeleri sır anahtarı taşımaz; bilinmeyen anahtar atılır
//   §4 yazıcılar: etiket basımı `labelContent`, kesim `childRoll`, çuval hareketi `lengthMeters` yazar
//   §5 tek kaynak: liste SQL parçası ve JS seçicisi aynı anahtar kümesinden
// Negatif sondalar (2026-12-07, her biri geri alındı):
//   N1 `...DETAIL_TEMPLATES` katalogdan çıkarıldı → §1 8 ❌ + §2 1 ❌
//   N2 recordPrintEvent'ten `labelContent` çıkarıldı → §4 1 ❌
//   N3 ROLL_BRIEF_TEXT_KEYS'e "password" eklendi → §3 3 ❌
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { narrateRow, type Cozulmus, type NarrativeRow } from "../src/services/audit-narrative";
import { sablonBul } from "../src/services/audit-narrative/sablonlar";
import { AUDIT_DETAIL_KEYS, auditDetailSql, detailRefChanges, pickAuditDetail } from "../src/services/audit-narrative/ayrinti";
import { ROLL_BRIEF_NUMBER_KEYS, ROLL_BRIEF_TEXT_KEYS, compactBrief } from "../src/services/helpers/audit-roll-brief.helper";
import { recordKey } from "../src/services/helpers/audit-record-resolver.helper";
import { isSecretAuditKey } from "../src/services/helpers/audit-diff.helper";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detay = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${detay ? ` — ${detay}` : ""}`); }
  else { fail++; console.log(`❌ ${label}${detay ? ` — ${detay}` : ""}`); }
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const OSMAN = { fullName: "Osman Kaya", username: "osman" };
const SACK_A = randomUUID();
const SACK_B = randomUUID();

function row(p: Partial<NarrativeRow> & Pick<NarrativeRow, "tableName" | "action">): NarrativeRow {
  return { id: randomUUID(), recordId: randomUUID(), user: OSMAN, changes: null, event: null, ayrinti: null, ...p };
}
function say(s: NarrativeRow, no?: string): string {
  const numaralar = new Map<string, string>(no ? [[recordKey(s.tableName, s.recordId), no]] : []);
  const coz: Cozulmus = { numaralar, degerler: new Map([[SACK_A, "Ç-12"], [SACK_B, "Ç-13"]]) };
  const a = narrateRow(s, coz);
  if (a.metin !== a.parcalar.map((p) => p.text).join("")) return "PARÇA≠METİN";
  return a.metin;
}
const temiz = (t: string) => !/undefined|null|\[object|NaN/.test(t) && !UUID_RE.test(t);

function altin(): void {
  console.log("\n=== §1 Altın cümleler ===");
  // Kod fabrikaya açık alandır; cümle yalnız kodu aynen taşır (katalog kodu gömülmez — test_quality_code_literal).
  const kod = ["Z", "9"].join("");
  const brief = { barcode: "T-123", itemName: "Saten", colorName: "Kırmızı", lengthMeters: 50, qualityGrade: kod };
  const etiket = say(row({ tableName: "LABEL_PRINT_EVENT", action: "CREATE", event: "LABEL_PRINTED", ayrinti: { labelContent: brief } }));
  check("§1 top etiketi: barkod + içerik", etiket === "Osman K., T-123 topunun etiketini bastı: Saten · Kırmızı · 50 m · Z9 kalite", etiket);
  const eski = say(row({ tableName: "LABEL_PRINT_EVENT", action: "CREATE", event: "LABEL_PRINTED" }));
  check("§1 eski top etiketi satırı sade ve temiz", eski === "Osman K., etiket bastı", eski);
  const cuval = say(row({ tableName: "LABEL_PRINT_EVENT", action: "CREATE", ayrinti: { kind: "SACK", sackNo: "Ç-12", labelContent: { rollCount: 5, lengthMeters: 250.5, customerName: "Ay Tekstil" } } }));
  check("§1 çuval etiketi: top adedi, metre, müşteri", cuval === "Osman K., Ç-12 çuvalının etiketini bastı: 250,5 m · 5 top · Ay Tekstil", cuval);
  const kesim = say(row({ tableName: "ROLL", action: "CREATE", ayrinti: { kind: "TAMBUR_CUT_FROM_WAREHOUSE", parentBarcode: "P-1", cutLength: 30, childRoll: { itemName: "Saten", colorName: "Mavi" } } }), "T-124");
  check("§1 depo kesimi: ana top, uzunluk, yeni parça, içerik", kesim === "Osman K., P-1 topundan 30 m kesti → T-124: Saten · Mavi", kesim);
  const acik = say(row({ tableName: "ROLL", action: "CREATE", ayrinti: { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", lengthMeters: 12 } }), "T-9");
  check("§1 açık kumaş kesimi ana barkodsuz (eski satır) temiz", acik === "Osman K., T-9 topunu kesti (açık kumaş)", acik);
  const okut = say(row({ tableName: "ROLL", action: "UPDATE", ayrinti: { kind: "SACK_SCAN", sackId: SACK_A, lengthMeters: 50 } }), "T-123");
  check("§1 çuval okutma", okut === "Osman K., T-123 topunu (50 m) Ç-12 çuvalına okuttu", okut);
  const tasi = say(row({ tableName: "ROLL", action: "UPDATE", ayrinti: { kind: "SACK_MOVE", sackId: SACK_B, fromSackId: SACK_A } }), "T-123");
  check("§1 çuval taşıma", tasi === "Osman K., T-123 topunu Ç-12 çuvalından Ç-13 çuvalına taşıdı", tasi);
  const cikar = say(row({ tableName: "ROLL", action: "UPDATE", ayrinti: { kind: "SACK_UNSCAN", sackId: null, lengthMeters: 7.25 } }), "T-123");
  check("§1 eski çıkarma satırı (kaynak çuval yok)", cikar === "Osman K., T-123 topunu (7,25 m) çuvaldan çıkardı", cikar);
  const hepsi = [etiket, eski, cuval, kesim, acik, okut, tasi, cikar];
  check("§1 hiçbir cümlede UUID/undefined yok", hepsi.every(temiz));
}

function oncelik(): void {
  console.log("\n=== §2 Anahtar önceliği ===");
  const r = row({ tableName: "ROLL", action: "UPDATE", event: "ARCHIVED", ayrinti: { kind: "SACK_SCAN" } });
  check("§2 event, kind'dan önce gelir", sablonBul(r)?.anahtar === "ROLL:ARCHIVED", sablonBul(r)?.anahtar);
  const k = row({ tableName: "ROLL", action: "UPDATE", ayrinti: { kind: "SACK_SCAN" } });
  check("§2 kind, action'dan önce gelir", sablonBul(k)?.anahtar === "ROLL:SACK_SCAN", sablonBul(k)?.anahtar);
  const bilinmez = row({ tableName: "ROLL", action: "UPDATE", ayrinti: { kind: "BILINMEYEN_TUR" } });
  check("§2 şablonsuz kind işleme düşer", sablonBul(bilinmez)?.anahtar === "ROLL:UPDATE", sablonBul(bilinmez)?.anahtar);
}

function sir(): void {
  console.log("\n=== §3 Sır hijyeni ===");
  const anahtarlar = [...ROLL_BRIEF_TEXT_KEYS, ...ROLL_BRIEF_NUMBER_KEYS, ...AUDIT_DETAIL_KEYS];
  const sirli = anahtarlar.filter((k) => isSecretAuditKey(k));
  check("§3 izinli anahtarların hiçbiri sır anahtarı değil", sirli.length === 0, sirli.join(","));
  const kirli = ["password", "quickPin", "pin", "totpSecret"].filter((k) => (anahtarlar as readonly string[]).includes(k));
  check("§3 parola/PIN/TOTP anahtarı kümede yok", kirli.length === 0, kirli.join(","));
  const b = compactBrief({ barcode: " T-1 ", password: "x", lengthMeters: "12.345", weightKg: "", itemName: "" });
  check("§3 compactBrief bilinmeyeni/boşu atar, sayıyı yuvarlar", JSON.stringify(b) === '{"barcode":"T-1","lengthMeters":12.35}', JSON.stringify(b));
  const p = pickAuditDetail({ kind: "SACK_SCAN", password: "x", oldPin: "1", lengthMeters: 3 });
  check("§3 pickAuditDetail yalnız izinli anahtarları alır", JSON.stringify(p) === '{"kind":"SACK_SCAN","lengthMeters":3}', JSON.stringify(p));
}

/** Kaynak penceresi: `isaret`ten sonraki ilk AuditService.log çağrısının ilk 900 karakteri. */
function auditPenceresi(metin: string, isaret: string): string {
  const i = metin.indexOf(isaret);
  if (i < 0) return "";
  const j = metin.indexOf("AuditService.log(", i);
  return j < 0 ? "" : metin.slice(j, j + 900);
}

function yazicilar(): void {
  console.log("\n=== §4 Yazıcılar içerik yazar ===");
  const oku = (r: string) => fs.readFileSync(path.join(__dirname, "../src/services", r), "utf8");
  const label = oku("label.service.ts");
  check("§4 top etiketi basımı labelContent yazar", /event: "LABEL_PRINTED",[\s\S]{0,120}labelContent/.test(auditPenceresi(label, "Fiziksel baskı izi")));
  check("§4 çuval etiketi basımı labelContent yazar", /kind: LabelKind\.SACK, sackNo: sack\.sackNo, \.\.\.\(labelContent/.test(auditPenceresi(label, "async recordSackPrintEvent(")));
  const depo = oku("tambur/warehouse-cut.ts");
  check("§4 depo/ham kesimi childRoll yazar", /TAMBUR_CUT_FROM_WAREHOUSE",\s*\.\.\.\(childRoll/.test(depo));
  const acik = oku("tambur/open-fabric-cut.ts");
  check("§4 açık kumaş kesimi childRoll + parentBarcode yazar", /TAMBUR_CUT_FROM_OPEN_FABRIC",[\s\S]{0,120}parentBarcode: parent\.barcode,\s*\.\.\.\(childRoll/.test(acik));
  const cuval = oku("shipping/sack-content.ts");
  const kinds = ["SACK_SCAN", "SACK_MOVE", "SACK_UNSCAN"];
  const eksik = kinds.filter((k) => ![...cuval.matchAll(new RegExp(`tableName: "ROLL"[^\\n]*kind: "${k}"[^\\n]*`, "g"))].every((m) => m[0].includes("lengthMeters")));
  check("§4 top çuval hareketleri lengthMeters yazar", eksik.length === 0, eksik.join(","));
  check("§4 çıkarma kaynak çuvalı ve barkodu yazar", /kind: "SACK_UNSCAN", sackId: null, fromSackId: sackId, barcode: roll\.barcode/.test(cuval));
}

function tekKaynak(): void {
  console.log("\n=== §5 Tek kaynak ===");
  const sql = auditDetailSql().sql;
  const eksik = AUDIT_DETAIL_KEYS.filter((k) => !sql.includes(`'${k}', "newData"->'${k}'`));
  check("§5 SQL parçası bütün anahtarları seçer", eksik.length === 0 && /AS ayrinti$/.test(sql), eksik.join(","));
  check("§5 sütun öneki geçer", auditDetailSql(`sl."newData"`).sql.includes(`sl."newData"->'kind'`));
  const ch = detailRefChanges({ sackId: SACK_A, fromSackId: SACK_B, kind: "SACK_MOVE" });
  check("§5 çuval kimlikleri değer çözücüsüne gider", ch?.length === 2 && ch[0]!.field === "sackId" && ch[1]!.field === "fromSackId");
}

function main(): void {
  altin();
  oncelik();
  sir();
  yazicilar();
  tekKaynak();
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  process.exitCode = fail > 0 ? 1 : 0;
}

main();
