// =============================================================================
// İŞ EMRİ OLUŞTUR — tek giriş (`/is-emirleri/yeni`, tek iş emri D5)
// =============================================================================
// Adım 1 Nereden → Nereye; seçime göre aşama bölümleri. Zincir ayarı kapalıyken tek aşamaya kilitli (bugünkü sadelik).
// Az soru: dokuma bölümü bugünkü dokuma formunun alanlarıdır (çözgü kartı ürün kartından önerilir); sipariş kalemi
// bir kez seçilir, Ana iş emrinde dokumaya ve terbiyeye birlikte bağlanır.
// =============================================================================
import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Layers, Link2, Paintbrush, Spool } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageBody, PageFooter, PageShell } from "@/components/layout/PageShell";
import { FieldGrid, FormCard } from "@/components/forms/WideFormDialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useFeatureFlags, useDokumaOrderLineLinkRequired } from "@/hooks/usePricingEnabled";
import { flagSettingTrail } from "@/lib/flag-setting-path";
import { IS_EMRI_UST, TERIM } from "@/lib/terim";
import { screenTitle } from "@/components/layout/screen-title";
import { useOperationsVisibilityContext } from "@/pages/Operations/useOperationsVisibility";
import { FabricFields, PartyFields, PlanFields } from "@/pages/Operations/WeavingOrders/WeavingOrderFormFields";
import { WeavingOrderLinesSection } from "@/pages/Operations/WeavingOrders/WeavingOrderLinesSection";
import { weavingOrderFormDefaults, weavingOrderFormSchema, type WeavingOrderFormValues } from "@/pages/Operations/WeavingOrders/schema";
import { useTabsStore } from "@/store/tabs";
import { WEAVING_ORDER_NEW_PATH } from "@/pages/Operations/WorkOrders/oie/nav";
import { IS_EMIRLERI_PATH } from "../paths";
import type { PlanStage } from "../types";
import { StageRangePicker, type StageAvailability } from "./StageRangePicker";
import { WarpingSection } from "./WarpingSection";
import { FinishingSection, useRouteSequences } from "./FinishingSection";
import { PlanPreviewDialog } from "./PlanPreviewDialog";
import { effectiveTo, FINISHING_DEFAULTS, stageRange, WARPING_DEFAULTS, type FinishingValues, type WarpingValues } from "./stages";
import { useCreateSubmit } from "./useCreateSubmit";

/** Ayar satırı anahtarı (`settings-config` FlagDef) — satır yokken yol "Sistem"e düşer, elle yazılmaz. */
export const CHAIN_FLAG_KEY = "workOrderChainEnabled";

/** Zincir ayarı (`isEmri.zincir`, bayrak yanıtında `workOrderChainEnabled`); alanı tanımayan sunucu = kapalı (bugünkü). */
export function useChainEnabled(): boolean {
  const data = useFeatureFlags().data?.data as { [CHAIN_FLAG_KEY]?: unknown } | undefined;
  return data?.[CHAIN_FLAG_KEY] === true;
}

/** Açılışta "Nereden": dokuma açıksa Dokuma, değilse Terbiye, o da yoksa Devere. */
export function initialStage(a: StageAvailability): PlanStage {
  if (a.WEAVING) return "WEAVING";
  if (a.FINISHING) return "FINISHING";
  return "WARPING";
}

