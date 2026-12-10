import { workOrderTypeLabels } from "@/types/enums";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FileStack, Flag, PanelRight, Pencil, Plus, Printer } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data-table/DataTable";
import { listSummaryFooter } from "@/components/data-table/ListSummaryBar";
import { workOrderSummaryHint, workOrderSummaryItems } from "@/components/data-table/list-summary-items";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { RowOpenItems, CopyMenuItem } from "@/components/data-table/row-menu-items";
import { DataTableTools } from "@/components/data-table/DataTableTools";
import { SavedViewsMenu } from "@/components/data-table/SavedViewsMenu";
import { RefreshButton } from "@/components/RefreshButton";
import { PermissionGate } from "@/components/PermissionGate";
import { useDataTable } from "@/hooks/useDataTable";
import { useListToggles } from "@/hooks/useListToggles";
import type { FilterDef } from "@/components/data-table/FilterBar";
import { itemService } from "@/pages/Items/service";
import { colorService } from "@/pages/Colors/service";
import { customerService } from "@/pages/Customers/service";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import { useTabsStore } from "@/store/tabs";
import { workOrderColumns } from "./columns";
import { WO_LEGACY_HIDDEN_COLUMNS } from "./allocation-column";
import { workOrderService } from "./service";
import { WorkOrderDetailSheet } from "./WorkOrderDetailSheet";
import { WorkOrdersFilterRow, workOrderPersistConfig } from "./WorkOrdersFilterRow";
import { TravelerCardPrintDialog } from "./TravelerCardPrintDialog";
import { WorkOrderFinishWizard } from "./WorkOrderFinishWizard";
import { canFinishWorkOrder } from "./finish-wizard";
import { WorkOrderBulkCancelDialog } from "./WorkOrderBulkCancelDialog";
import { BulkCancelBarButton, BulkCancelMenuItem } from "@/components/operations/BulkCancelMenuItem";
import { WorkOrderBulkDocsDialog } from "./WorkOrderBulkDocsDialog";
import type { BulkWorkOrder } from "./bulkDocs";
import { useTargetQuantityEnabled } from "@/hooks/usePricingEnabled";
import type { WorkOrder } from "./types";
import { TERIM } from "@/lib/terim";
import { screenTitle } from "@/components/layout/screen-title";
import { buildPlaceFilters, isInvalidFilterValueError, stripPlaceFilters } from "./work-order-filters";

// "Durum" kutusu (Durum + Şu an nerede + Özel) `WorkOrdersFilterRow`da.
const FILTERS: FilterDef[] = [
  {
    // TEKİL KALIR (bilinçli): `type` NOT NULL + iki değerli → ikisini seçmek
    // "filtre yok" demektir. Tek seçimdeki açık "Tümü (Tip)" seçeneği daha net.
    // (Kat filtresi aksine ÇOKLU: orada NULL kat da var, yani "2-KAT + 4-KAT"
    // gerçekten "katı belirlenmiş toplar" anlamına geliyor.)
    kind: "select",
    key: "type",
    label: "Tip",
    options: [
      { value: "ORDER_PRODUCTION", label: "Siparişe Özel" },
      { value: "STOCK_PRODUCTION", label: "Stok" },
      { value: "CUSTOMER_GOODS_SERVICE", label: workOrderTypeLabels.CUSTOMER_GOODS_SERVICE },
    ],
  },
  // Üretilen kumaş (targetItem) + renk (targetColor) — backend where'e doğrudan
  // geçer; `findAll` filtreleri allowlist'siz `buildWhereClause`'a verdiği için
  // CSV zaten `in`'e çevriliyor (ek backend işi gerekmedi).
  { kind: "multi-lookup", key: "targetItemId", label: "Kumaş", service: itemService, queryKey: "items" },
  { kind: "multi-lookup", key: "targetColorId", label: "Renk", service: colorService, queryKey: "colors" },
  // Müşteri: WO'da customerId yok — backend süzgeci sipariş BAĞI üzerinden (`findAll` customerId
  // özel okur; koparılmış bağ eşleşmez). Bağsız (stok) iş emri hiçbir müşteriye eşleşmez.
  { kind: "multi-lookup", key: "customerId", label: "Müşteri", service: customerService, queryKey: "customers" },
  {
    kind: "dateRange",
    label: "Tarih",
    defaultField: "createdAt",
    fieldOptions: [
      { value: "createdAt", label: "Açılış" },
      { value: "plannedStartDate", label: "Planlı Başlangıç" },
      { value: "plannedEndDate", label: "Planlı Bitiş" },
    ],
  },
];

