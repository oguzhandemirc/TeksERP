// =============================================================================
// İŞ EMRİ OLUŞTUR — gönderim: tek aşama dokuma = bugünkü uç + bugünkü gövde (`buildPayload`, bayt-eşit);
// tek aşama terbiye = bugünkü tam form sayfası; devere / çok aşama = preview → onay → Ana iş emri create.
// =============================================================================
// Token MANTIKSAL DENEME başına (`useAttemptToken`): preview yazmaz, aynı token create'e gider; belirsiz hatada yapışır.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { UseFormReturn } from "react-hook-form";
import { useAttemptToken } from "@/lib/attemptToken";
import { useTabsStore } from "@/store/tabs";
import { weavingOrderService } from "@/pages/Operations/WeavingOrders/service";
import { buildPayload, WEAVING_ORDERS_QUERY_KEY } from "@/pages/Operations/WeavingOrders/useWeavingOrderMutations";
import type { WeavingOrderFormValues } from "@/pages/Operations/WeavingOrders/schema";
import { WORK_ORDER_NEW_PATH } from "@/pages/Operations/WorkOrders/oie/nav";
import { IS_EMIRLERI_QUERY_KEY, isEmriService } from "../service";
import { anaIsEmriPath } from "../paths";
import type { PlanBody, PlanPreview, PlanStage } from "../types";
import { buildPlanBody, finishingErrors, submitMode, warpingErrors, type FinishingValues, type WarpingValues } from "./stages";
import { IS_EMRI_UST } from "@/lib/terim";

interface Input {
  stages: PlanStage[];
  weavingForm: UseFormReturn<WeavingOrderFormValues>;
  warping: WarpingValues;
  finishing: FinishingValues;
  notes: string;
  routeStepSequences: number[];
}

export interface PendingPlan {
  body: PlanBody;
  preview: PlanPreview;
}

export function useCreateSubmit(i: Input) {
  const qc = useQueryClient();
  const navigateActive = useTabsStore((s) => s.navigateActive);
  const attempt = useAttemptToken();
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingPlan | null>(null);
  const mode = submitMode(i.stages);

  const guard = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    try {
      const out = await fn();
      return out;
    } catch (e) {
      attempt.onFailure(e); // toast apiClient'ta
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const submitWeaving = (v: WeavingOrderFormValues) =>
    guard(async () => {
      const res = await weavingOrderService.create(buildPayload(v), attempt.token());
      attempt.onSuccess();
      toast.success(res.message ?? "Dokuma iş emri oluşturuldu.");
      void qc.invalidateQueries({ queryKey: [WEAVING_ORDERS_QUERY_KEY] });
      void qc.invalidateQueries({ queryKey: [IS_EMIRLERI_QUERY_KEY] });
      navigateActive(`/operations/weaving-orders?search=${encodeURIComponent(res.data.weavingOrderNumber)}`);
    });

  const previewPlan = async (weavingValues: WeavingOrderFormValues) => {
    const errs = [
      ...(i.stages.includes("WARPING") ? warpingErrors(i.warping) : []),
      ...(i.stages.includes("FINISHING") ? finishingErrors(i.finishing) : []),
    ];
    setProblems(errs);
    if (errs.length > 0) return;
    const body = buildPlanBody({ clientToken: attempt.token(), stages: i.stages, notes: i.notes, warping: i.warping, weaving: weavingValues, finishing: i.finishing, routeStepSequences: i.routeStepSequences });
    const preview = await guard(() => isEmriService.previewPlan(body));
    if (preview) setPending({ body, preview });
  };

  const confirmPlan = () =>
    guard(async () => {
      if (!pending) return;
      // Token denemeden okunur: kesin 4xx (ör. 409 CLIENT_TOKEN_COLLISION) sonrası yeni token, belirsiz hatada aynısı.
      const res = await isEmriService.createPlan({ ...pending.body, clientToken: attempt.token() });
      attempt.onSuccess();
      setPending(null);
      // Zarfın `warnings`i apiClient yanıt interceptor'ında GENEL basılır (serverNotes tek kaynak); burada ikinci tost yok.
      toast.success(res.message ?? `${IS_EMRI_UST.ana.cumleBasi.yalin} ${res.data.plan.planNumber} oluşturuldu.`);
      for (const k of [IS_EMIRLERI_QUERY_KEY, WEAVING_ORDERS_QUERY_KEY, "work-orders", "warp-beams"]) void qc.invalidateQueries({ queryKey: [k] });
      navigateActive(anaIsEmriPath(res.data.plan.id));
    });

  /** Formun "Devam" düğmesi: moda göre doğru yol. Dokuma içeren her yolda dokuma alanları önce doğrulanır. */
  const submit = () => {
    if (mode === "WORK_ORDER") return navigateActive(WORK_ORDER_NEW_PATH);
    if (mode === "WEAVING_ORDER") return void i.weavingForm.handleSubmit((v) => void submitWeaving(v))();
    if (i.stages.includes("WEAVING")) return void i.weavingForm.handleSubmit((v) => void previewPlan(v))();
    return void previewPlan(i.weavingForm.getValues());
  };

  return { mode, submit, busy, problems, pending, cancelPending: () => setPending(null), confirmPlan };
}
