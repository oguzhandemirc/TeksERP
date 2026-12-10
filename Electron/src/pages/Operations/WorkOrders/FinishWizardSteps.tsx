import { Button } from "@/components/ui/button";
import { InfoPopover } from "@/components/ui/info-popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ChoiceButton, FinishFreeReasonStep, FinishReasonStep, type PickedReason } from "./FinishReasonStep";
import { FinishRollsStep } from "./FinishRollsStep";
import type { FinishRollsModel } from "./FinishGroupRow";
import { allDecided, metersComplete, anyDecision, type FinishMode, type FinishPreview } from "./finish-wizard";
import { FINISH_REASON_SUGGESTIONS, summaryLines } from "./finish-wizard-text";
import type { FinishWizardState } from "./useFinishWizard";

/** Seçilemeyen yolun düğmesi ÇİZİLMEZ; nedeni sorunun yanındaki ⓘ içinde. */
function ModeStep({ preview, onPick }: { preview: FinishPreview; onPick: (m: FinishMode) => void }) {
  const blocked = [!preview.canClose && preview.closeBlockReason, !preview.canCancel && preview.cancelBlockReason]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-1 text-base font-semibold">
        Üretim bitti mi?
        {blocked && <InfoPopover label="Neden seçilemiyor" desc={blocked} />}
      </h3>
      <div className={cn("grid gap-3", preview.canClose && preview.canCancel ? "grid-cols-2" : "grid-cols-1")}>
        {preview.canClose && (
          <ChoiceButton className="min-h-20 text-base" onClick={() => onPick("CLOSE")}>
            Bitti
          </ChoiceButton>
        )}
        {preview.canCancel && (
          <ChoiceButton className="min-h-20 text-base" onClick={() => onPick("CANCEL")}>
            Vazgeçildi
          </ChoiceButton>
        )}
      </div>
    </div>
  );
}

function SummaryStep({ lines, untouched, reason }: { lines: string[]; untouched: number; reason: string }) {
  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">Onayla</h3>
      <ul className="space-y-1 text-sm" data-testid="finish-summary">
        {lines.length === 0 && <li>Karar bekleyen top yok</li>}
        {lines.map((l) => (
          <li key={l} className="font-medium">
            {l}
          </li>
        ))}
        {untouched > 0 && <li className="text-muted-foreground">Üretilen {untouched} top · dokunulmaz</li>}
      </ul>
      <div className="border-t pt-2 text-sm text-muted-foreground">Sebep: {reason}</div>
    </div>
  );
}

