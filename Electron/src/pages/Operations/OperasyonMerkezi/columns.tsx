// Operasyon Merkezi sütunları — zincir soldan sağa: sipariş → termin → devere → dokuma → terbiye (istasyon, %) →
// hazır → sevk (BRÜT) → kalan → risk. Yanıtta anahtarı olmayan alanın (izin/modül) sütunu HİÇ çizilmez.
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { fmtCalendarDay, fmtFactoryDate } from "@/lib/factory-time";
import { formatQty } from "@/lib/format";
import { unitLabel } from "@/lib/item-unit";
import { TERIM } from "@/lib/terim";
import { RISK_HINT, RISK_LABEL, RISK_VARIANT, statusLabel } from "./labels";
import type { OpsRisk, OpsRow, OpsTableRow } from "./types";

/** Hangi zincir alanları yanıtta var (anahtar varlığı; değer `null` olabilir). */
export interface OpsKeyPresence {
  devere: boolean;
  dokuma: boolean;
  terbiye: boolean;
}

/** Uç anahtarı düşürdüyse (izin yok / modül kapalı) bütün satırlarda yoktur; tek satırda varsa sütun çizilir. */
export function opsKeyPresence(rows: readonly OpsRow[]): OpsKeyPresence {
  const has = (k: keyof OpsKeyPresence) => rows.some((r) => Object.prototype.hasOwnProperty.call(r, k));
  return { devere: has("devere"), dokuma: has("dokuma"), terbiye: has("terbiye") };
}

const m = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatQty(v, 1));
const right = (label: string) => ({ label, align: "right" as const });

export function RiskChip({ risk }: { risk: OpsRisk }) {
  return (
    <Badge variant={RISK_VARIANT[risk]} title={RISK_HINT[risk]} data-risk={risk}>
      {RISK_LABEL[risk]}
    </Badge>
  );
}

export function devereText(r: OpsRow): string {
  const d = r.devere;
  if (!d || d.toplam === 0) return "—";
  return `${d.biten + d.takili + d.hazir}/${d.toplam} levent`;
}

export function dokumaText(r: OpsRow): string {
  const d = r.dokuma;
  if (!d) return "—";
  const planned = d.plannedM !== null ? ` / ${m(d.plannedM)}` : "";
  return `${m(d.producedM)}${planned} m`;
}

export function terbiyeText(r: OpsRow): string {
  const t = r.terbiye;
  if (!t) return "—";
  const where = t.istasyonlar.map((s) => s.ad).join(", ") || statusLabel(t.status);
  return t.rotaPct !== null ? `${where} · %${Math.round(t.rotaPct)}` : where;
}

const HEAD: ColumnDef<OpsTableRow>[] = [
  {
    id: "order",
    header: "Sipariş",
    meta: { label: "Sipariş", exportValue: (r: OpsTableRow) => r.order.no },
    cell: ({ row: { original: r } }) => (
      <div className="min-w-0">
        <div className="font-mono text-xs">{r.order.no}</div>
        <div className="truncate text-xs text-muted-foreground">{r.customer.name}</div>
      </div>
    ),
  },
  {
    id: "item",
    header: "Kumaş / renk",
    meta: { label: "Kumaş / renk", exportValue: (r: OpsTableRow) => [r.item.name, r.color?.name].filter(Boolean).join(" · ") },
    cell: ({ row: { original: r } }) => (
      <div className="min-w-0">
        <div className="truncate">{r.item.name}</div>
        {r.color && <div className="truncate text-xs text-muted-foreground">{r.color.name}</div>}
      </div>
    ),
  },
  {
    id: "quantity",
    header: "Miktar",
    meta: { ...right("Miktar"), exportValue: (r: OpsTableRow) => `${m(r.quantity)} ${unitLabel(r.unit)}` },
    cell: ({ row: { original: r } }) => <span className="tabular-nums">{m(r.quantity)} {unitLabel(r.unit)}</span>,
  },
  {
    id: "deadline",
    header: "Termin",
    meta: { label: "Termin", exportValue: (r: OpsTableRow) => fmtCalendarDay(r.order.deadline) },
    cell: ({ row: { original: r } }) => <span className="tabular-nums">{fmtCalendarDay(r.order.deadline)}</span>,
  },
];

