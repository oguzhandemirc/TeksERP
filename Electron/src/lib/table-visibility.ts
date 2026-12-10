import type { VisibilityState } from "@tanstack/react-table";

/**
 * Sütun görünürlüğünün saklı hâli — saf kurallar (`useTablePrefs`).
 *
 * Sorun: tercih bir sütun değişince TAM durumu yazar (`{...varsayılan, ...saklı}`); o gün
 * varsayılanı kapalı olan sütun da `false` olarak saklanır ve varsayılanı sonradan AÇIK
 * yapılan sütun, bir kez sütun ellemiş kullanıcıya hiç ulaşmaz.
 * Çözüm: bundan sonra yazılan her kayıt `VISIBILITY_REV_KEY` işaretini taşır. İşaretsiz
 * (eski) kayıtta `legacyHiddenDefaults` sütunlarının `false`ı eski varsayılanın kopyasıdır,
 * yok sayılır; işaretli kayıtta her değer kullanıcının bilinçli tercihidir.
 */
export const VISIBILITY_REV_KEY = "__visibilityRev2";

/** Varsayılan + saklı → tablonun görünürlük durumu (işaret anahtarı dışarıda kalır). */
export function resolveVisibility(
  defaults: VisibilityState | undefined,
  stored: VisibilityState | undefined,
  legacyHiddenDefaults: readonly string[] = [],
): VisibilityState {
  const own: VisibilityState = { ...(stored ?? {}) };
  const marked = own[VISIBILITY_REV_KEY] === true;
  delete own[VISIBILITY_REV_KEY];
  if (!marked) {
    for (const id of legacyHiddenDefaults) {
      if (own[id] === false) delete own[id];
    }
  }
  return { ...(defaults ?? {}), ...own };
}

/** Saklanacak hâl: tablonun yeni durumu + işaret (bundan sonra her değer bilinçli tercihtir). */
export function toStoredVisibility(next: VisibilityState): VisibilityState {
  return { ...next, [VISIBILITY_REV_KEY]: true };
}
