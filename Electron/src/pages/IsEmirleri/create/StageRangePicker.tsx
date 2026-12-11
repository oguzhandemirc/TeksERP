// Adım 1 — "Hangi iş?": tek satır, oklarla bağlı üç kart (Devere → Dokuma → Terbiye). İki ayrı "Nereden/Nereye"
// satırı kullanıcıya karışık geldi (2026-12-12). Zincir kapalıyken tek seçim; açıkken yalnız bitişik aralık seçilir.
// Modülü kapalı aşama seçilemez.
import { Fragment } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { STAGE_LABEL } from "../labels";
import type { PlanStage } from "../types";
import { STAGE_ORDER } from "./stages";
import { IS_EMRI_UST } from "@/lib/terim";

export interface StageAvailability {
  WARPING: boolean;
  WEAVING: boolean;
  FINISHING: boolean;
}

interface Props {
  from: PlanStage;
  to: PlanStage;
  onChange: (from: PlanStage, to: PlanStage) => void;
  available: StageAvailability;
  chainEnabled: boolean;
}

const HINT: Record<PlanStage, string> = {
  WARPING: "Çözgü kartından levent sar",
  WEAVING: "Kumaş dokut (içeride ya da fasonda)",
  FINISHING: "Terbiye rotası — tambura kadar",
};

/** Seçimin adı: "Dokuma" ya da "Dokuma → Terbiye". */
export function rangeLabel(from: PlanStage, to: PlanStage): string {
  return from === to ? STAGE_LABEL[from] : `${STAGE_LABEL[from]} → ${STAGE_LABEL[to]}`;
}

/** Zincirde tıklanan kartın yeni aralığı; null = değişiklik yok / seçilemez. */
export function nextRange(from: PlanStage, to: PlanStage, k: PlanStage, available: StageAvailability): [PlanStage, PlanStage] | null {
  const i = STAGE_ORDER.indexOf(from);
  const j = STAGE_ORDER.indexOf(to);
  const x = STAGE_ORDER.indexOf(k);
  if (x < i || x > j) {
    const a = Math.min(i, x);
    const b = Math.max(j, x);
    return STAGE_ORDER.slice(a, b + 1).every((s) => available[s]) ? [STAGE_ORDER[a]!, STAGE_ORDER[b]!] : null;
  }
  if (i === j) return null; // en az bir aşama seçili kalır
  if (x === i) return [STAGE_ORDER[i + 1]!, to];
  return [from, STAGE_ORDER[x - 1]!]; // sondaki ya da ortadaki kalkar → ondan sonrası da düşer
}

export function StageRangePicker({ from, to, onChange, available, chainEnabled }: Props) {
  const i = STAGE_ORDER.indexOf(from);
  const j = STAGE_ORDER.indexOf(to);
  const n = j - i + 1;
  const pick = (s: PlanStage) => {
    if (!chainEnabled) return onChange(s, s);
    const r = nextRange(from, to, s, available);
    if (r) onChange(r[0], r[1]);
  };
  return (
    <div className="space-y-2" data-testid="stage-range">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch" role={chainEnabled ? "group" : "radiogroup"} aria-label="Hangi iş?">
        {STAGE_ORDER.map((s, x) => {
          const on = x >= i && x <= j;
          const dis = !on && (chainEnabled ? nextRange(from, to, s, available) === null : !available[s]);
          const linked = x > 0 && on && x - 1 >= i;
          return (
            <Fragment key={s}>
              {x > 0 && (
                <ArrowRight aria-hidden data-testid={`stage-arrow-${s}`} data-active={linked ? "true" : "false"}
                  className={cn("hidden h-5 w-5 shrink-0 self-center sm:block", linked ? "text-primary" : "text-muted-foreground/50")} />
              )}
              <button type="button" role={chainEnabled ? "checkbox" : "radio"} aria-checked={on} disabled={dis} data-testid={`stage-${s}`}
                onClick={() => pick(s)}
                className={cn(
                  "flex-1 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  on ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-card-border bg-card hover:bg-muted/50",
                )}>
                <span className="block text-sm font-semibold">{STAGE_LABEL[s]}</span>
                <span className="text-muted-foreground block text-xs">{HINT[s]}</span>
              </button>
            </Fragment>
          );
        })}
      </div>
      {chainEnabled && n > 1 && (
        <p className="text-muted-foreground text-xs" data-testid="stage-range-summary">
          {rangeLabel(from, to)}: {n} {IS_EMRI_UST.genel.tekilKucuk} tek seferde açılır
        </p>
      )}
    </div>
  );
}
