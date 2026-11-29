// =============================================================================
// Tambur geri alma — AŞIM KEŞFİ TERSLEMESİ (2026-11-29, Adnan canlı olayı 11-27)
// =============================================================================
// Aşımlı kesimde ebeveyn yalnız kesim öncesi kalanını kaybeder (`currentQty` 0'a
// tıkanır); çocuk uzunluğunun fazlası kesim anında `TAMBUR_OVERCUT` keşfi olarak
// (`sourceRollId` = çocuk) yazılır. Geri alma kesimin TAM tersidir: ebeveyne
// `uzunluk − keşif` döner, keşif ters damgayla kapanır (satır silinmez). Örnek:
// 143,7 m kalan topa 1834 m yazılıp geri alınınca 1690 m hayalet kalıyordu.
// Önizleme ve uygulama (SINGLE · SINGLE_RESTORE · FULL) yalnız bu dosyayı okur; salt
// okurdur — damgayı audit'li `TamburUndoService.reverseOvercutTx` basar.
// =============================================================================

import { Prisma, RollVarianceKind } from "@prisma/client";
import { VARIANCE_SOURCES } from "../../constants/variance-reasons";
import { qtyText } from "../helpers/qty-text.helper";

export interface OvercutSet {
  ids: string[];
  sum: Prisma.Decimal;
}

/** Geri alınan çocukların ebeveynde yazdırdığı CANLI aşım keşfi; `sourceRollId`siz eski keşif girmez. */
export async function readOvercutTx(
  client: Prisma.TransactionClient,
  parentId: string,
  childIds: string[],
): Promise<OvercutSet> {
  if (childIds.length === 0) return { ids: [], sum: new Prisma.Decimal(0) };
  const rows = await client.rollVariance.findMany({
    where: {
      rollId: parentId,
      kind: RollVarianceKind.OVERAGE,
      source: VARIANCE_SOURCES.TAMBUR_OVERCUT,
      reversedAt: null,
      sourceRollId: { in: childIds },
    },
    select: { id: true, qty: true },
  });
  return {
    ids: rows.map((r) => r.id),
    sum: rows.reduce((acc, r) => acc.plus(r.qty), new Prisma.Decimal(0)),
  };
}

/** Tek çocuğun ebeveyne dönecek NET metrajı: uzunluk − canlı aşım keşfi (≥ 0). */
export async function netRestoreOf(
  client: Prisma.TransactionClient,
  parentId: string,
  child: { id: string; initialQty: Prisma.Decimal },
): Promise<{ net: Prisma.Decimal; overcut: OvercutSet }> {
  const overcut = await readOvercutTx(client, parentId, [child.id]);
  const net = Prisma.Decimal.max(child.initialQty.minus(overcut.sum), new Prisma.Decimal(0));
  return { net, overcut };
}

/** Terslenen keşfe bağlı çocuk aşım satırı ebeveyne TAŞINMAZ (kumaş hiç yoktu). */
export function dropReversedOverage<T extends { rollVarianceId: string | null }>(rows: T[], reversedIds: string[]): T[] {
  if (reversedIds.length === 0) return rows;
  return rows.filter((r) => r.rollVarianceId === null || !reversedIds.includes(r.rollVarianceId));
}

/** Önizleme açıklamasına eklenen aşım notu (boşsa ""). */
export function overcutNote(overcut: OvercutSet): string {
  return overcut.sum.greaterThan(0) ? ` Kesimin ${qtyText(overcut.sum)} m aşım kaydı da geri alınır.` : "";
}
