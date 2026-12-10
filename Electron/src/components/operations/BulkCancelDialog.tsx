// =============================================================================
// TOPLU İPTAL DİYALOĞU — Siparişler ve İş Emirleri ortak iskeleti
// =============================================================================
// Yıkıcı işlem kuralı: önizleme (tekil preview ucu, SIRAYLA) etkilenen HER kaydı
// listeler, kayıt başına seçim kutusu vardır; iptal edilemeyecekler nedeniyle ayrı
// listelenir. Backend'de toplu uç YOK: tekil iptal ucu SIRAYLA çağrılır, hata
// diğerlerini durdurmaz, sonunda özet gösterilir.
// =============================================================================
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { bulkCancelSummaryOf, runSequential, type BulkRunResult } from "@/lib/bulk-run";

export interface BulkPlan<P, B> {
  planned: P[];
  blocked: B[];
}

/** Kayıt görünüşü — plan/sonuç listeleri aynı etiketle çizer. */
export interface BulkCancelView<T extends { id: string }, P, B> {
  /** "sipariş" / "iş emri" — başlık ve özet cümlesi. */
  noun: string;
  plannedTarget: (p: P) => T;
  blockedTarget: (b: B) => T;
  blockedReason: (b: B) => string;
  label: (t: T) => ReactNode;
  /** Seçim kutusunun erişilebilir adı (kayıt no). */
  labelText: (t: T) => string;
  plannedDetail?: (p: P) => ReactNode;
}

interface Props<T extends { id: string }, P, B> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** İptal hedefi — seçimdeki sırayla. */
  targets: T[];
  view: BulkCancelView<T, P, B>;
  description: ReactNode;
  previewKey: string;
  loadPlan: (targets: T[]) => Promise<BulkPlan<P, B>>;
  /** Sebep alanı (diyalog açılınca çağıran sıfırlar). */
  reasonSlot: ReactNode;
  reasonReady: boolean;
  runOne: (p: P) => Promise<unknown>;
  /** Koşu bitince (başarılı/başarısız fark etmez) — sorgu tazeleme + seçim temizliği. */
  onDone?: () => void;
}

