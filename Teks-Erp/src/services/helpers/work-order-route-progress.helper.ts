// =============================================================================
// İŞ EMRİ ROTA İLERLEMESİ — TEK KAYNAK (Operasyon Merkezi, 2026-12-11)
// =============================================================================
// "Rota yüzde kaçta" = tamamlanan adım ÷ atlanmamış adım (SKIPPED paydadan düşer; adımsız → null).
// Plan imleci DEĞİLDİR: topların nerede olduğu `workorder-location.helper` sorusudur.
// =============================================================================
import { StepStatus } from "@prisma/client";

/** Rota ilerleme yüzdesi (0–100, bir ondalık); sayılacak adım yoksa null — uydurulmaz. */
export function routeProgressPct(steps: ReadonlyArray<{ readonly status: StepStatus }>): number | null {
  const counted = steps.filter((s) => s.status !== StepStatus.SKIPPED);
  if (counted.length === 0) return null;
  const done = counted.filter((s) => s.status === StepStatus.COMPLETED).length;
  return Math.round((done / counted.length) * 1000) / 10;
}
