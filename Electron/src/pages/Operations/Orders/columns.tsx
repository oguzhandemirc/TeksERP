import type { ColumnDef } from "@tanstack/react-table";
import { safeFormat } from "@/lib/format";
import { formatCalendarDay } from "@/lib/factory-time";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/operations/StatusBadge";
import { SortableHeader } from "@/components/data-table/SortableHeader";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import {
  collectLinkedWorkOrders,
  deriveWoRollup,
  deriveLineCoverage,
  woRollupLabels,
  woRollupTones,
} from "./work-order-rollup";
import type { Order, OrderLine } from "./types";
import {
  distinctLineLabels,
  lineLabelsText,
  orderMetreParts,
  orderMetreText,
  totalAmountText,
} from "./order-cell-text";
import { TERIM } from "@/lib/terim";
import { orderShipText, orderWhereExportText } from "./order-where-text";
import { ShipCell, WhereCell } from "./OrderWhereCells";
import { cn } from "@/lib/utils";
import { ALLOCATION_STATE_CLASS, ALLOCATION_STATE_LABEL, allocationCellParts, allocationExportText } from "@/lib/allocation-state";

function LineLabelsCell({
  lines,
  kind,
}: {
  lines: OrderLine[] | undefined;
  kind: "item" | "color";
}) {
  const labels = distinctLineLabels(lines, kind);
  if (labels.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  // İlk 3 etiketi virgülle ayrılmış göster; fazlası varsa "…" işareti koy.
  // Satıra tıklayınca yan panel (OrderDetailSheet) tüm kalemleri açar.
  const LIMIT = 3;
  const shown = labels.slice(0, LIMIT);
  const hasMore = labels.length > LIMIT;
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
      {shown.map((it, i) => (
        <span key={it.key} className="inline-flex items-center gap-1 text-xs">
          {kind === "color" && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border"
              style={{ backgroundColor: it.hex ?? "transparent" }}
            />
          )}
          <span className="truncate">
            {it.label}
            {i < shown.length - 1 ? "," : ""}
          </span>
        </span>
      ))}
      {hasMore && (
        <span
          className="text-muted-foreground text-xs font-semibold"
          title="Daha fazla kalem — detay için satıra tıklayın"
        >
          …
        </span>
      )}
    </div>
  );
}

/** Dışa aktarma metni: YALNIZ rollup etiketi (Excel'de süzülebilsin) — sayı ayrı "İE sayısı" sütununda; NONE ise "—". */
function rollupExportText(order: Order): string {
  const { state } = deriveWoRollup(order.lines);
  return state === "NONE" ? "—" : woRollupLabels[state];
}

/**
 * "İş Emri" rollup hücresi (named — rules-of-hooks: useOpenTarget hook'u).
 * Tek aktif WO'da rozet tıklanabilir (İE detayını açar); birden çok WO'da pasif
 * rozet + sayaç, navigasyon detay panelindeki listeden yapılır.
 */
function WorkOrderRollupCell({ order }: { order: Order }) {
  const openTarget = useOpenTarget();
  const rollup = deriveWoRollup(order.lines);
  if (rollup.state === "NONE") {
    return <span className="text-muted-foreground">—</span>;
  }
  // SUPERSEDED rollup'a girmez → tek aktif WO tıklanabilir hedeftir.
  const active = collectLinkedWorkOrders(order.lines).filter((w) => w.status !== "SUPERSEDED");
  const single = active.length === 1 ? active[0] : null;
  const badge = <StatusBadge status={rollup.state} labels={woRollupLabels} tones={woRollupTones} />;
  // "2/3 kalem" — rozetin tek başına söyleyemediği şey (madde 15). Tüm kalemler
  // bağlıysa oran YAZILMAZ: her satırda "3/3" görmek gürültüdür, eksik olan
  // durum görünmez kalırdı.
  const coverage = deriveLineCoverage(order.lines);
  const partial = coverage.total > 0 && coverage.linked < coverage.total;

  return (
    <div className="flex items-center gap-1">
      {single ? (
        // stopPropagation ŞART: satır onRowClick sheet açmasın. Yalnız sol/orta
        // tık dinlenir (onClick + onAuxClick); onContextMenu bağlanmaz → satır
        // sağ-tık context menüsü çalışmaya devam eder.
        <button
          type="button"
          className="cursor-pointer"
          title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
          onClick={(e) => {
            e.stopPropagation();
            openTarget(`/operations/work-orders/${single.id}`, e);
          }}
          onAuxClick={(e) => {
            if (e.button !== 1) return;
            e.stopPropagation();
            e.preventDefault();
            openTarget(`/operations/work-orders/${single.id}`, e);
          }}
        >
          {badge}
        </button>
      ) : (
        badge
      )}
      {rollup.activeCount > 1 && <Badge variant="muted">{rollup.activeCount}</Badge>}
      {partial && (
        <Badge
          variant="outline"
          className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
          title={`${coverage.total} kalemin ${coverage.linked} tanesi bir ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme} bağlı`}
        >
          {coverage.linked}/{coverage.total} kalem
        </Badge>
      )}
    </div>
  );
}

