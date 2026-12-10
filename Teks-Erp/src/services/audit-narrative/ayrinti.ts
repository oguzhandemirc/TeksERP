// =============================================================================
// AUDIT AYRINTISI — anlatının okuduğu `newData` alt kümesi (Adnan F3, 2026-12)
// -----------------------------------------------------------------------------
// Liste sorguları JSON gövdeyi çekmez; anlatı yalnız bu SABİT anahtarları okur (etiket içeriği,
// kesilen parça, çuval okutma). Anahtar kümesi TEK kaynak: SQL parçası da JS seçicisi de buradan.
// Yalnız GÖRÜNTÜ: buradan sayı/karar türetilmez; sır anahtarı kümeye giremez (bekçi ölçer).
// =============================================================================

import { Prisma } from "@prisma/client";
import type { FieldChange } from "../helpers/audit-diff.helper";

export const AUDIT_DETAIL_KEYS = [
  "kind", "labelContent", "childRoll", "barcode", "sackNo", "sackId", "fromSackId",
  "lengthMeters", "cutLength", "parentBarcode",
] as const;

export type AuditDetail = Partial<Record<(typeof AUDIT_DETAIL_KEYS)[number], unknown>>;

/** Liste SQL'i için seçim parçası: `newData`dan yalnız izinli anahtarlar (`AS ayrinti`). */
export function auditDetailSql(column = `"newData"`): Prisma.Sql {
  const pairs = AUDIT_DETAIL_KEYS.map((k) => `'${k}', ${column}->'${k}'`).join(", ");
  return Prisma.raw(`jsonb_strip_nulls(jsonb_build_object(${pairs})) AS ayrinti`);
}

/** Tam `newData`ı olan yollar (ayrıntı paneli, işlem) için aynı alt küme. */
export function pickAuditDetail(newData: unknown): AuditDetail | null {
  if (!newData || typeof newData !== "object" || Array.isArray(newData)) return null;
  const src = newData as Record<string, unknown>;
  const out: AuditDetail = {};
  for (const k of AUDIT_DETAIL_KEYS) if (src[k] != null) out[k] = src[k];
  return Object.keys(out).length ? out : null;
}

/** Ayrıntıdaki çuval kimlikleri → değer çözücüsüne sahte değişim (çuval NO'su tek sorguda). */
export function detailRefChanges(d: AuditDetail | null | undefined): FieldChange[] | null {
  if (!d) return null;
  const out: FieldChange[] = [];
  for (const field of ["sackId", "fromSackId"] as const) {
    if (typeof d[field] === "string") out.push({ field, old: null, new: d[field] });
  }
  return out.length ? out : null;
}
