// =============================================================================
// MAKİNE KARNESİ — tezgâh başına metre, kusur, 4 puan (100 m²), 1. kalite; kumaş/vardiya/dokumacı kırılımı
// =============================================================================
// Filtreler SUNUCUDA (dönem · tezgâh · kumaş · vardiya · dokumacı · lot); seçenekler raporun kendi
// `meta.secenekler`inden. İstemci hesap yapmaz; puan kaynağı (ölçülen / tahmin) sayfada ve kâğıtta yazılı.
// =============================================================================
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Callout } from "@/components/ui/callout";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiErrorText } from "@/lib/api-error";
import { formatDisplay } from "@/lib/format";
import { DetailTable, MetricCard, ReportDateFilter, ReportExportBar, ReportFilterNotes, ReportPageLayout } from "../_components";
import { useFactoryRange } from "./DokumaShared";
import { useUrlFilter } from "./leventShared";
import { DokumaFilterBar } from "./DokumaFilterBar";
import { optionLabel } from "./dokumaFilters";
import { secenekOptions } from "./leventReportTypes";
import {
  KIRILIMLAR, MAKINE_COLUMNS, buildMakineKarnesiExport, kirilimColumns, makineKarnesiApi, pctText, scoreText, sourceNotes, type KarneColumn, type KarneOlcu,
} from "./makineKarnesi";

function toColumns<R>(cols: KarneColumn<R>[]): ColumnDef<R, unknown>[] {
  return cols.map((c) => ({
    id: c.key,
    meta: { exportValue: (r: R) => c.display(r) },
    header: () => <span className={c.align === "right" ? "block text-right" : undefined}>{c.header}</span>,
    cell: ({ row }) => {
      const text = c.display(row.original);
      const muted = text === "—" || text === "Ölçülemedi";
      return <span className={`${c.align === "right" ? "block text-right tabular-nums" : c.key === "kaynak" ? "text-xs" : "font-medium"} ${muted ? "text-muted-foreground" : ""}`}>{text}</span>;
    },
  }));
}
const machineColumns = toColumns(MAKINE_COLUMNS);
const breakdownColumns = Object.fromEntries(KIRILIMLAR.map((k) => [k.key, toColumns(kirilimColumns(k.baslik))]));

function SummaryCards({ o, loading }: { o: KarneOlcu | undefined; loading: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <MetricCard label="Dokunan" value={o ? `${formatDisplay(o.metre, 0)} m` : null} hint={o ? `${o.top} top` : undefined} isLoading={loading} />
      <MetricCard label="Puan / 100 m²" value={o ? scoreText(o.yuzM2Puan) : null} hint={o ? `${o.toplamPuan} puan · ${o.kusur} kusur` : undefined} isLoading={loading} />
      <MetricCard label="1. kalite" value={o ? pctText(o.birinciKalitePct) : null} hint="metreye göre" isLoading={loading} />
      <MetricCard label="Puan tahmini" value={o ? String(o.kaynak.tahminiKusur) : null} hint="kusur türü varsayılanıyla puanlanan kusur" tone={o?.kaynak.tahminiKusur ? "warn" : "neutral"} isLoading={loading} />
    </div>
  );
}

