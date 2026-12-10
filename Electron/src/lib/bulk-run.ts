// =============================================================================
// TOPLU EYLEM ORTAK PARÇALARI — sağ-tık hedefi, sıralı koşu, özet
// =============================================================================
// Kullanıcılar: Siparişler ve İş Emirleri toplu iptali (saha hatası: "hepsini seçip
// sağ tık → iptal desek bile yalnız tıkladığım iptal oluyor"). Backend'de toplu uç
// YOK; tekil uç SIRAYLA çağrılır.
// =============================================================================
import { apiErrorMessage } from "@/services/apiClient";

/**
 * SAĞ-TIK HEDEFİ (masaüstü standardı): sağ tıklanan satır seçimin İÇİNDEYSE eylem
 * tüm seçime uygulanır; DIŞINDAYSA yalnız o satıra. Sıra seçimdeki sıradır.
 */
export function resolveMenuTargets<T extends { id: string }>(clicked: T, selected: readonly T[]): T[] {
  if (selected.length > 1 && selected.some((s) => s.id === clicked.id)) return [...selected];
  return [clicked];
}

/** Hata kodu `details.code` altında yaşar (`body.code` hep undefined). */
export function apiErrorCode(e: unknown): string | null {
  const code = (e as { response?: { data?: { details?: { code?: unknown } } } } | undefined)?.response?.data
    ?.details?.code;
  return typeof code === "string" ? code : null;
}

export interface BulkRunResult<T> {
  item: T;
  ok: boolean;
  /** Başarısızsa kullanıcıya gösterilen neden (sunucu mesajı). */
  error?: string;
  /** Başarısızsa `details.code` (varsa). */
  code?: string | null;
}

/**
 * Tekil ucu SIRAYLA (paralel DEĞİL) çağırır; bir hatada durmaz, her sonucu toplar.
 * Paralel çağrı ortak kayıtlara dokunan işlerde kilit çekişmesi (409) doğururdu.
 */
export async function runSequential<T>(
  items: readonly T[],
  fn: (item: T) => Promise<unknown>,
  onProgress?: (done: number) => void,
): Promise<BulkRunResult<T>[]> {
  const results: BulkRunResult<T>[] = [];
  for (const item of items) {
    try {
      await fn(item);
      results.push({ item, ok: true });
    } catch (e) {
      results.push({ item, ok: false, error: apiErrorMessage(e), code: apiErrorCode(e) });
    }
    onProgress?.(results.length);
  }
  return results;
}

/** "8 iptal edildi, 2 iptal edilemedi" — ön engelli olanlar da "edilemedi"ye sayılır. */
export function bulkCancelSummaryOf(noun: string, okCount: number, failCount: number): string {
  if (failCount === 0) return `${okCount} ${noun} iptal edildi.`;
  if (okCount === 0) return `Hiçbir ${noun} iptal edilmedi; ${failCount} iptal edilemedi.`;
  return `${okCount} iptal edildi, ${failCount} iptal edilemedi.`;
}
