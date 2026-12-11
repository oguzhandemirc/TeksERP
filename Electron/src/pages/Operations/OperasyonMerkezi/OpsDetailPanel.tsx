// Operasyon Merkezi — sağ detay paneli: kalemin zincir özeti + bağlı belgeler (tıklanınca kendi ekranında açılır)
// + sevkiyatlar (BRÜT) + serbest depo notu. Liste görünür kalır; Esc paneli kapatır (monitör modundan önce).
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { RecordSidePanel } from "@/components/record/RecordSidePanel";
import { RecordFacts, RecordSectionTitle } from "@/components/record/RecordBits";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import { Button } from "@/components/ui/button";
import { fmtCalendarDay, fmtFactoryDate } from "@/lib/factory-time";
import { formatQty } from "@/lib/format";
import { apiErrorMessage } from "@/services/apiClient";
import { RiskChip, devereText, dokumaText, isMeasuredRow, meterText, terbiyeText } from "./columns";
import { opsDetailGroups, type OpsDetailGroup } from "./detail-links";
import { fetchOpsDetail, OPS_QUERY_KEY } from "./service";
import type { OpsRow } from "./types";

interface Props {
  row: OpsRow;
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}


/** Bağlı belge grubu — her satır belgeyi kendi ekranında açar (⌘/Ctrl+tık yeni sekme). */
function LinkGroup({ group }: { group: OpsDetailGroup }) {
  const open = useOpenTarget();
  return (
    <section data-testid={`ops-group-${group.key}`}>
      <RecordSectionTitle>{group.title}</RecordSectionTitle>
      <ul className="space-y-1">
        {group.items.map((it) => (
          <li key={it.key}>
            {it.to === undefined ? (
              <span className="block px-2 py-1 text-sm">
                <span className="text-xs">{it.label}</span>
                {it.sub && <span className="ml-2 text-xs text-muted-foreground">{it.sub}</span>}
              </span>
            ) : (
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted"
              onClick={(e) => open(it.to as string, e)}
            >
              <span className="min-w-0">
                <span className="text-xs text-primary">{it.label}</span>
                {it.sub && <span className="ml-2 text-xs text-muted-foreground">{it.sub}</span>}
              </span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OpsDetailPanel({ row, onClose, onPrev, onNext }: Props) {
  const q = useQuery({ queryKey: [OPS_QUERY_KEY, "detail", row.lineId], queryFn: () => fetchOpsDetail(row.lineId) });
  const groups = q.data ? opsDetailGroups(q.data) : [];
  const has = (k: "devere" | "dokuma" | "terbiye") => Object.prototype.hasOwnProperty.call(row, k);

  return (
    <RecordSidePanel
      label={`Sipariş kalemi: ${row.order.no} · ${row.item.name}`}
      onClose={onClose}
      onPrev={onPrev}
      onNext={onNext}
      header={
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{row.order.no}</span>
            <RiskChip risk={row.risk} />
          </div>
          <div className="truncate text-sm">{row.customer.name}</div>
          <div className="truncate text-xs text-muted-foreground">{[row.item.name, row.color?.name].filter(Boolean).join(" · ")}</div>
        </div>
      }
    >
      <RecordFacts
        facts={[
          { key: "termin", label: "Termin", value: fmtCalendarDay(row.order.deadline) },
          { key: "plan", label: "Plan bitiş", value: row.planBitis ? fmtFactoryDate(row.planBitis) : null },
          { key: "devere", label: "Devere", value: has("devere") ? devereText(row) : null },
          { key: "dokuma", label: "Dokuma", value: has("dokuma") ? dokumaText(row) : null },
          { key: "terbiye", label: "Terbiye", value: has("terbiye") ? terbiyeText(row) : null },
          { key: "hazir", label: "Sevke hazır", value: isMeasuredRow(row) ? `${meterText(row, row.hazirM)} m` : "— (metre dışı)" },
          { key: "sevk", label: "Sevk (brüt)", value: isMeasuredRow(row) ? `${meterText(row, row.sevkM)} m` : "— (metre dışı)" },
          { key: "kalan", label: "Kalan", value: isMeasuredRow(row) ? `${meterText(row, row.kalanM)} m` : "— (metre dışı)" },
        ]}
      />
      {row.terbiye && row.terbiye.istasyonlar.length > 0 && (
        <section>
          <RecordSectionTitle>Toplar nerede</RecordSectionTitle>
          <ul className="space-y-1 text-sm">
            {row.terbiye.istasyonlar.map((s) => (
              <li key={s.id} className="flex justify-between gap-2">
                <span className="truncate">{s.ad}</span>
                <span className="tabular-nums text-muted-foreground">{s.topSayisi} top · {formatQty(s.metre, 1)} m</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {q.isLoading && <p className="text-sm text-muted-foreground">Bağlı belgeler yükleniyor…</p>}
      {q.isError && (
        <div className="text-sm">
          <p className="text-destructive">{apiErrorMessage(q.error, "Bağlı belgeler yüklenemedi.")}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void q.refetch()}>Tekrar dene</Button>
        </div>
      )}
      {groups.map((g) => (
        <LinkGroup key={g.key} group={g} />
      ))}
      {q.data?.serbestDepo && q.data.serbestDepo.metre > 0 && (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" data-testid="ops-free-stock">
          Depoda bu kumaş/renkten {formatQty(q.data.serbestDepo.metre, 1)} m serbest top var; kalemler arasında paylaşılır, bu kaleme ayrılmış değildir.
        </p>
      )}
    </RecordSidePanel>
  );
}
