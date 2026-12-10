import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { InfoPopover } from "@/components/ui/info-popover";
import { Input } from "@/components/ui/input";
import { formatQty } from "@/lib/format";
import {
  QUALITY_ACTIONS,
  applyAction,
  metersNeededIn,
  optionsFor,
  rollOptionsFor,
  type FinishAction,
  type FinishDecisions,
  type FinishGroup,
  type FinishMode,
  type FinishRollRow,
  type FinishScrapParty,
  type GroupChoice,
  type MeterInputs,
} from "./finish-wizard";
import { actionLabel } from "./finish-wizard-text";
import { Segmented } from "./FinishSegmented";

/** Toplar adımının durumu + yazıcıları — satır bileşenlerinin TEK girdisi. */
export interface FinishRollsModel extends FinishDecisions {
  mode: FinishMode;
  meters: MeterInputs;
  onChoice: (key: string, c: GroupChoice) => void;
  onOverride: (rollId: string, d: GroupChoice | null) => void;
  onMeter: (rollId: string, text: string) => void;
}

export interface QualityGradeOption {
  id: string;
  name: string;
}

const SAME_AS_GROUP = "";

function GroupDecision({ g, m, grades }: { g: FinishGroup; m: FinishRollsModel; grades: QualityGradeOption[] }) {
  const choice = m.choices[g.key] ?? { action: null };
  const showQuality = choice.action != null && QUALITY_ACTIONS.includes(choice.action) && grades.length > 0;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label={g.stationName}
        value={choice.action}
        options={optionsFor(g, m.mode).map((a) => ({ value: a, label: actionLabel(m.mode, a) }))}
        onChange={(a) => m.onChoice(g.key, applyAction(choice, a, g.place))}
      />
      {g.place === "FASON" && choice.action === "SCRAP" && (
        <Segmented<FinishScrapParty>
          label="Fireyi kim yazar"
          small
          value={choice.scrapParty ?? "SUBCONTRACTOR"}
          options={[
            { value: "SUBCONTRACTOR", label: "Fasoncu" },
            { value: "FACTORY", label: "Fabrika" },
          ]}
          onChange={(v) => m.onChoice(g.key, { ...choice, scrapParty: v })}
        />
      )}
      {showQuality && (
        <Segmented
          label="Kalite"
          small
          value={choice.qualityGradeId ?? SAME_AS_GROUP}
          options={[{ value: SAME_AS_GROUP, label: "Kalite yok" }, ...grades.map((q) => ({ value: q.id, label: q.name }))]}
          onChange={(v) => m.onChoice(g.key, { ...choice, qualityGradeId: v || null })}
        />
      )}
    </div>
  );
}

function MeterList({ g, rolls, m }: { g: FinishGroup; rolls: FinishRollRow[]; m: FinishRollsModel }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-2" data-testid={`finish-meters-${g.key}`}>
      {rolls.map((r, i) => {
        const name = r.barcode ?? (rolls.length > 1 ? `Açık kumaş ${i + 1}` : "Açık kumaş");
        return (
          <li key={r.id} className="flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 truncate font-mono text-xs">{name}</span>
            <Input
              aria-label={`${name} metre`}
              inputMode="decimal"
              placeholder="Metre"
              className="h-8 w-24"
              value={m.meters[r.id] ?? ""}
              onChange={(e) => m.onMeter(r.id, e.target.value)}
            />
            <span className="text-muted-foreground">m</span>
            {r.rawQty != null && r.rawQty > 0 && (
              <span className="text-xs text-muted-foreground">Ham hâli: {formatQty(r.rawQty, 0)} m</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RollOverrideList({ g, m }: { g: FinishGroup; m: FinishRollsModel }) {
  return (
    <ul className="space-y-1" data-testid={`finish-rolls-${g.key}`}>
      {g.rolls.map((r) => {
        const ov = m.overrides[r.id];
        const options = [
          { value: SAME_AS_GROUP, label: "Grupla aynı" },
          ...rollOptionsFor(g, r.dyed, m.mode).map((a) => ({ value: a as string, label: actionLabel(m.mode, a) })),
        ];
        return (
          <li key={r.id} className="flex items-center gap-2 text-xs">
            <span className="w-28 shrink-0 font-mono">{r.barcode ?? "açık kumaş"}</span>
            <span className="w-16 shrink-0 text-right tabular-nums">{formatQty(r.qty, 0)} m</span>
            <Segmented
              label={`${r.barcode ?? "Açık kumaş"} kararı`}
              small
              value={ov?.action ?? SAME_AS_GROUP}
              options={options}
              onChange={(v) => m.onOverride(r.id, v ? applyAction(ov, v as FinishAction, g.place) : null)}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** Bir karar grubu: başlık + grup kararı + (gerekirse) metre kutuları + ikincil top top ezme. */
export function FinishGroupRow({ g, m, grades }: { g: FinishGroup; m: FinishRollsModel; grades: QualityGradeOption[] }) {
  const [open, setOpen] = useState(false);
  const overrideCount = g.rollIds.filter((rid) => m.overrides[rid]).length;
  const needMeters = metersNeededIn(g, m);
  return (
    <li className="space-y-2 px-3 py-2.5" data-testid={`finish-group-${g.key}`}>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">{g.place === "FASON" ? "Fasonda" : "İstasyonda"}</span>
        <span>· {g.stationName}</span>
        <span className="tabular-nums">
          · {g.rollCount} top · {formatQty(g.meters, 0)} m
        </span>
        {m.mode === "CLOSE" && g.place === "STATION" && g.dyedCount > 0 && (
          <InfoPopover label="Boyalı toplar" desc={`${g.dyedCount} top fasondan döndü — stoğa geri çekilemez.`} />
        )}
      </div>
      <GroupDecision g={g} m={m} grades={grades} />
      {needMeters.length > 0 && <MeterList g={g} rolls={needMeters} m={m} />}
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Toplar{overrideCount > 0 ? ` (${overrideCount} ayrı)` : ""}
      </button>
      {open && <RollOverrideList g={g} m={m} />}
    </li>
  );
}