const DEVERE: ColumnDef<OpsTableRow> = {
  id: "devere",
  header: "Devere",
  meta: { label: "Devere", description: "Kaleme bağlı leventlerden hazır, tezgaha takılı ya da biten / toplam (ör. 3/4 levent).", exportValue: devereText },
  cell: ({ row }) => <span className="tabular-nums">{devereText(row.original)}</span>,
};

const DOKUMA: ColumnDef<OpsTableRow> = {
  id: "dokuma",
  header: "Dokuma",
  meta: { label: "Dokuma", description: `Bağlı ${TERIM.dokumaIsEmri.cekimKucuk.ilgi} dokunan / planlanan metresi; birden çok iş varsa süren iş gösterilir, (+1) öteki işlerin sayısıdır.`, exportValue: dokumaText },
  cell: ({ row: { original: r } }) => (
    <span className="tabular-nums">
      {dokumaText(r)}
      {r.dokuma && r.dokuma.adet > 1 && <span className="ml-1 text-xs text-muted-foreground">(+{r.dokuma.adet - 1})</span>}
    </span>
  ),
};

const TERBIYE: ColumnDef<OpsTableRow> = {
  id: "terbiye",
  header: "Terbiye",
  meta: { label: "Terbiye", description: "Bağlı işin topları şu an hangi istasyonda ve rotanın yüzde kaçı tamamlandı (ör. Ram · %60).", exportValue: terbiyeText },
  cell: ({ row }) => <span className="block max-w-[16rem] truncate" title={terbiyeText(row.original)}>{terbiyeText(row.original)}</span>,
};

const TAIL: ColumnDef<OpsTableRow>[] = [
  {
    id: "hazir",
    header: "Hazır",
    meta: { ...right("Hazır"), summable: true, description: "Kaleme bağlı üretimin sevke hazır metresi. Serbest depo metresi kalemler arasında paylaşıldığı için yalnız detay panelinde görünür.", exportValue: (r: OpsTableRow) => r.hazirM },
    cell: ({ row }) => <span className="tabular-nums">{m(row.original.hazirM)}</span>,
  },
  {
    id: "sevk",
    header: "Sevk",
    meta: { ...right("Sevk"), summable: true, description: "Sevk edilen BRÜT metre; iade ayrı belgedir, bu sayıyı düşürmez.", exportValue: (r: OpsTableRow) => r.sevkM },
    cell: ({ row }) => <span className="tabular-nums">{m(row.original.sevkM)}</span>,
  },
  {
    id: "kalan",
    header: "Kalan",
    meta: { ...right("Kalan"), summable: true, description: "Sipariş miktarından sevk edilen düşülünce kalan metre (ör. 1000 − 400 = 600).", exportValue: (r: OpsTableRow) => r.kalanM },
    cell: ({ row }) => <span className="font-semibold tabular-nums">{m(row.original.kalanM)}</span>,
  },
  {
    id: "risk",
    header: "Risk",
    meta: { label: "Risk", description: "Gecikti: termin geçti · Riskli: termin yaklaştı ya da plan bitişi terminden sonra · Zamanında · Bekliyor: iş açılmadı.", exportValue: (r: OpsTableRow) => RISK_LABEL[r.risk] },
    cell: ({ row: { original: r } }) => (
      <span className="inline-flex flex-col items-start gap-0.5">
        <RiskChip risk={r.risk} />
        {r.planBitis && <span className="text-[11px] text-muted-foreground">Plan bitiş {fmtFactoryDate(r.planBitis)}</span>}
      </span>
    ),
  },
];

export function buildOpsColumns(p: OpsKeyPresence): ColumnDef<OpsTableRow>[] {
  return [...HEAD, ...(p.devere ? [DEVERE] : []), ...(p.dokuma ? [DOKUMA] : []), ...(p.terbiye ? [TERBIYE] : []), ...TAIL];
}
