// Cariler listesinden açılan geniş "Cari özeti" penceresi (Adnan F3, 2026-12). Veri ve bölümler cari kartının
// "Özet" sekmesiyle AYNI kaynaktan (`useCustomerSummary*`, şerit, tablolar); burada yalnız düzen: künye → şerit →
// sekmeler. Rakamlar uçların verdiği toplamlardır (istemcide sayma yok); sevk BRÜT, iade ayrı belge.
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InfoPopover } from "@/components/ui/info-popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/format";
import { CustomerSummaryStrip } from "@/pages/Customers/summary/CustomerSummaryStrip";
import { OpenOrdersTable, RecentOrdersTable, ReturnsTable, ShipmentsTable } from "@/pages/Customers/summary/CustomerSummaryTables";
import { summaryPaths } from "@/pages/Customers/summary/CustomerSummaryTab";
import { SummarySection } from "@/pages/Customers/summary/SummarySection";
import { SUMMARY_LIMIT } from "@/pages/Customers/summary/customerSummaryService";
import {
  useCustomerSummaryAccess, useCustomerSummaryQueries, type CustomerSummaryAccess, type CustomerSummaryQueries,
} from "@/pages/Customers/summary/useCustomerSummary";
import { cariRecordPath, type CariRowItem } from "./cari-row";
import { orderPath, shipmentPath } from "./cari-sources";
import { CariIdentity } from "./CariSidePanel";

interface Props {
  /** null → pencere kapalı. Yalnız kartlı müşteri (`kind === "CUSTOMER"`). */
  row: CariRowItem | null;
  onOpenChange: (open: boolean) => void;
}

export function CariOverviewDialog({ row, onOpenChange }: Props) {
  return (
    <Dialog open={row !== null} onOpenChange={onOpenChange}>
      <DialogContent
        // Genişlik kapsayıcıya göre; yükseklik sabit, künye + şerit yerinde durur.
        className="flex h-[88vh] w-[min(1400px,calc(100%-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0"
        data-testid="cari-overview"
      >
        {row ? <OverviewBody key={row.id} row={row} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function OverviewBody({ row, onClose }: { row: CariRowItem; onClose: () => void }) {
  const navigate = useNavigate();
  const access = useCustomerSummaryAccess();
  const q = useCustomerSummaryQueries(row.id, access);
  // Satırdan kayda: pencere kapanır, hedef ekran açılır.
  const go = (path: string) => {
    onClose();
    void navigate(path);
  };
  const tabs = overviewTabs(row.id, access, q, go);
  return (
    <>
      <div className="flex shrink-0 items-start gap-4 border-b px-6 py-4 pr-14">
        <DialogTitle className="sr-only">Cari özeti: {row.name}</DialogTitle>
        <DialogDescription className="sr-only">Siparişler, sevkler, iadeler ve bakiye</DialogDescription>
        <div className="min-w-0 flex-1">
          <CariIdentity row={row} size="lg" />
        </div>
        <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => go(cariRecordPath(row.id))}>
          <Maximize2 className="h-3.5 w-3.5" /> Tam sayfa
        </Button>
      </div>
      <div className="shrink-0 border-b bg-muted/20 px-6 py-3 empty:hidden">
        <CustomerSummaryStrip access={access} q={q} />
      </div>
      {tabs.length === 0 ? (
        <p className="px-6 py-8 text-sm text-muted-foreground">Bu cari için görebileceğin özet bölümü yok.</p>
      ) : (
        <Tabs defaultValue={tabs[0]!.value} className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 px-6 pt-3">
            <TabsList>
              {tabs.map((t) => (
                <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                  {t.label}
                  {t.count != null && <span className="text-xs tabular-nums text-muted-foreground">{formatNumber(t.count, 0)}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
            <span className="ml-auto">
              <InfoPopover side="left" desc="Sevk rakamları brüttür; iade ayrı belgedir, sevkten düşülmez. İptal edilen siparişler sayılmaz. Satıra tıklayınca kayıt açılır." />
            </span>
          </div>
          {tabs.map((t) => (
            <TabsContent key={t.value} value={t.value} className="mt-0 min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-6 pt-3">
              {t.body}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </>
  );
}

interface OverviewTab {
  value: string;
  label: string;
  /** Sekme adının yanındaki toplam — yalnız ucun verdiği sayı. */
  count?: number;
  body: ReactNode;
}

/** İzinli bölümlerden sekmeler; izni olmayan sekme hiç kurulmaz (istek de atılmaz). */
function overviewTabs(customerId: string, access: CustomerSummaryAccess, q: CustomerSummaryQueries, go: (path: string) => void): OverviewTab[] {
  const p = summaryPaths(customerId);
  const last = `son ${SUMMARY_LIMIT}`;
  const open = q.open.data?.data ?? [];
  const orders = q.orders.data?.data ?? [];
  const shipments = q.shipments.data?.data ?? [];
  const returns = q.returns.data?.data ?? [];
  const tabs: OverviewTab[] = [];
  if (access.orders || access.shipping) {
    tabs.push({
      value: "orders",
      label: "Siparişler",
      count: q.stats.data?.data.totalCount,
      body: (
        <>
          {access.shipping && (
            <SummarySection title="Açık siparişler" query={q.open} empty={open.length === 0} seeAllPath={access.link.orders ? p.openOrders : undefined}>
              <OpenOrdersTable orders={open} onOpen={access.link.orders ? (r) => go(orderPath(r.order.id)) : undefined} />
            </SummarySection>
          )}
          {access.orders && (
            <SummarySection title="Son siparişler" note={last} query={q.orders} empty={orders.length === 0} seeAllPath={access.link.orders ? p.orders : undefined}>
              <RecentOrdersTable rows={orders} onOpen={access.link.orders ? (o) => go(orderPath(o.id)) : undefined} />
            </SummarySection>
          )}
        </>
      ),
    });
  }
  if (access.shipping) {
    tabs.push({
      value: "shipments",
      label: "Sevkler",
      count: q.shipments.data?.summary?.shipmentCount,
      body: (
        <SummarySection title="Sevk edilenler" note={`${last} · brüt`} query={q.shipments} empty={shipments.length === 0} seeAllPath={access.link.shipping ? p.shipments : undefined}>
          <ShipmentsTable rows={shipments} onOpen={access.link.shipping ? (s) => go(shipmentPath(s)) : undefined} />
        </SummarySection>
      ),
    });
  }
  if (access.returns) {
    tabs.push({
      value: "returns",
      label: "İadeler",
      count: q.returns.data?.summary?.count,
      body: (
        <SummarySection title="İadeler" note={`${last} · ayrı belge`} query={q.returns} empty={returns.length === 0} seeAllPath={access.link.returns ? p.returns : undefined}>
          <ReturnsTable rows={returns} />
        </SummarySection>
      ),
    });
  }
  return tabs;
}
