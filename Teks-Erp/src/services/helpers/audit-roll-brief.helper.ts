// =============================================================================
// AUDIT TOP ÖZETİ — Aktivite "hangi top, ne, ne kadar" sorusunun cevabı (Adnan F3, 2026-12)
// -----------------------------------------------------------------------------
// Etiket basımında `labelContent`, tambur kesiminde `childRoll` olarak olay anındaki içerik
// audit yüküne küçük bir nesne olarak yazılır (boş alan yazılmaz, ~200 bayt). Audit yalnız
// AYAK İZİDİR: bu değerler karar/sayı için okunmaz. İzinli anahtar kümesi kapalıdır —
// parola/PIN/TOTP gibi sır alanı şekle giremez (`test_aktivite_ayrinti` ölçer).
// =============================================================================

import prisma from "../../lib/prisma";
import type { LabelPayload } from "../../types/label.types";

export const ROLL_BRIEF_TEXT_KEYS = [
  "barcode", "itemCode", "itemName", "colorName", "qualityGrade", "foldType",
  "workOrderNumber", "orderNumber", "customerName", "branchName",
] as const;
export const ROLL_BRIEF_NUMBER_KEYS = ["lengthMeters", "weightKg", "widthCm", "rollCount"] as const;

type TextKey = (typeof ROLL_BRIEF_TEXT_KEYS)[number];
type NumberKey = (typeof ROLL_BRIEF_NUMBER_KEYS)[number];
export type RollBrief = Partial<Record<TextKey, string> & Record<NumberKey, number>>;

function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  if (v && typeof v === "object" && "toString" in v) return Number(String(v)); // Prisma Decimal
  return NaN;
}

/** Yalnız izinli anahtarlar; boş metin/sonsuz sayı atılır, metin 80 karakterle sınırlanır. */
export function compactBrief(src: Record<string, unknown>): RollBrief {
  const out: Record<string, string | number> = {};
  for (const k of ROLL_BRIEF_TEXT_KEYS) {
    const v = src[k];
    if (typeof v === "string" && v.trim() !== "") out[k] = v.trim().slice(0, 80);
  }
  for (const k of ROLL_BRIEF_NUMBER_KEYS) {
    if (src[k] == null) continue;
    const n = toNumber(src[k]);
    if (Number.isFinite(n)) out[k] = Math.round(n * 100) / 100;
  }
  return out as RollBrief;
}

/** Etikete basılan veriden (çözülmüş `LabelPayload`) içerik özeti. */
export function labelContentFromPayload(p: LabelPayload): RollBrief {
  return compactBrief({
    barcode: p.barcode, itemCode: p.itemCode, itemName: p.itemName, colorName: p.colorName,
    lengthMeters: p.lengthMeters, weightKg: p.weightKg, qualityGrade: p.qualityGrade, widthCm: p.widthCm,
    foldType: p.foldType, workOrderNumber: p.workOrderNumber, orderNumber: p.orderNumber, customerName: p.customerName,
  });
}

/** Çuval etiketinden içerik özeti: top adedi, toplam metre/kg, müşteri, şube. */
export function sackLabelContentFromPayload(p: LabelPayload): RollBrief {
  return compactBrief({
    lengthMeters: p.lengthMeters, weightKg: p.weightKg, rollCount: p.rollCount,
    customerName: p.customerName, branchName: p.branchName,
  });
}

/** Tek topun özeti — yazma anı, tx DIŞINDA, best-effort (hata kesimi/baskıyı etkilemez). */
export async function rollBriefForAudit(rollId: string): Promise<RollBrief | null> {
  try {
    const r = await prisma.roll.findUnique({
      where: { id: rollId },
      select: {
        barcode: true, currentQty: true, weightKg: true, qualityGrade: true, width: true, foldType: true,
        item: { select: { code: true, name: true } },
        color: { select: { name: true } },
        batch: { select: { workOrder: { select: { workOrderNumber: true } } } },
      },
    });
    if (!r) return null;
    return compactBrief({
      barcode: r.barcode, itemCode: r.item.code, itemName: r.item.name, colorName: r.color?.name,
      lengthMeters: r.currentQty, weightKg: r.weightKg, qualityGrade: r.qualityGrade, widthCm: r.width,
      foldType: r.foldType, workOrderNumber: r.batch?.workOrder.workOrderNumber,
    });
  } catch {
    return null;
  }
}