/** "Metre" hücresi — Excel ile aynı parçalar (`orderMetreParts`); yüzde soluk. */
function MetreCell({ order }: { order: Order }) {
  const p = orderMetreParts(order);
  if (!p) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className="whitespace-nowrap tabular-nums text-xs">
      {p.qty} <span className="text-muted-foreground">({p.pct})</span>
    </span>
  );
}

/** "Planlanan pay" sütunu kimliği — 2026-12-07'den beri varsayılan AÇIK (önce kapalı doğuyordu). */
export const ALLOCATED_COLUMN_ID = "allocated";
/** Varsayılan görünürlük: hepsi açık (kullanıcı tercihi bunun üstüne yazar). */
export const ORDER_DEFAULT_VISIBILITY = {} as const;
/** Varsayılanı kapalıdan açığa çevrilen sütunlar — eski saklı `false` bir kez düşer (`lib/table-visibility`). */
export const ORDER_LEGACY_HIDDEN_COLUMNS: readonly string[] = [ALLOCATED_COLUMN_ID];
// Fonksiyon: TERIM.terbiyeIsEmri okuma anında rejimden çözülür (modül sabiti donar).
const orderAllocationTitle = () =>
  `${TERIM.terbiyeIsEmri.cumleBasiCogul.ayrilma} bu siparişe planlanan pay / sipariş metresi (m). Plandır; sevk değildir.`;
/** Başlık ⓘ açıklaması — örnekli tam cümle. */
const orderAllocationDescription = () =>
  `${TERIM.terbiyeIsEmri.cumleBasiCogul.ayrilma} bu siparişe planlanan metre ile siparişin metre kalemlerinin toplamı. ` +
  `Örnek: 352 / 1000 = siparişin 352 metresi üretimde ayrıldı. Tek siparişe bağlı ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme} elle pay yazılmadıysa ` +
  "payın tamamı (sipariş miktarı kadar) kendiliğinden bu siparişe sayılır. Plandır; karşılama sevkte olur.";

/** Ölçülemeyen (MT kalemsiz) ya da eski sunucu → null ("—"). */
export function orderAllocationParts(o: Pick<Order, "allocatedMeters" | "measuredMeters" | "allocationState">) {
  if (o.measuredMeters == null) return null;
  return allocationCellParts(o.allocatedMeters, o.measuredMeters, o.allocationState);
}

function AllocationCell({ order }: { order: Order }) {
  const p = orderAllocationParts(order);
  if (!p) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className={cn("whitespace-nowrap tabular-nums text-xs", ALLOCATION_STATE_CLASS[p.state])} title={`${orderAllocationTitle()} —${ALLOCATION_STATE_LABEL[p.state]}`}>
      {p.text}
    </span>
  );
}

/** Termin hücresi — düz tarih (fabrika günü); kalan/geçen gün rozeti yok (kullanıcı kararı 2026-11-12). */
function DeadlineCell({ order }: { order: Order }) {
  if (!order.deadline) return <span className="text-muted-foreground text-xs">—</span>;
  return <span className="text-xs tabular-nums">{formatCalendarDay(order.deadline, "dd.MM.yyyy")}</span>;
}

/**
 * ⚠️ İŞ EMRİ KOLONU ÜRETİM MODÜLÜ KAPALIYKEN DÜŞER (`productionEnabled`,
 * varsayılan AÇIK — `financeEnabled` ile İLGİSİ YOK): alım-satım
 * firması üretim yapmıyor, o kolon her satırda "İş emri yok" basıyor ve
 * ekranın en geniş kolonlarından birini hiçbir bilgi taşımadan işgal ediyordu.
 * Fabrikada BİREBİR bugünkü (bekçi: orders-regime.test.ts).
 */
export function buildOrderColumns(pricingEnabled: boolean, productionEnabled = true): ColumnDef<Order>[] {
  return [
    // "Nerede?" üretim verisinden türer (sunucu üretim kapalıyken `nerede: null`) → o da düşer.
    ...(productionEnabled ? orderColumns : orderColumns.filter((c) => c.id !== "workOrder" && c.id !== "where")),
    ...(pricingEnabled
      ? [
          {
            id: "totalAmount",
            header: "Tutar",
            meta: { label: "Tutar", exportValue: (o: Order) => totalAmountText(o) ?? "" },
            cell: ({ row }) => {
              const text = totalAmountText(row.original);
              if (!text) return <span className="text-muted-foreground text-xs">—</span>;
              return <span className="tabular-nums text-xs">{text}</span>;
            },
          } as ColumnDef<Order>,
        ]
      : []),
  ];
}

