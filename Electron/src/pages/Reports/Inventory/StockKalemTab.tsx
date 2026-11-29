// Depo raporu "Kalem ve top" sekmesi: Ham | Bitmiş, Kalem bazında | Top bazında, Filtre. Süzme SUNUCUDA; kalem satırına
// tıklanınca o kalemin topları açılır (sunucu `kalem` filtresi). Excel/PDF açık görünümün tablosunu basar.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { DetailTable } from "../_components/DetailTable";
import { fmtInt, fmtNum } from "../_components/formatters";
import type { ReportExportSpec } from "../_components/reportExport";
import { bitmisColumns, hamColumns, right, rollColumns } from "./stockKalemColumns";
import {
  anyKg,
  buildStockKalemExport,
  kalemErrorText,
  kalemLabel,
  stockKalemApi,
  stockKalemKey,
  stockKalemRollsKey,
  type KalemBolum,
  type KalemGorunum,
  type StockKalemBitmisRow,
  type StockKalemHamRow,
  type StockKalemRow,
} from "./stockKalem";

interface Props {
  /** Çerçevenin dışa aktarım çubuğu açık görünümün spec'ini bu kurucudan alır. */
  onExportBuilder: (build: () => ReportExportSpec | null) => void;
}

export function StockKalemTab({ onExportBuilder }: Props) {
  const [bolum, setBolum] = useState<KalemBolum>("bitmis");
  const [gorunum, setGorunum] = useState<KalemGorunum>("kalem");
  const [text, setText] = useState("");
  const filtre = useDebouncedValue(text.trim(), 350);
  // Kalem satırından gelinen top görünümü: sunucu yalnız o kalemin toplarını döner.
  const [kalem, setKalem] = useState<{ key: string; label: string } | null>(null);

  // Kalem adları (top tablosunun "Kalem" kolonu) filtresiz listeden; filtreli tablo ayrı sorgu.
  const all = useQuery({ queryKey: stockKalemKey(""), queryFn: () => stockKalemApi.kalemler("") });
  const kalemQ = useQuery({ queryKey: stockKalemKey(filtre), queryFn: () => stockKalemApi.kalemler(filtre), enabled: gorunum === "kalem" });
  const rollsQ = useQuery({
    queryKey: stockKalemRollsKey(bolum, filtre, kalem?.key ?? null),
    queryFn: () => stockKalemApi.toplar(bolum, filtre, kalem?.key ?? null),
    enabled: gorunum === "top",
  });

  const labels = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of [...(all.data?.data.ham ?? []), ...(all.data?.data.bitmis ?? [])]) m.set(r.key, kalemLabel(r));
    return m;
  }, [all.data]);
  const labelOf = useCallback((key: string) => labels.get(key) ?? "—", [labels]);

  const k = kalemQ.data?.data;
  const rolls = rollsQ.data?.data[bolum];
  const active = gorunum === "kalem" ? kalemQ : rollsQ;
  const warnings = useMemo(() => active.data?.warnings ?? [], [active.data]);

  useEffect(() => {
    onExportBuilder(() => buildStockKalemExport({ bolum, gorunum, filtre, kalemAdi: gorunum === "top" ? (kalem?.label ?? null) : null, warnings }, k, rolls));
  }, [onExportBuilder, bolum, gorunum, filtre, kalem, warnings, k, rolls]);

  const pick = useCallback((r: StockKalemRow) => {
    setKalem({ key: r.key, label: kalemLabel(r) });
    setGorunum("top");
  }, []);
  const changeBolum = (v: string) => {
    setBolum(v as KalemBolum);
    setKalem(null);
  };

  const t = all.data?.data.totals;
  const dusen = active.data?.suzgec?.dusenSatir;
  return (
    <div className="flex flex-col gap-4">
      <Toolbar
        bolum={bolum}
        onBolum={changeBolum}
        gorunum={gorunum}
        onGorunum={setGorunum}
        text={text}
        onText={setText}
        counts={t ? { ham: t.hamCount, bitmis: t.bitmisCount } : null}
        kalemAdi={gorunum === "top" ? (kalem?.label ?? null) : null}
        onClearKalem={() => setKalem(null)}
      />
      {[...warnings, ...(dusen ? [`Filtre ${fmtInt(dusen)} satırı gizledi.`] : [])].map((w) => (
        <p key={w} className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          {w}
        </p>
      ))}
      {active.isError ? (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          {kalemErrorText(active.error)}
        </p>
      ) : gorunum === "kalem" ? (
        <KalemTable rows={(bolum === "ham" ? k?.ham : k?.bitmis) ?? []} bolum={bolum} filtered={Boolean(filtre)} totals={k?.totals} isLoading={kalemQ.isLoading} onPick={pick} />
      ) : (
        <DetailTable
          title={bolum === "ham" ? "Ham toplar" : "Bitmiş toplar"}
          description="Rafta duran her top tek satır, en eski üstte. Sevkiyata okutulmuş / çuvala girmiş toplar raf sayılmaz."
          data={rolls ?? []}
          columns={rollColumns(labelOf, anyKg((rolls ?? []).map((r) => r.weightKg)))}
          isLoading={rollsQ.isLoading}
          maxHeight={560}
          emptyLabel={filtre || kalem ? "Filtreye uyan top yok" : "Rafta top yok"}
        />
      )}
    </div>
  );
}