function ResultList<T extends { id: string }, P, B>({ view, results, blocked }: { view: BulkCancelView<T, P, B>; results: BulkRunResult<P>[]; blocked: B[] }) {
  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  return (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 text-sm" data-testid="bulk-cancel-result">
      <div className="font-medium">{bulkCancelSummaryOf(view.noun, ok.length, failed.length + blocked.length)}</div>
      <ul className="space-y-1">
        {ok.map((r) => (
          <li key={view.plannedTarget(r.item).id} className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {view.label(view.plannedTarget(r.item))}
          </li>
        ))}
        {failed.map((r) => (
          <li key={view.plannedTarget(r.item).id} className="flex items-start gap-2" title={r.code ?? undefined}>
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            {view.label(view.plannedTarget(r.item))}
            <span className="text-destructive">— {r.error}</span>
          </li>
        ))}
        {blocked.map((b) => (
          <li key={view.blockedTarget(b).id} className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            {view.label(view.blockedTarget(b))}
            <span>— {view.blockedReason(b)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface PlanListProps<T extends { id: string }, P, B> {
  view: BulkCancelView<T, P, B>;
  plan: BulkPlan<P, B>;
  excluded: Set<string>;
  chosenCount: number;
  disabled: boolean;
  onToggle: (id: string, on: boolean) => void;
}

function PlanList<T extends { id: string }, P, B>({ view, plan, excluded, chosenCount, disabled, onToggle }: PlanListProps<T, P, B>) {
  return (
    <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1 text-sm">
      <section data-testid="bulk-cancel-planned">
        <div className="mb-1 font-medium">İptal edilecek ({chosenCount}/{plan.planned.length})</div>
        {plan.planned.length === 0 && <div className="text-muted-foreground">İptal edilebilecek {view.noun} yok.</div>}
        <ul className="space-y-1">
          {plan.planned.map((p) => {
            const t = view.plannedTarget(p);
            return (
              <li key={t.id} className="flex items-start gap-2 rounded border px-2 py-1">
                <Checkbox
                  className="mt-0.5"
                  checked={!excluded.has(t.id)}
                  disabled={disabled}
                  onCheckedChange={(v) => onToggle(t.id, v === true)}
                  aria-label={`${view.labelText(t)} iptal edilsin`}
                />
                <div className="min-w-0">
                  <div>{view.label(t)}</div>
                  {view.plannedDetail && <div className="mt-0.5 text-xs text-muted-foreground">{view.plannedDetail(p)}</div>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {plan.blocked.length > 0 && (
        <section data-testid="bulk-cancel-blocked">
          <div className="mb-1 font-medium text-destructive">İptal edilemeyecek ({plan.blocked.length})</div>
          <ul className="space-y-1">
            {plan.blocked.map((b) => (
              <li key={view.blockedTarget(b).id} className="rounded border border-destructive/30 bg-destructive/5 px-2 py-1">
                {view.label(view.blockedTarget(b))}
                <div className="text-xs">{view.blockedReason(b)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Önizleme + kayıt başına seçim + sıralı koşu durumu. */
function useBulkCancel<T extends { id: string }, P, B>(props: Props<T, P, B>) {
  const { open, targets, view } = props;
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<BulkRunResult<P>[] | null>(null);
  const idsKey = targets.map((t) => t.id).join(",");
  const planQuery = useQuery({
    queryKey: [props.previewKey, idsKey],
    queryFn: () => props.loadPlan(targets),
    enabled: open && targets.length > 0,
    staleTime: 0,
    gcTime: 0,
  });
  const plan = planQuery.data;
  const chosen = (plan?.planned ?? []).filter((p) => !excluded.has(view.plannedTarget(p).id));
  useEffect(() => {
    if (!open) return;
    setExcluded(new Set());
    setResults(null);
    setProgress(0);
  }, [open, idsKey]);
  const toggle = (id: string, on: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });
  const run = async () => {
    if (!plan || chosen.length === 0) return;
    setRunning(true);
    setProgress(0);
    const out = await runSequential(chosen, props.runOne, setProgress);
    setRunning(false);
    setResults(out);
    const ok = out.filter((r) => r.ok).length;
    const failed = out.length - ok + plan.blocked.length;
    (failed === 0 ? toast.success : toast.warning)(bulkCancelSummaryOf(view.noun, ok, failed));
    props.onDone?.();
  };
  return { planQuery, plan, chosen, excluded, running, progress, results, toggle, run };
}

function Body<T extends { id: string }, P, B>({ view, s }: { view: BulkCancelView<T, P, B>; s: ReturnType<typeof useBulkCancel<T, P, B>> }) {
  if (s.results) return <ResultList view={view} results={s.results} blocked={s.plan?.blocked ?? []} />;
  if (s.planQuery.isLoading) {
    return (
      <div className="space-y-2 py-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (s.planQuery.isError || !s.plan) {
    return <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">Önizleme alınamadı.</div>;
  }
  return <PlanList view={view} plan={s.plan} excluded={s.excluded} chosenCount={s.chosen.length} disabled={s.running} onToggle={s.toggle} />;
}

export function BulkCancelDialog<T extends { id: string }, P, B>(props: Props<T, P, B>) {
  const { open, onOpenChange, targets, view } = props;
  const s = useBulkCancel(props);
  // Koşu sürerken kapatılamaz — yarıda kalan döngü özetsiz kalırdı.
  const handleOpenChange = (next: boolean) => !s.running && onOpenChange(next);
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Seçili {targets.length} {view.noun} iptal
          </DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        <Body view={view} s={s} />
        {!s.results && <div className="border-t pt-3">{props.reasonSlot}</div>}
        <DialogFooter>
          {s.results ? (
            <Button type="button" onClick={() => onOpenChange(false)}>Kapat</Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={s.running}>
                Vazgeç
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void s.run()}
                disabled={s.running || s.chosen.length === 0 || !props.reasonReady}
              >
                {s.running && <Loader2 className="h-4 w-4 animate-spin" />}
                {s.running ? `İptal ediliyor (${s.progress}/${s.chosen.length})` : `${s.chosen.length} ${view.noun} iptal et`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
