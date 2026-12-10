import { formatQty } from "@/lib/format";
import type { WorkOrder } from "./types";

const fmtM = (n: number) => formatQty(n, 0);

type OrderedSource = Pick<WorkOrder, "orderedMeters" | "orderedOpenMeters" | "orderedMeasuredMeters" | "orderedUnmeasuredLines">;

/**
 * Liste "Sipariş" hücresinin parçaları: ana sayı AÇIK (bağlı metre kalemlerinin istenen − sevk),
 * ikincil istenen; metre dışı bağlı kalem sayısı ayrıca. Sayılar sunucudan, istemci toplamaz.
 * Eski sunucu (`orderedOpenMeters` yok) → bugünkü tek sayı `orderedMeters`. Bağsız → null.
 */
export function woOrderedParts(wo: OrderedSource): { open: number; requested: number | null; unmeasured: number } | null {
  if (wo.orderedOpenMeters == null) {
    const m = wo.orderedMeters ?? 0;
    return m > 0 ? { open: m, requested: null, unmeasured: 0 } : null;
  }
  const requested = wo.orderedMeasuredMeters ?? 0;
  const unmeasured = wo.orderedUnmeasuredLines ?? 0;
  if (!(requested > 0) && unmeasured === 0) return null;
  return { open: wo.orderedOpenMeters, requested, unmeasured };
}

export const unmeasuredNote = (n: number): string => `${n} kalem metre dışı (kg ya da adet); bu sayılara katılmadı.`;

/** Dışa aktarım metni — ekrandakiyle aynı sayılar. */
export function orderedExportText(wo: OrderedSource): string {
  const p = woOrderedParts(wo);
  if (!p) return "";
  const base = p.requested == null ? `${fmtM(p.open)} m` : `${fmtM(p.open)} / ${fmtM(p.requested)} m`;
  return p.unmeasured > 0 ? `${base} (+${p.unmeasured} metre dışı kalem)` : base;
}

export const ORDERED_DESCRIPTION =
  "Bağlı siparişlerde henüz sevk edilmemiş (açık) metre; yanındaki sönük sayı istenen toplamdır. " +
  "Örnek: 650 / 1000 m = 1000 metre istendi, 350 metresi gönderildi, 650 metresi bekliyor. Kg/adet kalemler metreye katılmaz.";

/** İş emri listesi "Sipariş" hücresi. */
export function OrderedCell({ wo }: { wo: OrderedSource }) {
  const p = woOrderedParts(wo);
  if (!p) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs tabular-nums">
      <span className="font-medium">{fmtM(p.open)}</span>
      {p.requested != null && <span className="text-muted-foreground">/ {fmtM(p.requested)}</span>}
      <span className="text-muted-foreground">m</span>
      {p.unmeasured > 0 && (
        <span
          title={unmeasuredNote(p.unmeasured)}
          aria-label={unmeasuredNote(p.unmeasured)}
          className="rounded border border-warning/40 bg-warning/10 px-1 text-[10px] font-semibold text-warning"
        >
          +{p.unmeasured} kalem
        </span>
      )}
    </span>
  );
}
