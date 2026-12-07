/**
 * YETKİ KAYDI EMNİYETİ (Adnan 2026-12-02 canlı olayı).
 *
 * Kayıt ucu (`PUT /api/admin/users/:id/permissions`) TAM KÜME YAZAR: gönderilmeyen
 * her yetki silinir. Boş görünen ekranda tek kutu işaretlenip kaydedilince kullanıcının
 * bütün yetkileri gitmişti. Çok yetki kaldıran kayıt sessiz geçmez — kaldırılanlar
 * ADIYLA listelenip onay istenir.
 */

/** Bu sayıdan itibaren kaldırma her zaman onay ister. */
export const REMOVAL_CONFIRM_MIN = 5;

/** Temel kümede olup seçimde olmayan yetki kimlikleri (kayıtla silinecekler). */
export function removedPermissionIds(initialIds: readonly string[], selected: readonly string[]): string[] {
  const keep = new Set(selected);
  return initialIds.filter((id) => !keep.has(id));
}

/** Onay gerekir mi: kaldırılan ≥ 5 YA DA mevcut kümenin yarısından fazlası. */
export function needsRemovalConfirm(removedCount: number, initialCount: number): boolean {
  if (removedCount <= 0) return false;
  return removedCount >= REMOVAL_CONFIRM_MIN || removedCount * 2 > initialCount;
}