export const orderColumns: ColumnDef<Order>[] = [
  {
    accessorKey: "orderNumber",
    header: "Sipariş No",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.orderNumber}</span>,
  },
  {
    id: "customer",
    header: () => <SortableHeader field="customer" label="Müşteri" />,
    meta: { label: "Müşteri", exportValue: (o: Order) => o.customer?.name ?? "" },
    cell: ({ row }) =>
      row.original.customer?.name ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "branch",
    header: () => <SortableHeader field="branch" label="Şube" />,
    meta: { label: "Şube", exportValue: (o: Order) => o.branch?.name ?? "" },
    cell: ({ row }) =>
      row.original.branch?.name ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "items",
    header: "Kumaş",
    meta: { label: "Kumaş", exportValue: (o: Order) => lineLabelsText(o.lines, "item") },
    cell: ({ row }) => <LineLabelsCell lines={row.original.lines} kind="item" />,
  },
  {
    id: "colors",
    header: "Renk",
    meta: { label: "Renk", exportValue: (o: Order) => lineLabelsText(o.lines, "color") },
    cell: ({ row }) => <LineLabelsCell lines={row.original.lines} kind="color" />,
  },
  {
    accessorKey: "orderDate",
    header: () => <SortableHeader field="orderDate" label="Sipariş Tarihi" />,
    meta: { label: "Sipariş Tarihi", exportValue: (o: Order) => safeFormat(o.orderDate, "dd.MM.yyyy", "") },
    cell: ({ row }) => safeFormat(row.original.orderDate, "dd.MM.yyyy"),
  },
  {
    accessorKey: "deadline",
    header: () => <SortableHeader field="deadline" label="Termin" />,
    meta: {
      label: "Termin",
      exportValue: (o: Order) => (o.deadline ? formatCalendarDay(o.deadline, "dd.MM.yyyy") : ""),
    },
    cell: ({ row }) => <DeadlineCell order={row.original} />,
  },
  {
    id: "lines",
    header: () => <SortableHeader field="lineCount" label="Kalem" />,
    meta: { label: "Kalem", exportValue: (o: Order) => o.lines?.length ?? 0 },
    cell: ({ row }) => <Badge variant="muted">{row.original.lines?.length ?? 0}</Badge>,
  },
  {
    // TEK sevk sütunu (eski "Sevk" + durum rozeti birleşti): günlük dil, BRÜT sevk
    // ("Bir kısmı gönderildi (1.200 / 2.400 m)"); ekran = Excel/PDF (`orderShipText`).
    id: "shipped",
    header: "Sevk durumu",
    meta: { label: "Sevk durumu", exportValue: (o: Order) => orderShipText(o) },
    cell: ({ row }) => <ShipCell order={row.original} />,
  },
  {
    // Gönderilen / istenen metre — gönderilmemiş siparişte de istenen metre görünür
    // (cümle sütunu yalnız kısmi sevkte sayı yazar). Sıralama sevk edilen metreye göre.
    id: "metre",
    header: () => <SortableHeader field="shippedQty" label="Metre" />,
    meta: { label: "Metre", exportValue: (o: Order) => orderMetreText(o) },
    cell: ({ row }) => <MetreCell order={row.original} />,
  },
  {
    // Planlanan pay / sipariş metresi + durum — ikisi de sunucudan; varsayılan AÇIK, sıralama/süzme yok.
    id: ALLOCATED_COLUMN_ID,
    header: "Planlanan pay",
    enableSorting: false,
    meta: {
      label: "Planlanan pay",
      description: orderAllocationDescription,
      exportValue: (o: Order) => allocationExportText(orderAllocationParts(o)),
    },
    cell: ({ row }) => <AllocationCell order={row.original} />,
  },
  {
    // "Nerede?" — A4 "Genel durum"un yerine geçer; cümle `order-where-text.ts`te tek yerde kurulur.
    id: "where",
    header: "Nerede?",
    meta: { label: "Nerede?", exportValue: (o: Order) => orderWhereExportText(o) },
    cell: ({ row }) => <WhereCell order={row.original} />,
  },
  {
    id: "workOrder",
    header: "Üretim",
    meta: {
      label: "Üretim",
      exportValue: (o: Order) => rollupExportText(o),
      // Ekranda sayaç rozeti var; dosyada süzülebilir etiket + ayrı sayı sütunu.
      exportExtras: [{ label: "İE sayısı", value: (o: Order) => deriveWoRollup(o.lines).activeCount }],
    },
    cell: ({ row }) => <WorkOrderRollupCell order={row.original} />,
  },
];
