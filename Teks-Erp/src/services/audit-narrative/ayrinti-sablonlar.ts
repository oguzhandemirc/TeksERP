// =============================================================================
// AYRINTILI ŞABLONLAR — etiket içeriği, tambur kesimi, çuval okutma (Adnan F3, 2026-12)
// -----------------------------------------------------------------------------
// Anahtar `<tablo>:<event|kind>`; ayrıntı (`ayrinti.ts`) yoksa (eski satır) cümle sade kalır ama
// kişi + kayıt numarası hep vardır. SAF: DB'ye gitmez; anlatı saklanmaz, ondan sayı türetilmez.
// =============================================================================

import { auditIsmi } from "../../constants/audit-isimler";
import { qtyText } from "../helpers/qty-text.helper";
import type { AuditDetail } from "./ayrinti";
import type { Baglam, NarrativeRow, Parca, Sablon } from "./sablonlar";

const m = (text: string): Parca => ({ t: "metin", text });
const d = (text: string): Parca => ({ t: "deger", text });

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const detail = (s: NarrativeRow): AuditDetail => s.ayrinti ?? {};
const meters = (v: unknown): string | null => (num(v) == null ? null : `${qtyText(num(v)!, 2)} m`);

/** Etiket/parça içeriği tek satır: "Kumaş · Kırmızı · 50 m · 12,5 kg · A kalite · 5 top · Müşteri". */
export function contentText(brief: unknown): string {
  const b = obj(brief);
  const kg = num(b.weightKg);
  const rolls = num(b.rollCount);
  return [
    str(b.itemName) ?? str(b.itemCode),
    str(b.colorName),
    meters(b.lengthMeters),
    kg == null ? null : `${qtyText(kg, 2)} kg`,
    str(b.qualityGrade) ? `${str(b.qualityGrade)} kalite` : null,
    rolls == null ? null : `${qtyText(rolls, 0)} top`,
    str(b.customerName),
    str(b.branchName),
  ].filter(Boolean).join(" · ");
}

const withContent = (parts: Parca[], brief: unknown): Parca[] => {
  const c = contentText(brief);
  return c ? [...parts, m(": "), d(c)] : parts;
};

const ROLL = auditIsmi("ROLL")!;
const SACK = auditIsmi("SACK")!;

/** Top etiketi: kayıt kimliği top; numara etiket içeriğinin/yükün barkodundan. */
const rollLabel: Sablon = (s, b) => {
  const a = detail(s);
  const barcode = str(obj(a.labelContent).barcode) ?? str(a.barcode);
  const head = barcode ? [b.kisi, m(", "), d(barcode), m(` ${ROLL.ilgi} etiketini bastı`)] : [b.kisi, m(", etiket bastı")];
  return withContent(head, a.labelContent);
};

const sackLabel: Sablon = (s, b) => {
  const a = detail(s);
  const no = str(a.sackNo);
  const head = no ? [b.kisi, m(", "), d(no), m(` ${SACK.ilgi} etiketini bastı`)] : [b.kisi, m(", çuval etiketi bastı")];
  return withContent(head, a.labelContent);
};

/** Kesim: kayıt kimliği KESİLEN parça. "<kişi>, P-1 topundan 30 m kesti → T-2: Kumaş · Renk". */
function cut(where: string): Sablon {
  return (s, b) => {
    const a = detail(s);
    const parent = str(a.parentBarcode);
    const len = meters(a.cutLength ?? a.lengthMeters);
    const head: Parca[] = parent
      ? [b.kisi, m(", "), d(parent), m(` ${ROLL.ayrilma} `), ...(len ? [d(len), m(" ")] : []), m(`kesti${where} → `), b.kayit]
      : [b.kisi, m(", "), b.kayit, m(` ${ROLL.belirtme} kesti${where}`)];
    return withContent(head, a.childRoll);
  };
}

const sackName = (b: Baglam, v: unknown): string | null => (typeof v === "string" ? (b.degerler.get(v) ?? null) : null);

/** Çuval hareketi: "<kişi>, T-1 topunu (50 m) Ç-12 çuvalına okuttu". */
function sackMove(fiil: string, from: boolean, to: boolean): Sablon {
  return (s, b) => {
    const a = detail(s);
    const len = meters(a.lengthMeters);
    const src = from ? sackName(b, a.fromSackId) : null;
    const dst = to ? sackName(b, a.sackId) : null;
    return [
      b.kisi, m(", "), b.kayit, m(` ${ROLL.belirtme}`),
      ...(len ? [m(" ("), d(len), m(")")] : []),
      ...(src ? [m(" "), d(src), m(` ${SACK.ayrilma}`)] : []),
      ...(dst ? [m(" "), d(dst), m(` ${SACK.yonelme}`)] : to ? [m(" çuvala")] : from && !src ? [m(" çuvaldan")] : []),
      m(` ${fiil}`),
    ];
  };
}

export const DETAIL_TEMPLATES: Readonly<Record<string, Sablon>> = {
  "LABEL_PRINT_EVENT:LABEL_PRINTED": rollLabel,
  "LABEL_PRINT_EVENT:SACK": sackLabel,
  "ROLL:TAMBUR_CUT_FROM_WAREHOUSE": cut(""),
  "ROLL:TAMBUR_CUT_RAW": cut(" (ham)"),
  "ROLL:TAMBUR_CUT_FROM_OPEN_FABRIC": cut(" (açık kumaş)"),
  "ROLL:SACK_SCAN": sackMove("okuttu", false, true),
  "ROLL:SACK_MOVE": sackMove("taşıdı", true, true),
  "ROLL:SACK_UNSCAN": sackMove("çıkardı", true, false),
};
