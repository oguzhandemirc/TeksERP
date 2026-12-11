// =============================================================================
// SİPARİŞ KALEMİNİN GÖSTERİLEN BELGESİ — TEK KAYNAK (Operasyon Merkezi, 2026-12-11)
// =============================================================================
// Kaleme birden çok iş emri / dokuma işi bağlıysa satırda hangisi görünür: önce IN_PROGRESS, sonra en
// yeni. Zincir raporu ile Operasyon Merkezi aynı belgeyi göstermek zorunda (ikinci kural ayrışan yüzeydir).
// =============================================================================

/** IN_PROGRESS önce, eşitlikte en yeni `createdAt`, son olarak id (belirlenimli). Boş dizide null. */
export function pickPrimaryDoc<T extends { readonly id: string; readonly status: string; readonly createdAt: Date }>(docs: readonly T[]): T | null {
  const rank = (d: T): number => (d.status === "IN_PROGRESS" ? 0 : 1);
  const sorted = [...docs].sort(
    (a, b) => rank(a) - rank(b) || b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return sorted[0] ?? null;
}