export function IsEmriOlusturPage() {
  const ctx = useOperationsVisibilityContext();
  const chainEnabled = useChainEnabled();
  const orderLineRequired = useDokumaOrderLineLinkRequired();
  const available: StageAvailability = { WARPING: ctx.devereEnabled, WEAVING: ctx.dokumaEnabled, FINISHING: ctx.productionEnabled };
  const [range, setRange] = useState<{ from: PlanStage; to: PlanStage }>(() => {
    const s = initialStage(available);
    return { from: s, to: s };
  });
  const to = effectiveTo(range.from, range.to, chainEnabled);
  const stages = stageRange(range.from, to);
  const [warping, setWarping] = useState<WarpingValues>(WARPING_DEFAULTS);
  const [finishing, setFinishing] = useState<FinishingValues>(FINISHING_DEFAULTS);
  const [notes, setNotes] = useState("");
  const weavingForm = useForm<WeavingOrderFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(weavingOrderFormSchema as any) as unknown as Resolver<WeavingOrderFormValues>,
    defaultValues: weavingOrderFormDefaults,
  });
  const routeStepSequences = useRouteSequences(finishing.routeTemplateId);
  const navigateActive = useTabsStore((st) => st.navigateActive);
  const s = useCreateSubmit({ stages, weavingForm, warping, finishing, notes, routeStepSequences });
  const multi = stages.length > 1 || s.mode === "PLAN";
  return (
    <PageShell>
      <PageHeader title={screenTitle("/is-emirleri/yeni")} description="Nereden başlayıp nereye kadar gideceğini seç; yalnız gereken alanlar sorulur." parent={{ label: IS_EMRI_UST.genel.cogul, to: IS_EMIRLERI_PATH }} />
      <PageBody className="bg-muted/40 px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-[90rem] flex-col gap-5">
          <FormCard title="Nereden → Nereye" icon={ArrowRight}>
            <StageRangePicker from={range.from} to={to} onChange={(from, t) => setRange({ from, to: t })} available={available} chainEnabled={chainEnabled} chainOffPath={flagSettingTrail(CHAIN_FLAG_KEY)} />
          </FormCard>
          {stages.includes("WARPING") && (
            <FormCard title="Devere" icon={Layers} note="leventler stoğa planlanır; zincirde dokumaya ayrılır">
              <WarpingSection value={warping} onChange={setWarping} />
            </FormCard>
          )}
          {stages.includes("WEAVING") && (
            <FormCard title="Dokuma" icon={Spool} note="ne dokunacak, ne kadar, kimde"
              aside={s.mode === "WEAVING_ORDER" ? (
                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" data-testid="weaving-templates-link" onClick={() => navigateActive(WEAVING_ORDER_NEW_PATH)}>
                  Özel dokuma şablonları
                </Button>
              ) : undefined}>
              <FieldGrid cols={4}>
                <FabricFields form={weavingForm} />
                <PartyFields form={weavingForm} />
                <PlanFields form={weavingForm} />
              </FieldGrid>
            </FormCard>
          )}
          {s.mode === "WORK_ORDER" && (
            <FormCard title={TERIM.terbiyeIsEmri.tekil} icon={Paintbrush}>
              <p className="text-muted-foreground text-sm" data-testid="finishing-legacy-note">
                Terbiye formu ayrı sayfada açılır; devam etmek için Devam'a basın.
              </p>
            </FormCard>
          )}
          {multi && stages.includes("FINISHING") && (
            <FormCard title="Terbiye" icon={Paintbrush} note="tambura kadar rota">
              <FinishingSection value={finishing} onChange={setFinishing} />
            </FormCard>
          )}
          {stages.includes("WEAVING") && (
            <FormCard title="Sipariş bağı" icon={Link2} note={multi ? "bir kez seçilir; bütün aşamalara bağlanır" : undefined}>
              <WeavingOrderLinesSection form={weavingForm} initialLines={[]} required={orderLineRequired} />
            </FormCard>
          )}
          {multi && (
            <FormCard title={noteTitle(stages.length)}>
              <Textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={noteTitle(stages.length)} />
            </FormCard>
          )}
          {s.problems.length > 0 && (
            <ul className="text-destructive list-disc pl-5 text-sm" data-testid="create-problems">
              {s.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </div>
      </PageBody>
      <PageFooter>
        <span className="text-muted-foreground mr-auto text-xs" data-testid="create-mode">{modeText(s.mode, stages.length)}</span>
        <Button onClick={s.submit} disabled={s.busy || stages.length === 0} data-testid="create-submit">
          {s.mode === "WORK_ORDER" ? "Devam" : s.mode === "PLAN" ? "Önizle ve oluştur" : "Oluştur"}
        </Button>
      </PageFooter>
      {s.pending && <PlanPreviewDialog preview={s.pending.preview} busy={s.busy} onCancel={s.cancelPending} onConfirm={s.confirmPlan} />}
    </PageShell>
  );
}

/** Tek aşama (yalnız devere) kullanıcıya "ana iş emri" olarak görünmez — o dil yalnız zincirde. */
function noteTitle(n: number): string {
  return n > 1 ? `${IS_EMRI_UST.ana.cumleBasi.yalin} notu` : "Not";
}

function modeText(mode: ReturnType<typeof useCreateSubmit>["mode"], n: number): string {
  if (mode === "PLAN") return n > 1 ? `${n} aşamalı ${IS_EMRI_UST.ana.cumleBasi.yalin} — önce özet gösterilir` : `Devere ${IS_EMRI_UST.genel.tekilKucuk} — önce özet gösterilir`;
  return "Tek aşama";
}
