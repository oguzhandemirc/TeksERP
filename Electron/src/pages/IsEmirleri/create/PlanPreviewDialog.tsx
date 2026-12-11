// Ana iş emri önizlemesi: sunucunun aşama özetleri + uyarılar; onayla gerçek oluşturma.
import { AlertTriangle } from "lucide-react";
import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import { STAGE_LABEL } from "../labels";
import type { PlanPreview } from "../types";
import { IS_EMRI_UST } from "@/lib/terim";

interface Props {
  preview: PlanPreview;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<unknown>;
}

export function PlanPreviewDialog({ preview, busy, onCancel, onConfirm }: Props) {
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onCancel()}
      title={`${IS_EMRI_UST.ana.cumleBasi.yalin} oluşturulsun mu?`}
      description={`Aşağıdaki ${IS_EMRI_UST.genel.cogulKucuk} tek seferde açılır.`}
      confirmLabel="Oluştur"
      cancelLabel="Geri dön"
      isPending={busy}
      onConfirm={() => onConfirm().then(() => undefined)}
    >
      <ul className="space-y-2" data-testid="plan-preview">
        {preview.stages.map((s) => (
          <li key={s.stage} className="rounded-md border border-card-border p-2 text-sm">
            <span className="font-semibold">{STAGE_LABEL[s.stage]}:</span> {s.summary}
          </li>
        ))}
        {preview.warnings.map((w) => (
          <li key={w} className="flex items-start gap-1.5 text-sm text-warning-soft-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {w}
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}
