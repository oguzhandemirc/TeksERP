// =============================================================================
// TEKRAR BAS ADEDİ — KULLANICI TERCİHİ (Adnan 2026-12-03 saha isteğinin portu)
// =============================================================================
// "Bu işten çıkanlar" satırındaki yazıcı tuşuna BASILI TUTUNCA operatör tekrar
// basma adedini ayarlar; o KULLANICININ çıkmış topu yeniden basan her yolu
// (useTamburReprintActions envanteri) bu adedi basar.
//
// ⚠️ KULLANICIYA ÖZEL ve HESAPTA: `GET/PUT /auth/preferences` blob'unda
// `tambur.reprintCopies` — tablet değişse de kalır, aynı istasyondaki başka
// kullanıcıyı etkilemez, yeni kolon/migration gerektirmez. PUT blob'un TAMAMINI
// değiştirir ve aynı blob'u Electron paneli de kullanır → yazarken diğer HER
// alan korunur (`withReprintCopiesPref`).
//
// ⚠️ TERCİH YOKSA = BUGÜNKÜ DAVRANIŞ: `copies` gönderilmez; sunucu kendi çözümünü
// uygular (`label-copies.helper.ts`: GLOBAL → genel adet, STATION → istasyon
// varsayılanı > genel). Tercih varken istek adedi iki modda da 1–5 geçerlidir.
// Kesim/üretim anı (auto) baskısı bu tercihi HİÇ okumaz.
// =============================================================================
import {
  LABEL_COPIES_MAX,
  LABEL_COPIES_MIN,
  defaultLabelCopies,
  labelCopiesEnabled,
} from '../../../lib/labelCopies';

export const REPRINT_COPIES_MIN = LABEL_COPIES_MIN;
export const REPRINT_COPIES_MAX = LABEL_COPIES_MAX;

export type PreferenceBlob = Record<string, unknown>;
export type CopiesCheck = { ok: true; copies: number } | { ok: false; reason: string };

function isValidCopies(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= REPRINT_COPIES_MIN && v <= REPRINT_COPIES_MAX;
}

/**
 * Tercih yokken sunucunun basacağı adet (yalnız GÖSTERİM): STATION modunda
 * istasyon varsayılanı > genel; GLOBAL'de genel adet. Sunucunun sırasıyla aynı.
 */
export function systemReprintCopies(
  source: string | null | undefined,
  stationDefault: number | null | undefined,
  globalCount: number | null | undefined,
): number {
  return defaultLabelCopies(labelCopiesEnabled(source) ? stationDefault : null, globalCount);
}

/** Kullanıcının kayıtlı tekrar basma adedi; yoksa/bozuksa null (= sistem adedi). */
export function readReprintCopiesPref(blob: PreferenceBlob | null | undefined): number | null {
  const tambur = blob?.tambur;
  if (!tambur || typeof tambur !== 'object' || Array.isArray(tambur)) return null;
  const v = (tambur as Record<string, unknown>).reprintCopies;
  return isValidCopies(v) ? v : null;
}

/** Tercihi blob'a yazar; diğer her alan korunur. `null` = tercihi kaldır. */
export function withReprintCopiesPref(
  blob: PreferenceBlob | null | undefined,
  copies: number | null,
): PreferenceBlob {
  const base = blob ?? {};
  const prevTambur =
    base.tambur && typeof base.tambur === 'object' && !Array.isArray(base.tambur)
      ? (base.tambur as Record<string, unknown>)
      : {};
  const tambur: Record<string, unknown> = { ...prevTambur };
  if (copies == null) delete tambur.reprintCopies;
  else tambur.reprintCopies = copies;
  return { ...base, tambur };
}

/**
 * Yeniden basımın adedi + kaynağı. `copies` yalnız tercih varken dolu; sistem
 * kaynağında `undefined` ki istek parametresiz gitsin.
 */
export function effectiveReprintCopies(
  pref: number | null,
  systemCopies: number,
): { shown: number; copies: number | undefined; source: 'user' | 'system' } {
  if (pref != null) return { shown: pref, copies: pref, source: 'user' };
  return { shown: systemCopies, copies: undefined, source: 'system' };
}

/** Klavyeden gelen metni yalnız rakama indirger (en çok 2 hane). */
export function sanitizeCopiesText(text: string): string {
  return text.replace(/[^0-9]/g, '').slice(0, 2);
}

/** Girişi doğrular — geçersizde kaydet düğmeleri pasif olur, `reason` gösterilir. */
export function checkCopiesInput(text: string): CopiesCheck {
  const t = text.trim();
  if (t === '') return { ok: false, reason: 'Adet yazın' };
  if (!/^\d+$/.test(t)) return { ok: false, reason: 'Yalnız tam sayı yazın' };
  const n = parseInt(t, 10);
  if (n < REPRINT_COPIES_MIN) return { ok: false, reason: `En az ${REPRINT_COPIES_MIN} adet` };
  if (n > REPRINT_COPIES_MAX) return { ok: false, reason: `En çok ${REPRINT_COPIES_MAX} adet` };
  return { ok: true, copies: n };
}

/** −/+ adımı: geçersiz metinde `fallback`tan başlar, sonuç tavanlara kıstırılır. */
export function stepCopies(text: string, delta: number, fallback: number): string {
  const t = text.trim();
  const base = /^\d+$/.test(t) ? parseInt(t, 10) : fallback;
  return String(Math.max(REPRINT_COPIES_MIN, Math.min(REPRINT_COPIES_MAX, base + delta)));
}
