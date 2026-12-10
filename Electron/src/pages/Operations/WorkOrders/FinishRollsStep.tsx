import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { InfoPopover } from "@/components/ui/info-popover";
import { loadAllForPicker } from "@/lib/picker-loader";
import { TERIM } from "@/lib/terim";
import { qualityGradeService } from "@/pages/QualityGrades/service";
import { QUALITY_ACTIONS, type FinishGroup } from "./finish-wizard";
import { FinishGroupRow, type FinishRollsModel } from "./FinishGroupRow";
import { Segmented } from "./FinishSegmented";

export interface FinishRollsStepProps {
  model: FinishRollsModel;
  groups: FinishGroup[];
  untouched: { count: number; meters: number };
  /** Devir varsa: yeni kayıt siparişe bağlı kalsın mı. */
  transferLink: { show: boolean; keep: boolean; onChange: (keep: boolean) => void };
}

/** "Toplar ne olacak?" — her grup tek satır, tek bölmeli seçim. Top top ezme ikincil açılırda. */
export function FinishRollsStep({ model, groups, untouched, transferLink }: FinishRollsStepProps) {
  const needGrades = groups.some((g) => {
    const a = model.choices[g.key]?.action;
    return a != null && QUALITY_ACTIONS.includes(a);
  });
  const gradesQ = useQuery({
    queryKey: ["quality-grades", "picker"],
    queryFn: () => loadAllForPicker(qualityGradeService, { sortBy: "sortOrder" }),
    enabled: needGrades,
    staleTime: 5 * 60_000,
  });
  const grades = useMemo(() => gradesQ.data?.data ?? [], [gradesQ.data?.data]);

  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">Toplar ne olacak?</h3>
      <ul className="divide-y rounded-md border">
        {groups.map((g) => (
          <FinishGroupRow key={g.key} g={g} m={model} grades={grades} />
        ))}
        {untouched.count > 0 && (
          <li className="flex items-center gap-1 px-3 py-2 text-sm text-muted-foreground" data-testid="finish-untouched">
            Üretilen {untouched.count} top · dokunulmaz
            <InfoPopover label="Dokunulmaz toplar" desc={untouchedHint()} />
          </li>
        )}
      </ul>
      {transferLink.show && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Yeni {TERIM.terbiyeIsEmri.tekilKucuk}</span>
          <Segmented
            label="Devrin sipariş bağı"
            small
            value={transferLink.keep ? "keep" : "stock"}
            options={[
              { value: "keep", label: "Siparişe bağlı" },
              { value: "stock", label: "Stoğa" },
            ]}
            onChange={(v) => transferLink.onChange(v === "keep")}
          />
        </div>
      )}
    </div>
  );
}

/** Sunucunun `untouched` sayısı: bu kayıtta üretilmiş, depoda ya da sevk edilmiş canlı toplar. */
function untouchedHint(): string {
  return `Bu ${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} ürettiği, depodaki ya da sevk edilmiş toplar. Bu işlem onlara dokunmaz.`;
}
