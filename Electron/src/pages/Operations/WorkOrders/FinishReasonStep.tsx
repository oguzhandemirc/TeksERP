import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ReasonPreset } from "@/pages/ReasonPresets/service";
import { MIN_FINISH_REASON } from "./finish-wizard";

export interface PickedReason {
  code: string | null;
  text: string;
}

/** "Diğer" — katalogda yoksa sihirbaz kendisi ekler (kodsuz, kısa metin zorunlu). */
const OTHER = "__other__";

function needsText(presets: ReasonPreset[], code: string): boolean {
  return Boolean(presets.find((p) => p.code === code)?.requiresText);
}

interface ReasonStepProps {
  question: string;
  presets: ReasonPreset[];
  value: PickedReason | null;
  /** Katalogda metin isteyen ("Diğer") seçenek yoksa kodsuz serbest metin seçeneği eklenir. */
  addOther: boolean;
  onPick: (r: PickedReason) => void;
}

/**
 * Tek soru + büyük seçenek düğmeleri (sebep kataloğu, ızgara). Metin istemeyen seçenek tıklanınca
 * doğrudan sonraki adıma geçer; "Diğer" / metin isteyen seçenekte kısa alan + İleri çıkar.
 */
export function FinishReasonStep({ question, presets, value, addOther, onPick }: ReasonStepProps) {
  const [sel, setSel] = useState<string | null>(value ? (value.code ?? OTHER) : null);
  const [text, setText] = useState(value && (value.code === null || needsText(presets, value.code)) ? value.text : "");
  const chosen = presets.find((p) => p.code === sel) ?? null;
  const askText = sel === OTHER || Boolean(chosen?.requiresText);
  const textOk = text.trim().length >= MIN_FINISH_REASON;

  const pick = (p: ReasonPreset) => {
    setSel(p.code);
    if (!p.requiresText) onPick({ code: p.code, text: p.fullText ?? p.label });
  };
  const submitText = () => {
    if (!textOk) return;
    if (sel === OTHER) onPick({ code: null, text: text.trim() });
    else if (chosen) onPick({ code: chosen.code, text: text.trim() });
  };

  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">{question}</h3>
      <div className="grid grid-cols-3 gap-2">
        {presets.map((p) => (
          <ChoiceButton key={p.code} selected={sel === p.code} onClick={() => pick(p)}>
            {p.label}
          </ChoiceButton>
        ))}
        {addOther && (
          <ChoiceButton selected={sel === OTHER} onClick={() => setSel(OTHER)}>
            Diğer
          </ChoiceButton>
        )}
      </div>
      {askText && (
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            aria-label="Kısa açıklama"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && textOk) submitText();
            }}
            placeholder="Kısaca yaz"
          />
          <Button type="button" disabled={!textOk} onClick={submitText}>
            İleri
          </Button>
        </div>
      )}
    </div>
  );
}

interface FreeReasonProps {
  question: string;
  suggestions: readonly string[];
  value: string;
  onSubmit: (text: string) => void;
}

/**
 * Genel sebep — kısa serbest metin (katalog yok). Öneri düğmeleri YALNIZ metni doldurur;
 * kod taşımaz, doğrudan ilerlemez (operatör metni düzeltebilir).
 */
export function FinishFreeReasonStep({ question, suggestions, value, onSubmit }: FreeReasonProps) {
  const [text, setText] = useState(value);
  const textOk = text.trim().length >= MIN_FINISH_REASON;
  const submit = () => {
    if (textOk) onSubmit(text.trim());
  };
  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">{question}</h3>
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          aria-label="Sebep"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="Kısaca yaz"
        />
        <Button type="button" disabled={!textOk} onClick={submit}>
          İleri
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Hazır sebepler">
        {suggestions.map((s) => (
          <Button key={s} type="button" size="sm" variant="outline" onClick={() => setText(s)}>
            {s}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Sihirbazın büyük seçenek düğmesi; seçili olan dolu + halkalı. Renk tema değişkenlerinden. */
export function ChoiceButton({
  selected,
  onClick,
  className,
  children,
}: {
  selected?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected ?? false}
      onClick={onClick}
      className={cn(
        "min-h-12 rounded-md border px-4 py-3 text-left text-sm font-semibold shadow-sm transition-colors",
        selected
          ? "border-primary bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2"
          : "bg-card hover:bg-accent hover:text-accent-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
