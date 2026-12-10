// =============================================================================
// ÇIKIŞ KOLONU DOLDURMA ÇEKİRDEĞİ — Roll.exitQualityGrade / Roll.exitWidth (2026-12-07; Adnan kurulumundan taşındı)
// =============================================================================
// CLI: `scripts/backfill_roll_exit_quality.ts`. Bekçi (`test_roll_exit_freeze` §4) aynı
// çekirdeği kendi toplarıyla sınırlı (`scopeIds`) çağırır — CLI ile bekçi AYNI planı ve
// AYNI yazımı koşar.
//
// KAPSAM: üretimden çıkmış, kolonu BOŞ toplar — `producedOutputWhere`in iş emrinden
// bağımsız hâli (üretim adımı dolu ∧ (Tambur kesim çocuğu ∨ nihai statü)).
//
// KAYNAK (çıkış anına en yakın): ① topun kendi iş emrinin (üretim adımının iş emri)
// İLK kapanış künyesindeki kalem (kalite + en) → ② topun BUGÜNKÜ kalitesi/eni.
// Künyedeki kalite NULL ise '' yazılır (çıkışta kalitesiz; işaret kuralı `roll-exit-freeze.helper`).
//
// YAZIM: ham SQL (`UPDATE … FROM unnest`), parti başına tek ifade; `"exitQualityGrade" IS NULL`
// koşulu korunur (arada canlı yazım dolduysa dokunmaz) → İDEMPOTENT. `updatedAt` tazelenmez
// (bilinçli: iş verisi değişmedi).
// =============================================================================
import { Prisma, RollEntrySource, type PrismaClient } from "@prisma/client";
import { PRODUCED_FINAL_STATUSES } from "../../src/services/helpers/produced-output.helper";
import { hedefDbEngeli } from "./hedef-db-kapisi";

export const EXIT_BACKFILL_BATCH = 1000;

export type ExitFillSource = "KUNYE" | "TOP";

export interface ExitFill {
  id: string;
  barcode: string | null;
  exitQualityGrade: string;
  exitWidth: string | null;
  source: ExitFillSource;
}

/** Kolonu boş çıkan toplar (iş emrinden bağımsız). `scopeIds` yalnız bekçi içindir. */
export function exitBackfillWhere(scopeIds?: string[]): Prisma.RollWhereInput {
  return {
    exitQualityGrade: null,
    producedInStepId: { not: null },
    OR: [
      { entrySource: RollEntrySource.TAMBUR_SPLIT },
      { entrySource: { not: RollEntrySource.TAMBUR_SPLIT }, status: { in: [...PRODUCED_FINAL_STATUSES] } },
    ],
    ...(scopeIds ? { id: { in: scopeIds } } : {}),
  };
}

/** Bir parti (id sırasıyla, `afterId`den sonra) için doldurma planı. */
export async function planExitBatch(
  db: PrismaClient,
  afterId: string | null,
  scopeIds?: string[],
  size = EXIT_BACKFILL_BATCH,
): Promise<{ fills: ExitFill[]; lastId: string | null }> {
  const where = exitBackfillWhere(scopeIds);
  const rolls = await db.roll.findMany({
    where: afterId ? { AND: [where, { id: { gt: afterId } }] } : where,
    orderBy: { id: "asc" },
    take: size,
    select: {
      id: true, barcode: true, qualityGrade: true, width: true,
      producedInStep: { select: { workOrderId: true } },
    },
  });
  if (rolls.length === 0) return { fills: [], lastId: null };
  const lines = await db.workOrderCloseSnapshotLine.findMany({
    where: { rollId: { in: rolls.map((r) => r.id) } },
    select: { rollId: true, qualityGrade: true, width: true, snapshot: { select: { workOrderId: true, version: true } } },
  });
  // Topun KENDİ iş emrinin en düşük sürümlü künye kalemi.
  const woOf = new Map(rolls.map((r) => [r.id, r.producedInStep?.workOrderId ?? null]));
  const first = new Map<string, (typeof lines)[number]>();
  for (const l of lines) {
    if (l.snapshot.workOrderId !== woOf.get(l.rollId)) continue;
    const prev = first.get(l.rollId);
    if (!prev || l.snapshot.version < prev.snapshot.version) first.set(l.rollId, l);
  }
  const fills = rolls.map((r): ExitFill => {
    const l = first.get(r.id);
    const grade = l ? l.qualityGrade : r.qualityGrade;
    const width = l ? l.width : r.width;
    return {
      id: r.id,
      barcode: r.barcode,
      exitQualityGrade: grade ?? "",
      exitWidth: width != null ? width.toString() : null,
      source: l ? "KUNYE" : "TOP",
    };
  });
  return { fills, lastId: rolls[rolls.length - 1]!.id };
}

/** Partiyi tek ifadeyle yazar; yalnız hâlâ boş olan kolonu doldurur. Yazılan satır sayısı döner. */
export async function writeExitBatch(db: PrismaClient, fills: ExitFill[]): Promise<number> {
  if (fills.length === 0) return 0;
  // Ham yazımın kendi hedef kapısı: üretim adlı DB'ye yalnız BEKCI_PROD_ONAY=1 ile (CLI'nin --hedef/--onay teyidine EK).
  const engel = hedefDbEngeli();
  if (engel) throw new Error(`Yazma YOK — ${engel}`);
  return db.$executeRaw`
    UPDATE "rolls" AS r
       SET "exitQualityGrade" = v.q, "exitWidth" = v.w
      FROM unnest(${fills.map((f) => f.id)}::uuid[], ${fills.map((f) => f.exitQualityGrade)}::text[], ${fills.map((f) => f.exitWidth)}::numeric[]) AS v(id, q, w)
     WHERE r.id = v.id AND r."exitQualityGrade" IS NULL`;
}

export interface ExitBackfillResult {
  planned: number;
  written: number;
  bySource: Record<ExitFillSource, number>;
  samples: ExitFill[];
}

export interface ExitBackfillOptions {
  apply: boolean;
  scopeIds?: string[];
  sampleSize?: number;
  batchSize?: number;
  onBatch?: (n: number) => void;
}

/**
 * Tüm adayları parti parti dolaşır. `apply=false` → hiçbir şey yazmaz (yalnız plan).
 * `apply=true` → her partiyi planlar ve hemen yazar (keyset id: yazılan satır kümeden düşse de sıra bozulmaz).
 */
export async function runExitBackfill(db: PrismaClient, opts: ExitBackfillOptions): Promise<ExitBackfillResult> {
  const out: ExitBackfillResult = { planned: 0, written: 0, bySource: { KUNYE: 0, TOP: 0 }, samples: [] };
  const sampleSize = opts.sampleSize ?? 20;
  let afterId: string | null = null;
  for (;;) {
    const { fills, lastId } = await planExitBatch(db, afterId, opts.scopeIds, opts.batchSize);
    if (fills.length === 0) break;
    out.planned += fills.length;
    for (const f of fills) {
      out.bySource[f.source] += 1;
      if (out.samples.length < sampleSize) out.samples.push(f);
    }
    if (opts.apply) out.written += await writeExitBatch(db, fills);
    opts.onBatch?.(out.planned);
    afterId = lastId;
  }
  return out;
}
