// OPERASYON MERKEZİ — tek monitörden izlenen sipariş kalemi tablosu (PLAN-operasyon-merkezi P1/P2). Süzme ve
// hesap SUNUCUDA; sütunlar yanıttaki anahtardan. Satır → sağ detay paneli. Monitör modu: tam ekran + 60 sn tazeleme.
import { useEffect, useMemo, useState } from "react";
import { MonitorPlay } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell } from "@/components/layout/PageShell";
import { RecordSplit } from "@/components/record/RecordSidePanel";
import { DataTable } from "@/components/data-table/DataTable";
import { DefFilterRow } from "@/components/data-table/filter-row/DefFilterRow";
import { RefreshButton } from "@/components/RefreshButton";
import { Callout } from "@/components/ui/callout";
import { Button } from "@/components/ui/button";
import { TabPortalProvider } from "@/components/layout/tabs/tab-portal";
import { TvExitControl } from "@/components/monitor/TvExit";
import { useFullscreen } from "@/components/monitor/useFullscreen";
import { useDataTable } from "@/hooks/useDataTable";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "@/services/apiClient";
import { buildOpsColumns, opsKeyPresence, type OpsKeyPresence } from "./columns";
import { OPS_PERSIST, OPS_PRIMARY_KEYS, opsFilters } from "./filters";
import { OpsDetailPanel } from "./OpsDetailPanel";
import { OpsSummaryBand } from "./OpsSummaryBand";
import { fetchOpsList, OPS_QUERY_KEY, type OpsPage } from "./service";
import type { OpsTableRow } from "./types";
import { useOpsRefresh } from "./useOpsRefresh";

const NONE: OpsKeyPresence = { devere: false, dokuma: false, terbiye: false };
const samePresence = (a: OpsKeyPresence, b: OpsKeyPresence) => a.devere === b.devere && a.dokuma === b.dokuma && a.terbiye === b.terbiye;

/** Başlık: normalde sayfa başlığı + "Monitör modu"; monitörde yalnız ad + görünür çıkış (Esc de çıkar). */
function OpsTopBar({ monitor, onEnter, onExit }: { monitor: boolean; onEnter: () => void; onExit: () => void }) {
  if (monitor) {
    return (
      <>
        <TvExitControl onExit={onExit} label="Monitör modundan çık" />
        <h1 className="px-4 pt-3 text-xl font-bold">Operasyon Merkezi</h1>
      </>
    );
  }
  return (
    <PageHeader
      title="Operasyon Merkezi"
      description="Açık sipariş kalemlerinin üretim zinciri tek tabloda: devere, dokuma, terbiye, hazır, sevk ve kalan. Satıra tıklayınca bağlı belgeler sağda açılır."
      actions={
        <>
          <RefreshButton queryKey={OPS_QUERY_KEY} />
          <Button size="sm" variant="outline" className="gap-1.5" onClick={onEnter} title="Tam ekran; liste dakikada bir kendini tazeler. Esc ile çıkılır.">
            <MonitorPlay className="h-4 w-4" />
            Monitör modu
          </Button>
        </>
      }
    />
  );
}

export function OperasyonMerkeziPage() {
  const [presence, setPresence] = useState<OpsKeyPresence>(NONE);
  const columns = useMemo(() => buildOpsColumns(presence), [presence]);
  const { hasPermission } = useRoleAccess();
  const filters = useMemo(() => opsFilters(presence.terbiye && hasPermission("station:read")), [presence.terbiye, hasPermission]);

  const { table, query, search, setSearch, pagination, fetchAll } = useDataTable<OpsTableRow>({
    queryKey: OPS_QUERY_KEY,
    fetchFn: fetchOpsList,
    columns,
    defaultPageSize: 100,
    enableSelection: false,
    persistFilters: OPS_PERSIST,
  });
  const pages = query.data?.pages as OpsPage[] | undefined;
  const first = pages?.[0];
  const rows = table.getRowModel().rows.map((r) => r.original);

  // Uç anahtarı düşürdüyse (izin/modül) sütun hiç çizilmez; varlık ilk yanıttan öğrenilir.
  useEffect(() => {
    if (!pages) return;
    const next = opsKeyPresence(pages.flatMap((p) => p.data));
    setPresence((cur) => (samePresence(cur, next) ? cur : next));
  }, [pages]);

  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const monitor = useFullscreen(root);
  useOpsRefresh(() => query.refetch(), { monitor: monitor.active });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const idx = rows.findIndex((r) => r.id === selectedId);
  const selected = idx >= 0 ? rows[idx]! : null;
  const step = (d: number) => (idx + d >= 0 && idx + d < rows.length ? () => setSelectedId(rows[idx + d]!.id) : null);

  return (
    <PageShell>
      <div
        ref={setRoot}
        data-testid="ops-root"
        data-monitor={monitor.active ? "1" : "0"}
        className={cn("relative flex min-h-0 flex-1 flex-col bg-background", monitor.active && "fixed inset-0 z-[60] text-[1.05rem]")}
      >
        <TabPortalProvider value={root}>
          <OpsTopBar monitor={monitor.active} onEnter={monitor.enter} onExit={monitor.exit} />
          <OpsSummaryBand summary={first?.summary} updatedAt={first?.guncellendi} large={monitor.active} />
          {first && first.warnings.length > 0 && (
            <Callout tone="warning" className="mx-4 my-2">
              {first.warnings.join(" ")}
            </Callout>
          )}
          <RecordSplit
            list={
              <>
                <DefFilterRow
                  filters={filters}
                  primaryKeys={OPS_PRIMARY_KEYS}
                  search={search}
                  onSearchChange={setSearch}
                  placeholder="Ara..."
                  searchHint="Sipariş no, müşteri ya da kumaş"
                  tools={{ table, fetchAll, exportName: "Operasyon Merkezi" }}
                />
                <DataTable<OpsTableRow>
                  table={table}
                  isLoading={query.isLoading}
                  isError={query.isError}
                  errorText={query.isError ? apiErrorMessage(query.error, "Liste yüklenemedi.") : undefined}
                  onRetry={() => void query.refetch()}
                  pagination={pagination}
                  emptyText="Bu filtrede açık sipariş kalemi yok."
                  activeRowId={selected ? selected.id : null}
                  onRowClick={(r) => setSelectedId(selectedId === r.id ? null : r.id)}
                />
              </>
            }
            panel={selected && <OpsDetailPanel key={selected.id} row={selected} onClose={() => setSelectedId(null)} onPrev={step(-1)} onNext={step(1)} />}
          />
        </TabPortalProvider>
      </div>
    </PageShell>
  );
}
