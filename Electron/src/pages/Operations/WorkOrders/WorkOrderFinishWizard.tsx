import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FinishWizardBody, FinishWizardFooter, StepDots } from "./FinishWizardSteps";
import { finishTitle } from "./finish-wizard-text";
import { useFinishWizard } from "./useFinishWizard";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workOrderId: string | null;
  workOrderNumber?: string;
  /** Bitirme başarılı olunca (pencere kendini kapatır). */
  onFinished?: () => void;
}

/**
 * Bitirme sihirbazı — iptal ve kapatmanın TEK kapısı. Her adımda tek soru, büyük seçenekler;
 * toplar nerede olursa olsun (istasyon / fason) grup grup karar alınır; sunucu önizlemeyle
 * aynı sınıflayıcıyı kullanır. Geniş pencere: grup satırları kaydırmadan sığsın.
 */
export function WorkOrderFinishWizard({ open, onOpenChange, workOrderId, workOrderNumber, onFinished }: Props) {
  const s = useFinishWizard({ open, workOrderId, onFinished, onOpenChange });
  const title = workOrderNumber ?? s.preview?.workOrderNumber;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-2 border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {finishTitle()}
            {title && <span className="whitespace-nowrap font-mono text-sm text-muted-foreground">{title}</span>}
          </DialogTitle>
          <DialogDescription className="sr-only">Adım adım kapat ya da iptal et.</DialogDescription>
          {s.steps.length > 1 && <StepDots count={s.steps.length} index={s.idx} />}
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <FinishWizardBody s={s} />
        </div>
        <FinishWizardFooter s={s} />
      </DialogContent>
    </Dialog>
  );
}