const QUERY_KEY = "work-orders";
const PERSIST = workOrderPersistConfig(FILTERS);
const NEW_PATH = "/operations/work-orders/new";


export function WorkOrdersPage() {
  const targetQuantityEnabled = useTargetQuantityEnabled();
  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const [printWo, setPrintWo] = useState<WorkOrder | null>(null);
  // İptal hedefi: 1 iş emri → bitirme sihirbazı; >1 → önizlemeli toplu iptal diyaloğu.
  const [cancelTargets, setCancelTargets] = useState<WorkOrder[] | null>(null);
  const cancelWo = cancelTargets?.length === 1 ? cancelTargets[0]! : null;
  const bulkCancelWos = cancelTargets && cancelTargets.length > 1 ? cancelTargets : null;
  // Toplu belge: diyalog AÇILDIĞI ANDAKİ seçim dondurulur. Canlı `table`
  // seçimini okumak, kullanıcı arkada satır tıklarsa hazırlanan kümeyi
  // altından değiştirirdi.
  const [bulkDocsFor, setBulkDocsFor] = useState<BulkWorkOrder[] | null>(null);
  const openTarget = useOpenTarget();
  const navigateActive = useTabsStore((s) => s.navigateActive);

  // İki bağımsız anahtar + KALICI (localStorage): operatör "tamamlananları
  // gizle" dediyse bir sonraki girişte de gizli gelsin (2026-08-17 isteği).
  const {
    showCancelled,
    setShowCancelled,
    showCompleted,
    setShowCompleted,
    forceFilters,
  } = useListToggles({ scope: "work-orders", withCompleted: true });

  const { table, query, search, setSearch, pagination, fetchAll, listScope } = useDataTable<WorkOrder>({
    queryKey: QUERY_KEY,
    fetchFn: workOrderService.listCursorWithMeter,
    columns: workOrderColumns,
    defaultPageSize: 50,
    forceFilters,
    persistFilters: PERSIST,
    initialVisibility: { targetQuantity: targetQuantityEnabled },
    // "Planlanan pay" önce varsayılan kapalıydı; artık açık — eski saklı `false` bir kez düşer.
    legacyHiddenDefaults: WO_LEGACY_HIDDEN_COLUMNS,
  });

  // "Şu an hangi fasonda" bileşen içinde kurulur: TERIM okuma anında çözülür (modül düzeyinde
  // donardı); seçenekler listenin o anki kapsamıyla istenir (faceted sayım).
  const filters = useMemo<FilterDef[]>(
    () => [
      ...FILTERS,
      ...buildPlaceFilters((scope) => workOrderService.whereOptions(scope).then((r) => r.data), listScope),
    ],
    [listScope],
  );

  // Seçilen firma sunucuda artık yoksa (eski bağlantı, silinmiş kayıt) seçim düşer.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (!isInvalidFilterValueError(query.error)) return;
    const next = stripPlaceFilters(searchParams);
    if (!next) return;
    setSearchParams(next, { replace: true });
    toast.warning("Seçilen fason firma artık geçerli değil; seçim temizlendi.");
  }, [query.error, searchParams, setSearchParams]);

  // Düzenleme artık tam sayfa (/work-orders/:id/edit) — modal değil. Detay
  // panelinden / context menüden çağrılır; paneli kapatıp forma götürür.
  const handleEdit = (wo: WorkOrder) => {
    setSelected(null);
    navigateActive(`/operations/work-orders/${wo.id}/edit`);
  };

  return (
    <PageShell>
      <PageHeader
        title={screenTitle("/operations/work-orders")}
        actions={
          <>
            <RefreshButton queryKey={QUERY_KEY} />
            <PermissionGate permission="workorder:write">
              <Button
                size="sm"
                onClick={(e: MouseEvent) => openTarget(NEW_PATH, e)}
                title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
              >
                <Plus className="h-4 w-4" /> Yeni {TERIM.terbiyeIsEmri.tekil}
              </Button>
            </PermissionGate>
          </>
        }
      />
      <WorkOrdersFilterRow
        filters={filters}
        search={search}
        onSearchChange={setSearch}
        placeholder={`${TERIM.terbiyeIsEmri.cumleBasi.yalin}, parti, kumaş, müşteri, sipariş veya fiş/evrak no ara...`}
        showCompleted={showCompleted}
        setShowCompleted={setShowCompleted}
        showCancelled={showCancelled}
        setShowCancelled={setShowCancelled}
        trailing={
          <>
            <SavedViewsMenu compact />
            <DataTableTools table={table} exportName={TERIM.terbiyeIsEmri.cogul} fetchAll={fetchAll} compact />
          </>
        }
      />
      <DataTable<WorkOrder>
        table={table}
        markEntity="workOrder"
        isLoading={query.isLoading}
        pagination={pagination}
        footerSummary={listSummaryFooter(query.data, workOrderSummaryItems, workOrderSummaryHint)}
        emptyText={`${TERIM.terbiyeIsEmri.cumleBasi.yalin} bulunamadı.`}
        onRowClick={setSelected}
        exportName={TERIM.terbiyeIsEmri.cogul}
        selectionHint="Toplu belge çıkarmak veya iptal etmek için satırları seçin (refakat kartı, fason çeki, makbuz…)."
        bulkActions={(rows) => (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5"
              disabled={rows.length === 0}
              onClick={() =>
                setBulkDocsFor(rows.map((w) => ({ id: w.id, workOrderNumber: w.workOrderNumber })))
              }
            >
              <FileStack className="h-3.5 w-3.5" />
              Belgeleri Çıkar
            </Button>
            <PermissionGate permission="workorder:write">
              <BulkCancelBarButton rows={rows} onCancel={setCancelTargets} />
            </PermissionGate>
          </>
        )}
        rowContextMenu={(wo) => (
          <>
            <ContextMenuItem onSelect={() => setSelected(wo)}>
              <PanelRight /> Detayı aç (panel)
            </ContextMenuItem>
            <RowOpenItems path={`/operations/work-orders/${wo.id}`} />
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => setPrintWo(wo)}>
              <Printer /> Refakat kartı yazdır
            </ContextMenuItem>
            <PermissionGate permission="workorder:write">
              <ContextMenuItem onSelect={() => handleEdit(wo)}>
                <Pencil /> Düzenle
              </ContextMenuItem>
              {canFinishWorkOrder(wo) && (
                <ContextMenuItem
                  onSelect={() => setCancelTargets([wo])}
                  className="text-destructive focus:text-destructive"
                >
                  <Flag /> Bitir
                </ContextMenuItem>
              )}
              {/* Tekil iptal bitirme sihirbazında; burada yalnız seçimin tamamına toplu iptal. */}
              <BulkCancelMenuItem
                row={wo}
                getSelected={() => table.getSelectedRowModel().rows.map((r) => r.original)}
                hideSingle
                noun={TERIM.terbiyeIsEmri.cekimKucuk.belirtme}
                onCancel={setCancelTargets}
              />
            </PermissionGate>
            <ContextMenuSeparator />
            <CopyMenuItem label={`${TERIM.terbiyeIsEmri.tekil} No`} value={wo.workOrderNumber} />
          </>
        )}
      />
      <WorkOrderDetailSheet
        workOrder={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        onEdit={handleEdit}
      />
      <TravelerCardPrintDialog
        workOrder={printWo}
        open={Boolean(printWo)}
        onOpenChange={(open) => !open && setPrintWo(null)}
      />
      <WorkOrderBulkDocsDialog
        open={Boolean(bulkDocsFor)}
        onOpenChange={(open) => !open && setBulkDocsFor(null)}
        workOrders={bulkDocsFor ?? []}
        onDone={() => table.resetRowSelection()}
      />
      <WorkOrderFinishWizard
        open={Boolean(cancelWo)}
        onOpenChange={(open) => !open && setCancelTargets(null)}
        workOrderId={cancelWo?.id ?? null}
        workOrderNumber={cancelWo?.workOrderNumber}
        onFinished={() => setCancelTargets(null)}
      />
      <WorkOrderBulkCancelDialog
        open={Boolean(bulkCancelWos)}
        onOpenChange={(open) => !open && setCancelTargets(null)}
        workOrders={bulkCancelWos ?? []}
        onDone={() => table.resetRowSelection()}
      />
    </PageShell>
  );
}