export function MakineKarnesiPage() {
  const range = useFactoryRange("dokuma/makine-karnesi");
  const [machineId, setMachine] = useUrlFilter("tezgah");
  const [itemId, setItem] = useUrlFilter("kumas");
  const [vardiya, setVardiya] = useUrlFilter("vardiya");
  const [dokumaciId, setDokumaci] = useUrlFilter("dokumaci");
  const [lotNo, setLot] = useUrlFilter("lot");
  const [lotDraft, setLotDraft] = useState(lotNo);
  const q = useQuery({
    queryKey: ["reports", "dokuma", "makine-karnesi", range.from, range.to, machineId, itemId, vardiya, dokumaciId, lotNo],
    queryFn: () => makineKarnesiApi.report({ from: range.from, to: range.to, machineId, itemId, vardiya, dokumaciId, lotNo }),
    enabled: range.ready,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const report = q.data?.data;
  const sec = report?.meta.secenekler;
  const opts = useMemo(() => ({
    machine: secenekOptions(sec?.machineId),
    item: secenekOptions(sec?.itemId),
    vardiya: (sec?.vardiya ?? []).map((v) => ({ id: v.code, label: v.ad })),
    dokumaci: secenekOptions(sec?.dokumaciId),
  }), [sec]);
  const filterNotes = useMemo(() => {
    const n: string[] = [];
    const add = (label: string, v: string | null) => { if (v) n.push(`${label}: ${v}`); };
    add("Tezgâh", optionLabel(opts.machine, machineId));
    add("Kumaş", optionLabel(opts.item, itemId));
    add("Vardiya", optionLabel(opts.vardiya, vardiya));
    add("Dokumacı", optionLabel(opts.dokumaci, dokumaciId));
    add("İplik lotu", lotNo || null);
    return n;
  }, [opts, machineId, itemId, vardiya, dokumaciId, lotNo]);
  const notes = useMemo(() => (report ? sourceNotes(report) : []), [report]);
  const spec = useMemo(() => () => (report ? buildMakineKarnesiExport({ report, range, filterNotes }) : null), [report, range, filterNotes]);
  const o = report?.ozet;
  const commitLot = () => setLot(lotDraft.trim());
  const filters = (
    <>
      <ReportDateFilter reportKey="dokuma/makine-karnesi" />
      <div className="flex flex-wrap items-end gap-3 border-b px-4 py-3">
        <DokumaFilterBar id="mk-tezgah" label="Tezgâh" value={machineId} options={opts.machine} onChange={setMachine} />
        <DokumaFilterBar id="mk-kumas" label="Kumaş" value={itemId} options={opts.item} onChange={setItem} />
        <DokumaFilterBar id="mk-vardiya" label="Vardiya" value={vardiya} options={opts.vardiya} onChange={setVardiya} />
        <DokumaFilterBar id="mk-dokumaci" label="Dokumacı" value={dokumaciId} options={opts.dokumaci} onChange={setDokumaci} />
        <div className="space-y-1">
          <Label htmlFor="mk-lot">İplik lotu</Label>
          <Input id="mk-lot" className="w-40" value={lotDraft} placeholder="Lot no" onChange={(e) => setLotDraft(e.target.value)} onBlur={commitLot} onKeyDown={(e) => { if (e.key === "Enter") commitLot(); }} />
        </div>
      </div>
    </>
  );

  return (
    <ReportPageLayout
      reportKey="dokuma/makine-karnesi"
      title="Makine Karnesi"
      description="Tezgâhları dokudukları kumaşın kalitesine göre ölçer: 4 puan sistemiyle 100 m² başına kusur puanı ve birinci kalite oranı."
      filters={filters}
      actions={<ReportExportBar disabled={!report} buildSpec={spec} />}
    >
      <ReportFilterNotes notes={filterNotes} />
      {q.isError ? <Callout tone="danger">{apiErrorText(q.error, "Makine karnesi alınamadı.")}</Callout> : null}
      <SummaryCards o={o} loading={q.isLoading} />
      {notes.length ? <Callout tone="warning">{notes.map((n) => <p key={n}>{n}</p>)}</Callout> : null}
      <DetailTable title="Tezgâh başına" description="Muayeneli topta puan 4 puan muayenesinden; muayenesiz topta saha hata kaydından." data={report?.satirlar ?? []} columns={machineColumns} isLoading={q.isLoading} emptyLabel="Bu dönemde tezgâha bağlı (doff'lu) top yok." />
      <Tabs defaultValue="kumas">
        <TabsList>{KIRILIMLAR.map((k) => <TabsTrigger key={k.key} value={k.key}>{k.baslik}</TabsTrigger>)}</TabsList>
        {KIRILIMLAR.map((k) => (
          <TabsContent key={k.key} value={k.key}>
            <DetailTable title={`${k.baslik} kırılımı`} data={report?.kirilimlar[k.key] ?? []} columns={breakdownColumns[k.key]!} isLoading={q.isLoading} emptyLabel="Kayıt yok." />
          </TabsContent>
        ))}
      </Tabs>
      {report ? <p className="px-1 text-xs text-muted-foreground">{report.meta.vardiyaNotu}</p> : null}
    </ReportPageLayout>
  );
}
