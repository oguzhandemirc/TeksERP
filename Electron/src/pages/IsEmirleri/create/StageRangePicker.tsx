// Adım 1 — "Nereden → Nereye": iki sıra düğme (Devere · Dokuma · Terbiye). Zincir ayarı kapalıyken "Nereye" kilitli
// (= Nereden) ve ayarın menü yolu ipucu olarak görünür; modülü kapalı aşama seçilemez, nedeni düğmenin başlığında.
import { ArrowRight, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { InfoPopover } from "@/components/ui/info-popover";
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
  /** Zincir kapalıyken gösterilen ayar yolu ("Ayarlar → …"). */
  chainOffPath: string;
}

const HINT: Record<PlanStage, string> = {
  WARPING: "Çözgü kartından levent sar",
  WEAVING: "Kumaş dokut (içeride ya da fasonda)",
  FINISHING: "Terbiye rotası — tambura kadar",
};

export function StageRangePicker({ from, to, onChange, available, chainEnabled, chainOffPath }: Props) {
  const fromIdx = STAGE_ORDER.indexOf(from);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr]" data-testid="stage-range">
      <StageRow label="Nereden başlıyor" value={from} testId="stage-from"
        isDisabled={(s) => !available[s]} onPick={(s) => onChange(s, chainEnabled && STAGE_ORDER.indexOf(to) >= STAGE_ORDER.indexOf(s) ? to : s)} />
      <ArrowRight className="text-muted-foreground hidden h-5 w-5 self-center lg:block" aria-hidden />
      <div className="space-y-1">
        <StageRow label="Nereye kadar" value={chainEnabled ? to : from} testId="stage-to"
          isDisabled={(s) => !chainEnabled || !available[s] || STAGE_ORDER.indexOf(s) < fromIdx || !rangeAvailable(available, from, s)}
          onPick={(s) => onChange(from, s)} />
        {!chainEnabled && (
          <p className="text-muted-foreground flex items-center gap-1 text-xs" data-testid="chain-off-hint">
            <Lock className="h-3 w-3" aria-hidden /> zincir kapalı — {chainOffPath}
            <InfoPopover desc={`Birden çok aşamayı (ör. dokumadan tambura) tek seferde vermek için bu ayarı açın. Kapalıyken her ${IS_EMRI_UST.genel.tekilKucuk} tek aşamadır — bugünkü gibi.`} />
          </p>
        )}
      </div>
    </div>
  );
}

/** Aradaki her aşamanın modülü açık olmalı (bitişik zincir). */
function rangeAvailable(a: StageAvailability, from: PlanStage, to: PlanStage): boolean {
  const i = STAGE_ORDER.indexOf(from);
  const j = STAGE_ORDER.indexOf(to);
  return STAGE_ORDER.slice(i, j + 1).every((s) => a[s]);
}

function StageRow({ label, value, isDisabled, onPick, testId }: { label: string; value: PlanStage; isDisabled: (s: PlanStage) => boolean; onPick: (s: PlanStage) => void; testId: string }) {
  return (
    <fieldset className="space-y-1.5" data-testid={testId}>
      <legend className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">{label}</legend>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {STAGE_ORDER.map((s) => {
          const on = s === value;
          const dis = isDisabled(s) && !on;
          return (
            <button key={s} type="button" role="radio" aria-checked={on} disabled={dis} data-testid={`${testId}-${s}`}
              onClick={() => onPick(s)}
              className={cn(
                "rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                on ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-card-border bg-card hover:bg-muted/50",
              )}>
              <span className="block text-sm font-semibold">{STAGE_LABEL[s]}</span>
              <span className="text-muted-foreground block text-xs">{HINT[s]}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