function Toolbar(p: {
  bolum: KalemBolum;
  onBolum: (v: string) => void;
  gorunum: KalemGorunum;
  onGorunum: (g: KalemGorunum) => void;
  text: string;
  onText: (s: string) => void;
  counts: Record<KalemBolum, number> | null;
  kalemAdi: string | null;
  onClearKalem: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={p.bolum} onValueChange={p.onBolum}>
          <TabsList aria-label="Stok bölümü">
            <TabsTrigger value="ham">Ham{p.counts ? ` · ${fmtInt(p.counts.ham)} top` : ""}</TabsTrigger>
            <TabsTrigger value="bitmis">Bitmiş{p.counts ? ` · ${fmtInt(p.counts.bitmis)} top` : ""}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={p.gorunum} onValueChange={(v) => p.onGorunum(v as KalemGorunum)}>
          <TabsList aria-label="Görünüm">
            <TabsTrigger value="kalem">Kalem bazında</TabsTrigger>
            <TabsTrigger value="top">Top bazında</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative ml-auto w-full max-w-xs">
          <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={p.text}
            onChange={(e) => p.onText(e.target.value)}
            placeholder={p.gorunum === "kalem" ? "Filtre: kumaş, en, renk, kat" : "Filtre: top no, kalem, parti, depo"}
            aria-label="Filtre"
            className="pl-8"
            maxLength={100}
          />
        </div>
      </div>
      {p.kalemAdi ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="rounded-full border bg-muted/40 px-3 py-1">Kalem: {p.kalemAdi}</span>
          <Button type="button" variant="ghost" size="sm" onClick={p.onClearKalem} aria-label="Kalem filtresini kaldır">
            <X className="mr-1 h-4 w-4" /> Bütün toplar
          </Button>
        </div>
      ) : null}
    </>
  );
}

function KalemTable({ rows, bolum, filtered, totals, isLoading, onPick }: {
  rows: StockKalemRow[];
  bolum: KalemBolum;
  filtered: boolean;
  totals: { hamCount: number; hamQty: number; bitmisCount: number; bitmisQty: number } | undefined;
  isLoading: boolean;
  onPick: (row: StockKalemRow) => void;
}) {
  // Filtre varken alt satır görünen satırların toplamı; yokken sunucunun tam küme toplamı (Excel'le aynı).
  const count = filtered ? rows.reduce((s, r) => s + r.count, 0) : bolum === "ham" ? totals?.hamCount : totals?.bitmisCount;
  const qty = filtered ? rows.reduce((s, r) => s + r.qty, 0) : bolum === "ham" ? totals?.hamQty : totals?.bitmisQty;
  const lead = bolum === "ham" ? ["Toplam"] : ["Toplam", "", "", ""];
  const totalRow = totals ? [...lead, right(fmtInt(count)), right(`${fmtNum(qty)} m`, true)] : undefined;
  const common = { isLoading, totalRow, maxHeight: 560, emptyLabel: filtered ? "Filtreye uyan kalem yok" : "Rafta kalem yok" };
  return bolum === "ham" ? (
    <DetailTable<StockKalemHamRow>
      {...common}
      title="Ham"
      description="Kumaş başına rafta bekleyen ham top ve metre. Dışarıdan alınan yarı mamul dahil değil. Satıra tıklayın: topları açılır."
      data={rows}
      columns={hamColumns}
      onRowClick={onPick}
    />
  ) : (
    <DetailTable<StockKalemBitmisRow>
      {...common}
      title="Bitmiş"
      description="Kumaş, en, renk ve kat başına depodaki bitmiş top ve metre. Satıra tıklayın: topları açılır."
      data={rows as StockKalemBitmisRow[]}
      columns={bitmisColumns}
      onRowClick={onPick}
    />
  );
}
