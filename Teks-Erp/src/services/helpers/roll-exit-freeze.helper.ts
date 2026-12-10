// =============================================================================
// ÇIKIŞ ANI DONDURMA — Roll.exitQualityGrade / Roll.exitWidth (2026-12-07; Adnan kurulumundan taşındı)
// =============================================================================
// Top üretimden çıktığı an (Tambur kesim çocuğu doğarken · rotanın son adımı
// finalize ederken · son adım fason dönüşü doğarken) yazım verisine yayılan TEK
// parça. Çağıran topun o anki kalite kodunu ve enini verir; düz alan yazımıdır,
// ek sorgu açmaz. Kalite/en DÜZELTME yolları bunu ÇAĞIRMAZ — kolonlar çıkış anında
// donar. İşaret kuralı (`schema.prisma` Roll.exitQualityGrade): '' = çıkışta
// kalitesizdi (1. kalite sayılır); NULL yalnız "donmamış eski kayıt" demektir.
// Eski toplar: `scripts/backfill_roll_exit_quality.ts`.
// =============================================================================
import type { Prisma } from "@prisma/client";

type Width = Prisma.Decimal | number | string | null | undefined;

export function frozenExitData(
  qualityGrade: string | null | undefined,
  width: Width,
): { exitQualityGrade: string; exitWidth: Prisma.Decimal | number | string | null } {
  return { exitQualityGrade: qualityGrade ?? "", exitWidth: width ?? null };
}
