// Özet şeridi — sayılar listeyle AYNI süzgeçten (sunucu özeti). Risk çipine tık `filter[risk]`i aç/kapa yapar;
// "Yalnız gecikenler" = risk=GECIKTI. Son güncelleme fabrika saatinde.
import { useSearchParams } from "react-router-dom";
import { BandStats, ListBand } from "@/components/layout/ListPage";
import { Button } from "@/components/ui/button";
import { formatFactory } from "@/lib/factory-time";
import { formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RISK_FILTER_KEY } from "./filters";
import { RISK_HINT, RISK_LABEL } from "./labels";
import type { OpsRisk, OpsSummary } from "./types";

const URL_KEY = `filter[${RISK_FILTER_KEY}]`;
const CHIP_ORDER: OpsRisk[] = ["GECIKTI", "RISKLI", "ZAMANINDA", "BEKLIYOR"];
const DOT: Record<OpsRisk, string> = {
  GECIKTI: "bg-destructive",
  RISKLI: "bg-warning",
  ZAMANINDA: "bg-success",
  BEKLIYOR: "bg-muted-foreground/50",
};

export function countOf(s: OpsSummary, r: OpsRisk): number {
  return { GECIKTI: s.gecikti, RISKLI: s.riskli, ZAMANINDA: s.zamaninda, BEKLIYOR: s.bekliyor }[r];
}

/** Seçili riskler CSV'si içinde `r`yi aç/kapa (saf). Boş liste = anahtar silinir. */
export function toggleRisk(csv: string | null, r: OpsRisk): string | null {
  const cur = (csv ?? "").split(",").filter(Boolean);
  const next = cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r];
  return next.length > 0 ? next.join(",") : null;
}

export function OpsSummaryBand({ summary, updatedAt, large }: { summary?: OpsSummary; updatedAt?: string; large?: boolean }) {
  const [sp, setSp] = useSearchParams();
  const active = (sp.get(URL_KEY) ?? "").split(",").filter(Boolean);
  const toggle = (r: OpsRisk) =>
    setSp(
      (prev) => {
        const next = new URLSearchParams(prev);
        const v = toggleRisk(prev.get(URL_KEY), r);
        if (v) next.set(URL_KEY, v);
        else next.delete(URL_KEY);
        next.delete("cursor");
        return next;
      },
      { replace: true },
    );

  return (
    <ListBand className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4", large && "text-base")}>
      <BandStats
        label="Operasyon özeti"
        items={[
          { key: "toplam", label: "Kalem", value: summary?.toplam ?? "—" },
          { key: "kalan", label: "Kalan", value: summary ? formatQty(summary.kalanM, 0) : "—", unit: "m", title: "Filtredeki kalemlerin kalan metresi" },
        ]}
      />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Risk filtresi">
        {CHIP_ORDER.map((r) => (
          <Button
            key={r}
            type="button"
            size="sm"
            variant={active.includes(r) ? "default" : "outline"}
            className="h-7 gap-1.5 text-xs"
            aria-pressed={active.includes(r)}
            title={RISK_HINT[r]}
            onClick={() => toggle(r)}
          >
            <span className={cn("inline-block h-2 w-2 rounded-full", DOT[r])} aria-hidden />
            {RISK_LABEL[r]}
            <span className="tabular-nums">{summary ? countOf(summary, r) : "—"}</span>
          </Button>
        ))}
      </div>
      <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground" data-testid="ops-updated">
        Son güncelleme {updatedAt ? formatFactory(updatedAt, "HH:mm:ss") : "—"}
      </span>
    </ListBand>
  );
}
