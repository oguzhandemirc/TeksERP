import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BulkCancelDialog, type BulkCancelView } from "@/components/operations/BulkCancelDialog";
import { Textarea } from "@/components/ui/textarea";
import { TERIM } from "@/lib/terim";
import { workOrderService } from "./service";
import type { WorkOrder } from "./types";
import { CANCEL_REASON_PRESETS, MIN_REASON_LENGTH } from "./cancelDecisions";
import { loadWoCancelPlan, type WoBlocked, type WoPlanned } from "./bulk-cancel";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** İptal hedefi — seçimdeki sırayla. */
  workOrders: WorkOrder[];
  /** Koşu bittiğinde — seçim temizlenir. */
  onDone?: () => void;
}

const VIEW: BulkCancelView<WorkOrder, WoPlanned, WoBlocked> = {
  get noun() { return TERIM.terbiyeIsEmri.tekilKucuk; },
  plannedTarget: (p) => p.wo,
  blockedTarget: (b) => b.wo,
  blockedReason: (b) => b.reason,
  label: (wo) => (
    <>
      <span className="font-mono font-semibold">{wo.workOrderNumber}</span>{" "}
      <span className="text-muted-foreground">{wo.targetItem?.name ?? ""}</span>
    </>
  ),
  labelText: (wo) => wo.workOrderNumber,
  plannedDetail: (p) =>
    p.rollCount > 0 || p.travelerCardCount > 0
      ? `${p.rollCount} top stoğa döner · ${p.travelerCardCount} refakat kartı geçersizleşir`
      : null,
};

function ReasonField({ reason, setReason }: { reason: string; setReason: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium">Gerekçe (seçilen bütün kayıtlara yazılır)</span>
        {CANCEL_REASON_PRESETS.map((p) => (
          <button key={p} type="button" onClick={() => setReason(p)} className="rounded-badge border px-1.5 py-0.5 text-[11px] hover:bg-muted">
            {p}
          </button>
        ))}
      </div>
      <Textarea
        rows={2}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        placeholder="En az 3 karakter"
        className="text-xs"
        aria-label="Gerekçe"
      />
    </div>
  );
}

/**
 * TOPLU İŞ EMRİ İPTALİ: iptal edilecek ve edilemeyecek HER iş emri listelenir, kayıt başına
 * seçim kutusu; gerekçe BİR KEZ sorulur. Top kararı istemeyenler iptal edilir.
 */
export function WorkOrderBulkCancelDialog({ open, onOpenChange, workOrders, onDone }: Props) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <BulkCancelDialog<WorkOrder, WoPlanned, WoBlocked>
      open={open}
      onOpenChange={onOpenChange}
      targets={workOrders}
      view={VIEW}
      description={`Bu işlem geri alınamaz. İptal edilecek ve edilemeyecek ${TERIM.terbiyeIsEmri.cogulKucuk} tek tek listelendi; istemediğiniz satırın işaretini kaldırın. Toplar varsayılan kararla stoğa döner; top kararı gereken kaydı tek başına iptal edin.`}
      previewKey="work-order-bulk-cancel-preview"
      loadPlan={loadWoCancelPlan}
      reasonSlot={<ReasonField reason={reason} setReason={setReason} />}
      reasonReady={reason.trim().length >= MIN_REASON_LENGTH}
      runOne={(p) => workOrderService.cancelWithDecisions(p.wo.id, { reason: reason.trim() }, { quiet: true })}
      onDone={() => {
        void qc.invalidateQueries({ queryKey: ["work-orders"] });
        void qc.invalidateQueries({ queryKey: ["orders"] });
        onDone?.();
      }}
    />
  );
}
