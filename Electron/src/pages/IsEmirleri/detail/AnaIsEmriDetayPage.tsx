// =============================================================================
// ANA İŞ EMRİ — detay: başlık + türetilmiş durum (sunucu hesaplar, saklanmaz) + aşama kartları + iptal
// =============================================================================
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Layers, Paintbrush, Spool, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageBody, PageShell } from "@/components/layout/PageShell";
import { FormCard } from "@/components/forms/WideFormDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/PermissionGate";
import { formatCalendarDay } from "@/lib/factory-time";
import { formatDisplay } from "@/lib/format";
import { useTabsStore } from "@/store/tabs";
import { isEmriService, PLAN_DETAIL_QUERY_KEY } from "../service";
import { childStatusLabel, DERIVED_STATUS_META } from "../labels";
import { IS_EMIRLERI_PATH, rowTarget } from "../paths";
import type { PlanDetail, RowKind } from "../types";
import { PlanCancelDialog } from "./PlanCancelDialog";
import { IS_EMRI_UST } from "@/lib/terim";

interface StageItem {
  kind: RowKind;
  id: string;
  number: string;
  status: string;
  qty: number | string | null;
}

function stageGroups(p: PlanDetail): { title: string; icon: LucideIcon; items: StageItem[] }[] {
  return [
    { title: "Devere — leventler", icon: Layers, items: p.warpBeams.map((b) => ({ kind: "WARP_BEAM" as const, id: b.id, number: b.beamNo, status: b.status, qty: b.plannedLengthM })) },
    { title: "Dokuma", icon: Spool, items: p.weavingOrders.map((w) => ({ kind: "WEAVING_ORDER" as const, id: w.id, number: w.weavingOrderNumber, status: w.status, qty: w.plannedM })) },
    { title: "Terbiye", icon: Paintbrush, items: p.workOrders.map((w) => ({ kind: "WORK_ORDER" as const, id: w.id, number: w.workOrderNumber, status: w.status, qty: w.targetQuantity })) },
  ].filter((g) => g.items.length > 0);
}

const qtyText = (v: number | string | null) => (v == null || v === "" ? "—" : `${formatDisplay(Number(v), 0)} m`);

export function AnaIsEmriDetayPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigateActive = useTabsStore((s) => s.navigateActive);
  const [cancelling, setCancelling] = useState(false);
  const q = useQuery({ queryKey: [PLAN_DETAIL_QUERY_KEY, id], queryFn: () => isEmriService.getPlan(id), enabled: Boolean(id) });
  const p = q.data;
  const meta = p ? DERIVED_STATUS_META[p.derivedStatus] : null;
  const canCancel = p && p.derivedStatus !== "CANCELLED" && p.derivedStatus !== "COMPLETED";
  return (
    <PageShell>
      <PageHeader
        title={p ? `${IS_EMRI_UST.ana.cumleBasi.yalin} ${p.planNumber}` : IS_EMRI_UST.ana.cumleBasi.yalin}
        titleExtra={meta ? <Badge variant={meta.tone} data-testid="plan-status">{meta.label}</Badge> : undefined}
        statusLine={p ? `Açılış ${formatCalendarDay(p.createdAt)}${p.notes ? ` · ${p.notes}` : ""}` : undefined}
        parent={{ label: IS_EMRI_UST.genel.cogul, to: IS_EMIRLERI_PATH }}
        actions={
          canCancel ? (
            <PermissionGate anyOf={["workorder:write", "weavingorder:write", "warpbeam:write"]}>
              <Button size="sm" variant="outline" onClick={() => setCancelling(true)} data-testid="plan-cancel">
                <XCircle className="mr-1 h-4 w-4" /> İptal et…
              </Button>
            </PermissionGate>
          ) : undefined
        }
      />
      <PageBody className="bg-muted/40 px-4 py-5 sm:px-6">
        {q.isLoading && <p className="text-muted-foreground text-sm">Yükleniyor…</p>}
        {q.isError && <p className="text-destructive text-sm">{IS_EMRI_UST.ana.cumleBasi.yalin} okunamadı.</p>}
        {p && (
          <div className="mx-auto grid max-w-[90rem] gap-5 lg:grid-cols-3">
            {stageGroups(p).map((g) => (
              <FormCard key={g.title} title={g.title} icon={g.icon}>
                <ul className="space-y-2" data-testid="plan-stage">
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <button type="button" className="flex w-full items-center gap-2 rounded-md border border-card-border px-3 py-2 text-left text-sm hover:bg-muted/50"
                        onClick={() => navigateActive(rowTarget(it))}>
                        <span className="font-medium">{it.number}</span>
                        <span className="text-muted-foreground">{qtyText(it.qty)}</span>
                        <Badge variant="muted" className="ml-auto">{childStatusLabel(it.kind, it.status)}</Badge>
                        <ExternalLink className="text-muted-foreground h-3.5 w-3.5" aria-label="Detaya git" />
                      </button>
                    </li>
                  ))}
                </ul>
              </FormCard>
            ))}
          </div>
        )}
      </PageBody>
      {cancelling && p && <PlanCancelDialog planId={p.id} planNumber={p.planNumber} onClose={() => setCancelling(false)} />}
    </PageShell>
  );
}
