// =============================================================================
// İŞ EMİRLERİ — devere · dokuma · terbiye ve Ana iş emirleri TEK listede (tek iş emri D4)
// =============================================================================
// Sekme = sunucudaki `tur`; Tümü'de bir Ana iş emrinin aşamaları ayrı satır olmaz, satırında açılır. Bugünkü ayrı
// listeler (Terbiye/Dokuma İş Emirleri, Leventler) adresleriyle yaşar; satır doğrudan detayı açar — dokuma bu
// sayfada sağ panelde (`?dokuma=<id>`, bağlantılar da aynı adresi kullanır).
// =============================================================================
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, RotateCcw, SwatchBook } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell } from "@/components/layout/PageShell";
import { PageTabs } from "@/components/layout/PageTabs";
import { BandStats, type BandStatItem, ListBody, ListFooter, ListMessage, ListSentinel, ListToolbar } from "@/components/layout/ListPage";
import { ListSearchBox } from "@/components/data-table/ListSearchBox";
import { DayRangeChip, SelectChip } from "@/components/data-table/filter-row/SelectChip";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/PermissionGate";
import { RefreshButton } from "@/components/RefreshButton";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useTabsStore } from "@/store/tabs";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { useOperationsVisibilityContext } from "@/pages/Operations/useOperationsVisibility";
import { KartelaDispatchDialog } from "@/pages/Operations/Kartela/KartelaDispatchDialog";
import { IS_EMIRLERI_QUERY_KEY } from "../service";
import { DOKUMA_DETAY_PARAM, IS_EMRI_YENI_PATH, rowTarget } from "../paths";
import { WeavingOrderDetailHost } from "@/pages/Operations/WeavingOrders/WeavingOrderDetailHost";
import type { IsEmriStatusFilter, IsEmriSummary, IsEmriTur } from "../types";
import { IsEmriTable } from "./IsEmriTable";
import { DEFAULT_FILTERS, useIsEmriList, type IsEmriFilters } from "./useIsEmriList";
import { IS_EMRI_UST, TERIM } from "@/lib/terim";
import { screenTitle } from "@/components/layout/screen-title";

const STATUS_FILTER_OPTIONS: { value: IsEmriStatusFilter; label: string }[] = [
  { value: "ACIK", label: "Açık olanlar" },
  { value: "KAPALI", label: "Biten / iptal" },
];

/** Sekmeler: modülü kapalı ya da okuma izni olmayan türün sekmesi çizilmez (sunucu o sekmeye 403 verir; Tümü'de o tür
 *  zaten gelmez). Tümü her zaman. */
export function listTabs(
  ctx: { devereEnabled?: boolean; dokumaEnabled?: boolean },
  can: (permission: string) => boolean,
): { key: IsEmriTur; label: string }[] {
  return [
    { key: "TUMU", label: "Tümü" },
    ...(ctx.devereEnabled && can("warpbeam:read") ? [{ key: "DEVERE" as const, label: "Devere" }] : []),
    ...(ctx.dokumaEnabled && can("weavingorder:read") ? [{ key: "DOKUMA" as const, label: "Dokuma" }] : []),
    ...(can("workorder:read") ? [{ key: "TERBIYE" as const, label: "Terbiye" }] : []),
  ];
}

