// Bitirme sihirbazının durumu, sorguları ve yazımı — kabuk (`WorkOrderFinishWizard`) yalnız çizer.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { reasonPresetService, type ReasonPreset } from "@/pages/ReasonPresets/service";
import { workOrderService } from "./service";
import type { PickedReason } from "./FinishReasonStep";
import {
  buildFinishPayload,
  defaultChoices,
  stepsFor,
  type FinishMode,
  type FinishPreview,
  type FinishStep,
  type GroupChoices,
  type MeterInputs,
  type RollOverrides,
} from "./finish-wizard";
import { finishErrorCode, finishErrorMessage, finishSuccessText } from "./finish-wizard-text";

export interface FinishWizardArgs {
  open: boolean;
  workOrderId: string | null;
  onFinished?: () => void;
  onOpenChange: (open: boolean) => void;
}

interface Answers {
  mode: FinishMode | null;
  choices: GroupChoices;
  overrides: RollOverrides;
  meters: MeterInputs;
  keepOrderLink: boolean | null;
  scrapReason: PickedReason | null;
  cancelReason: PickedReason | null;
  reason: string | null;
}

const EMPTY: Answers = {
  mode: null,
  choices: {},
  overrides: {},
  meters: {},
  keepOrderLink: null,
  scrapReason: null,
  cancelReason: null,
  reason: null,
};

function sortedPresets(all: ReasonPreset[] | undefined, kind: "ROLL_SCRAP" | "ROLL_CANCEL"): ReasonPreset[] {
  return (all ?? []).filter((p) => p.kind === kind).sort((a, b) => a.sortOrder - b.sortOrder);
}

function usePreviewQueries(open: boolean, workOrderId: string | null) {
  const previewQ = useQuery({
    queryKey: ["work-order-finish-preview", workOrderId],
    queryFn: () => workOrderService.getFinishPreview(workOrderId as string),
    enabled: open && Boolean(workOrderId),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const presetsQ = useQuery({
    queryKey: ["reason-presets", "finish"],
    queryFn: () => reasonPresetService.list(false),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  return {
    previewQ,
    preview: previewQ.data?.data as FinishPreview | undefined,
    scrapPresets: sortedPresets(presetsQ.data, "ROLL_SCRAP"),
    cancelPresets: sortedPresets(presetsQ.data, "ROLL_CANCEL"),
  };
}

/** Önizleme geldi/yenilendi: yeni grup varsayılanını alır, artık olmayan grubun ve topun kararı düşer. */
function useSyncWithPreview(preview: FinishPreview | undefined, mode: FinishMode | null, set: (f: (a: Answers) => Answers) => void) {
  useEffect(() => {
    if (!preview || !mode) return;
    const defs = defaultChoices(preview.groups, mode);
    const alive = new Set(preview.groups.flatMap((g) => g.rollIds));
    set((a) => ({
      ...a,
      choices: Object.fromEntries(Object.keys(defs).map((k) => [k, a.choices[k] ?? defs[k]!])),
      overrides: Object.fromEntries(Object.entries(a.overrides).filter(([rid]) => alive.has(rid))),
    }));
  }, [preview, mode, set]);
}

export function useFinishWizard({ open, workOrderId, onFinished, onOpenChange }: FinishWizardArgs) {
  const qc = useQueryClient();
  const [step, setStep] = useState<FinishStep | null>(null);
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const q = usePreviewQueries(open, workOrderId);
  const { preview } = q;

  // Her açılışta / başka kayıtta sıfırdan.
  useEffect(() => {
    if (!open) return;
    setStep(null);
    setAnswers(EMPTY);
  }, [open, workOrderId]);

  // Üretim yoksa yol iptaldir (ilk soru atlanır).
  const mode: FinishMode | null = preview?.noProduction ? "CANCEL" : answers.mode;
  useSyncWithPreview(preview, mode, setAnswers);

  const steps = useMemo(() => (preview ? stepsFor(preview, answers) : []), [preview, answers]);
  const current: FinishStep | undefined = step && steps.includes(step) ? step : steps[0];
  const idx = current ? steps.indexOf(current) : 0;

  const finishMut = useMutation({
    mutationFn: () =>
      workOrderService.finish(
        workOrderId as string,
        buildFinishPayload({
          ...answers,
          mode: mode as FinishMode,
          preview: preview as FinishPreview,
          reason: answers.reason ?? "",
          reasonCode: answers.cancelReason?.code ?? null,
          scrapReasonCode: answers.scrapReason?.code ?? null,
          scrapReasonText: answers.scrapReason?.text ?? null,
          keepOrderLink: answers.keepOrderLink ?? undefined,
        }),
      ),
    onSuccess: (res) => {
      toast.success(res.message ?? finishSuccessText(mode ?? "CANCEL"));
      for (const key of [["work-orders"], ["orders"], ["rolls"]]) void qc.invalidateQueries({ queryKey: key });
      if (workOrderId) {
        void qc.invalidateQueries({ queryKey: ["work-order-detail", workOrderId] });
        void qc.invalidateQueries({ queryKey: ["work-order-branches", workOrderId] });
      }
      onFinished?.();
      onOpenChange(false);
    },
    onError: (err) => {
      if (finishErrorCode(err) === "FINISH_SCOPE_CHANGED") {
        toast.info("Toplar değişmiş — liste yenilendi.");
        void q.previewQ.refetch();
        setStep("rolls");
        return;
      }
      // eslint-disable-next-line yerel/mutation-onerror-toast -- istek `suppressErrorToast` taşır: sunucu cümlesi TEK toast
      toast.error(finishErrorMessage(err));
    },
  });

  return { ...q, answers, setAnswers, mode, steps, current, idx, setStep, finishMut };
}

export type FinishWizardState = ReturnType<typeof useFinishWizard>;
