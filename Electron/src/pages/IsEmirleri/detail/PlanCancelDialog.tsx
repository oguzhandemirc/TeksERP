// Ana iş emri iptali — yıkıcı işlem: önce sunucu önizlemesi, etkilenen HER alt belge listelenir, kayıt kayıt seçilir.
// Başlamış alt belgeler (blocking) seçilemez ve listede nedeniyle görünür; sunucu yine 409 ile reddeder.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { IS_EMIRLERI_QUERY_KEY, isEmriService, PLAN_DETAIL_QUERY_KEY } from "../service";
import { kindLabel } from "../labels";
import type { PlanCancelRow } from "../types";
import { IS_EMRI_UST } from "@/lib/terim";

interface Props {
  planId: string;
  planNumber: string;
  onClose: () => void;
}

export function PlanCancelDialog({ planId, planNumber, onClose }: Props) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [PLAN_DETAIL_QUERY_KEY, planId, "cancel-preview"], queryFn: () => isEmriService.cancelPreview(planId), staleTime: 0 });
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState("");
  // Varsayılan: iptal edilebilenlerin hepsi seçili; kullanıcı tek tek çıkarır.
  useEffect(() => {
    if (q.data) setPicked(new Set(q.data.cancellable.map((r) => r.id)));
  }, [q.data]);
  const cancel = useMutation({
    mutationFn: () => isEmriService.cancelPlan(planId, [...picked], reason.trim()),
    onSuccess: (res) => {
      toast.success(res.data?.planCancelled ? `${IS_EMRI_UST.ana.cumleBasi.yalin} iptal edildi.` : `Seçilen ${IS_EMRI_UST.genel.cogulKucuk} iptal edildi.`);
      void qc.invalidateQueries({ queryKey: [PLAN_DETAIL_QUERY_KEY, planId] });
      void qc.invalidateQueries({ queryKey: [IS_EMIRLERI_QUERY_KEY] });
      onClose();
    },
  });
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const blocking = q.data?.blocking ?? [];
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${planNumber} iptal edilsin mi?`}
      description={`İptal edilecek ${IS_EMRI_UST.genel.cogulCekimKucuk.belirtme} seçin. Başlamış olanlar iptal edilemez.`}
      confirmLabel={`Seçilen ${picked.size} ${IS_EMRI_UST.genel.cekimKucuk.belirtme} iptal et`}
      cancelLabel="Vazgeç"
      destructive
      confirmDisabled={picked.size === 0 || q.isLoading || blocking.length > 0 || reason.trim() === ""}
      isPending={cancel.isPending}
      onConfirm={() => cancel.mutateAsync().then(() => undefined)}
    >
      {q.isLoading && <p className="text-muted-foreground text-sm">Etkilenen kayıtlar okunuyor…</p>}
      {q.isError && <p className="text-destructive text-sm">Önizleme okunamadı; iptal yapılamaz.</p>}
      <ul className="space-y-1" data-testid="cancel-preview">
        {(q.data?.cancellable ?? []).map((r) => (
          <CancelRow key={r.id} r={r} checked={picked.has(r.id)} onToggle={() => toggle(r.id)} />
        ))}
        {blocking.map((r) => (
          <CancelRow key={r.id} r={r} blocked />
        ))}
      </ul>
      <label className="mt-3 block space-y-1 text-sm">
        <span className="font-medium">İptal sebebi <span className="text-destructive">*</span></span>
        <Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="İptal sebebi" data-testid="cancel-reason" />
      </label>
      {blocking.length > 0 && (
        <p className="text-destructive mt-2 text-xs" data-testid="cancel-blocking-note">
          Başlamış {blocking.length} {IS_EMRI_UST.genel.tekilKucuk} var; önce onları kendi ekranından kapatın ya da iptal edin.
        </p>
      )}
    </ConfirmDialog>
  );
}

function CancelRow({ r, checked = false, onToggle, blocked = false }: { r: PlanCancelRow; checked?: boolean; onToggle?: () => void; blocked?: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-md border border-card-border px-2 py-1.5 text-sm" data-testid={blocked ? "cancel-row-blocked" : "cancel-row"}>
      <Checkbox checked={checked} disabled={blocked} onCheckedChange={onToggle} aria-label={`${r.number} seç`} />
      <span className="font-medium">{r.number}</span>
      <span className="text-muted-foreground">{kindLabel(r.kind)}</span>
      {blocked && <span className="text-destructive ml-auto text-xs">başlamış</span>}
    </li>
  );
}