export function IsEmirleriPage() {
  const navigateActive = useTabsStore((s) => s.navigateActive);
  const ctx = useOperationsVisibilityContext();
  const { hasPermission } = useRoleAccess();
  const [f, setF] = useState<IsEmriFilters>(DEFAULT_FILTERS);
  const [kartela, setKartela] = useState(false);
  const [sp, setSp] = useSearchParams();
  const dokumaId = sp.get(DOKUMA_DETAY_PARAM);
  const setDokuma = (id: string | null) =>
    setSp((p) => {
      const n = new URLSearchParams(p);
      if (id) n.set(DOKUMA_DETAY_PARAM, id);
      else n.delete(DOKUMA_DETAY_PARAM);
      return n;
    }, { replace: true });
  const set = <K extends keyof IsEmriFilters>(k: K, v: IsEmriFilters[K]) => setF((x) => ({ ...x, [k]: v }));
  const { q, rows, summary } = useIsEmriList(f);
  const scroll = useInfiniteScroll({ hasMore: Boolean(q.hasNextPage), isLoading: q.isFetchingNextPage, onLoadMore: () => void q.fetchNextPage() });
  const dirty = f.q !== "" || f.durum !== DEFAULT_FILTERS.durum || f.from !== "" || f.to !== "";
  return (
    <PageShell>
      <PageHeader
        title={screenTitle("/is-emirleri")}
        description={`Devere, ${TERIM.dokumaIsEmri.cogulKucuk} ve ${TERIM.terbiyeIsEmri.cogulKucuk} tek listede; ${IS_EMRI_UST.ana.cumleBasi.ilgi} aşamaları satırında açılır.`}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setKartela(true)} data-testid="is-emri-kartela">
              <SwatchBook className="mr-1 h-4 w-4" /> Kartela gönderimi
            </Button>
            <PermissionGate anyOf={["workorder:write", "weavingorder:write", "warpbeam:write"]}>
              <Button size="sm" onClick={() => navigateActive(IS_EMRI_YENI_PATH)} data-testid="is-emri-new">
                <Plus className="mr-1 h-4 w-4" /> {IS_EMRI_UST.genel.cumleBasi.yalin} oluştur
              </Button>
            </PermissionGate>
            <RefreshButton queryKey={IS_EMIRLERI_QUERY_KEY} />
          </>
        }
      />
      <PageTabs tabs={listTabs(ctx, hasPermission)} active={f.tur} onSelect={(k) => set("tur", k as IsEmriTur)} label={`${IS_EMRI_UST.genel.cumleBasi.yalin} türü`} />
      <ListToolbar className="flex-row flex-wrap items-center">
        <ListSearchBox value={f.q} onSearchChange={(v) => set("q", v)} searchHint={`Numara, kumaş, müşteri ya da ${IS_EMRI_UST.ana.cumleBasi.yalin} no`} />
        <SelectChip id="ie-durum" label="Durum" value={f.durum === "TUMU" ? null : f.durum} options={STATUS_FILTER_OPTIONS} onChange={(v) => set("durum", v ?? "TUMU")} />
        <DayRangeChip id="ie-tarih" label="Tarih" from={f.from} to={f.to} onChange={({ from, to }) => setF((x) => ({ ...x, from, to }))} />
        {dirty && (
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => setF({ ...DEFAULT_FILTERS, tur: f.tur })}>
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> Temizle
          </Button>
        )}
      </ListToolbar>
      <ListBody ref={scroll.rootRef}>
        {q.isLoading && <ListMessage>Yükleniyor…</ListMessage>}
        {q.isError && (
          <ListMessage>
            {IS_EMRI_UST.genel.cumleBasiCogul.yalin} yüklenemedi. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Yeniden dene</Button>
          </ListMessage>
        )}
        {!q.isLoading && !q.isError && rows.length === 0 && <ListMessage>{dirty ? `Filtreye uyan ${IS_EMRI_UST.genel.tekilKucuk} yok.` : `Henüz ${IS_EMRI_UST.genel.tekilKucuk} yok.`}</ListMessage>}
        {rows.length > 0 && <IsEmriTable rows={rows} onOpen={(r) => (r.kind === "WEAVING_ORDER" ? setDokuma(r.id) : navigateActive(rowTarget(r)))} />}
        <ListSentinel ref={scroll.sentinelRef} />
      </ListBody>
      <ListFooter loaded={rows.length} total={summary?.toplam} hasMore={rows.length > 0 ? Boolean(q.hasNextPage) : undefined} isFetchingMore={q.isFetchingNextPage} summary={summary ? <SummaryStrip s={summary} durum={f.durum} /> : undefined} />
      <WeavingOrderDetailHost id={dokumaId} onClose={() => setDokuma(null)} invalidateKey={IS_EMIRLERI_QUERY_KEY} />
      {kartela && <KartelaDispatchDialog open onOpenChange={setKartela} onCreated={() => navigateActive("/operations/kartela")} />}
    </PageShell>
  );
}

/** Özet şeridi yalnız süzgece uyan grupları sayar (Açık olanlarda Bitti/İptal hep 0 — gösterilmez). */
export function summaryItems(s: IsEmriSummary, durum: IsEmriStatusFilter): BandStatItem[] {
  const open = durum !== "KAPALI";
  const closed = durum !== "ACIK";
  return [
    { key: "toplam", label: "Toplam", value: s.toplam },
    ...(open ? [{ key: "planlandi", label: "Planlandı", value: s.planlandi }, { key: "uretimde", label: "Üretimde", value: s.uretimde }] : []),
    ...(closed ? [{ key: "bitti", label: "Bitti", value: s.bitti, tone: "success" as const }, { key: "iptal", label: "İptal", value: s.iptal }] : []),
  ];
}

function SummaryStrip({ s, durum }: { s: IsEmriSummary; durum: IsEmriStatusFilter }) {
  return (
    <div data-testid="is-emri-summary">
      {/* Dar ekranda tek elemanın alt satıra düşmemesi için aralık sıkı ve satır kırılmaz. */}
      <BandStats className="flex-nowrap gap-x-3 overflow-x-auto" label={`${IS_EMRI_UST.genel.cumleBasi.yalin} özeti`} items={summaryItems(s, durum)} />
    </div>
  );
}

