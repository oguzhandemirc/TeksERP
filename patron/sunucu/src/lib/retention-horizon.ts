// SAKLAMA UFKU — `şimdi − N ay`ın TEK hesabı (budama kesiti `maintenance.ts` + yanıttaki `ufukTarihi` `sync.service.ts`).
// Düz `setUTCMonth` 31 Mayıs − 3 ayı 3 Mart'a taşırıp 1 Haziran'da 1 Mart'a GERİ döndürüyordu; ufuk geri giderse dün
// budanan satırlar fabrikanın kümesine döner ve uzlaştırma boşuna TAM ister.

/** `nowMs`ten `months` takvim ayı önce (UTC, saat korunur). Hedef ayda o gün yoksa ayın SONU (sonraki ayın ilk anı):
 *  son güne kırpıp saati korumak da geri gider (28 Mart 23:00 → 28 Şub 23:00, 29 Mart 00:00 → 28 Şub 00:00). */
export function monthsBefore(nowMs: number, months: number): Date {
  const d = new Date(nowMs);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  if (day > lastDay) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  d.setUTCDate(day);
  return d;
}