export function StepDots({ count, index }: { count: number; index: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Adım ${index + 1} / ${count}`} role="img">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 rounded-full transition-all",
            i === index ? "w-6 bg-primary" : i < index ? "w-1.5 bg-primary/60" : "w-1.5 bg-muted-foreground/30",
          )}
        />
      ))}
    </div>
  );
}

/**
 * Hatalı kayıt sebebinde elle yazılan metin (Diğer / metin isteyen kod) genel sebebe ön dolar:
 * sunucu topun metnine genel sebebi yazar, yazılan açıklama kaybolmasın.
 */
function typedText(r: PickedReason | null, presets: { code: string; requiresText: boolean }[]): string {
  if (!r) return "";
  const typed = r.code === null || presets.some((p) => p.code === r.code && p.requiresText);
  return typed ? r.text : "";
}

function rollsModel(s: FinishWizardState, mode: FinishMode): FinishRollsModel {
  const set = s.setAnswers;
  return {
    mode,
    choices: s.answers.choices,
    overrides: s.answers.overrides,
    meters: s.answers.meters,
    onChoice: (key, c) => set((a) => ({ ...a, choices: { ...a.choices, [key]: c } })),
    onOverride: (rid, d) =>
      set((a) => {
        const next = { ...a.overrides };
        if (d?.action) next[rid] = { ...d, action: d.action };
        else delete next[rid];
        return { ...a, overrides: next };
      }),
    onMeter: (rid, text) => set((a) => ({ ...a, meters: { ...a.meters, [rid]: text } })),
  };
}

function ReasonBody({ s, preview, mode }: { s: FinishWizardState; preview: FinishPreview; mode: FinishMode }) {
  const goNext = () => s.setStep(s.steps[s.idx + 1] ?? s.current ?? null);
  const pick = (field: "scrapReason" | "cancelReason") => (r: PickedReason) => {
    s.setAnswers((a) => ({ ...a, [field]: r }));
    goNext();
  };
  if (s.current === "scrapReason" || s.current === "cancelReason") {
    const scrap = s.current === "scrapReason";
    const presets = scrap ? s.scrapPresets : s.cancelPresets;
    return (
      <FinishReasonStep
        key={s.current}
        question={scrap ? "Fire neden?" : "Hatalı kayıt neden?"}
        presets={presets}
        value={scrap ? s.answers.scrapReason : s.answers.cancelReason}
        addOther={!presets.some((p) => p.requiresText)}
        onPick={pick(s.current)}
      />
    );
  }
  if (s.current === "reason") {
    return (
      <FinishFreeReasonStep
        key="reason"
        question={mode === "CLOSE" ? "Neden kapatılıyor?" : "Neden iptal ediliyor?"}
        suggestions={FINISH_REASON_SUGGESTIONS}
        value={s.answers.reason ?? typedText(s.answers.cancelReason, s.cancelPresets)}
        onSubmit={(t) => {
          s.setAnswers((a) => ({ ...a, reason: t }));
          goNext();
        }}
      />
    );
  }
  return <SummaryStep lines={summaryLines(mode, preview.groups, s.answers)} untouched={preview.untouched.count} reason={s.answers.reason ?? ""} />;
}

/** Etkin adımın gövdesi: yükleniyor/hata · yol seçimi · toplar · sebepler · özet. */
export function FinishWizardBody({ s }: { s: FinishWizardState }) {
  const { preview, mode } = s;
  if (!preview) {
    return s.previewQ.isError ? (
      <div className="space-y-2 text-sm">
        <div className="font-medium text-destructive">Yüklenemedi.</div>
        <Button type="button" size="sm" onClick={() => void s.previewQ.refetch()}>
          Yeniden dene
        </Button>
      </div>
    ) : (
      <Skeleton className="h-32 w-full" />
    );
  }
  if (s.current === "mode") {
    const chooseMode = (m: FinishMode) => {
      // Yol değişince kararlar sıfırlanır (izinli seçenekler yola göre değişir).
      s.setAnswers((a) => (m === a.mode ? a : { ...a, mode: m, choices: {}, overrides: {} }));
      s.setStep(s.steps[s.idx + 1] ?? null);
    };
    return <ModeStep preview={preview} onPick={chooseMode} />;
  }
  if (!mode) return null;
  if (s.current === "rolls") {
    const keep = s.answers.keepOrderLink ?? preview.orderLinked;
    const show = mode === "CLOSE" && anyDecision(preview.groups, s.answers, "TRANSFER");
    return (
      <FinishRollsStep
        model={rollsModel(s, mode)}
        groups={preview.groups}
        untouched={preview.untouched}
        transferLink={{ show, keep, onChange: (v) => s.setAnswers((a) => ({ ...a, keepOrderLink: v })) }}
      />
    );
  }
  return <ReasonBody s={s} preview={preview} mode={mode} />;
}

/** Alt şerit: Geri · İleri (toplar adımı) · onay (özet). Ölçülmemiş top metresi girilmeden ilerlenmez. */
export function FinishWizardFooter({ s }: { s: FinishWizardState }) {
  const { preview, current, idx, finishMut, mode } = s;
  if (!(idx > 0 || current === "rolls" || current === "summary")) return null;
  const metersOk = Boolean(preview && metersComplete(preview.groups, s.answers, s.answers.meters));
  return (
    <div className="flex shrink-0 items-center gap-2 border-t px-6 py-3">
      {idx > 0 && (
        <Button type="button" variant="outline" onClick={() => s.setStep(s.steps[idx - 1] ?? current ?? null)} disabled={finishMut.isPending}>
          Geri
        </Button>
      )}
      <span className="flex-1" />
      {current === "rolls" && (
        <Button
          type="button"
          disabled={!preview || !allDecided(preview.groups, s.answers.choices) || !metersOk}
          onClick={() => s.setStep(s.steps[idx + 1] ?? current)}
        >
          İleri
        </Button>
      )}
      {current === "summary" && (
        <Button type="button" variant="destructive" disabled={finishMut.isPending || !s.answers.reason || !metersOk} onClick={() => finishMut.mutate()}>
          {finishMut.isPending ? "İşleniyor…" : mode === "CLOSE" ? "Onayla ve kapat" : "İptal et"}
        </Button>
      )}
    </div>
  );
}
