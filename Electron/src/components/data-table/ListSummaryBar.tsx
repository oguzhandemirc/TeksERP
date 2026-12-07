import type { ReactNode } from "react";
import { InfoPopover } from "@/components/ui/info-popover";
import { formatDisplay } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * LİSTE ALTI TOPLAMI — süzülmüş listenin metrikleri. Sayılar SUNUCUDAN gelir (ilk sayfanın
 * `summary`si, listeyle AYNI where); yüklü satırları istemcide toplamak cursor'lu listede
 * kaydırdıkça değişen yanlış sayı üretirdi. `summary` yoksa (eski backend) çizilmez.
 */
export interface ListSummaryItem {
  key: string;
  /** Sayıdan ÖNCE yazılan kısa ad ("Hedef"). */
  label?: string;
  value: number;
  /** Sayıdan SONRA yazılan birim ("m", "top"). */
  unit?: string;
  /** Dikkat isteyen sayı (ör. tartılmamış çuval > 0). */
  warn?: boolean;
  /** Önceki öğenin ikinci ölçüsü ("Çıkan 1960 m · 52 top") — araya " · " girer. */
  cont?: boolean;
}

interface Props {
  items: ListSummaryItem[];
  /** ⓘ balonundaki açıklama — ne sayılır, ne sayılmaz. */
  hint?: string;
  /** DataTable alt çubuğuna (`footerSummary`) gömülü: kendi bandı (kenar/zemin/iç boşluk) yok. */
  inline?: boolean;
  className?: string;
}

export function ListSummaryBar({ items, hint, inline = false, className }: Props) {
  // Hepsi sıfırsa şerit bilgi taşımaz (liste zaten "kayıt yok" der).
  if (items.length === 0 || items.every((it) => it.value === 0)) return null;
  return (
    <div
      role="status"
      aria-label="Filtreye göre toplam"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground",
        !inline && "border-t bg-muted/40 px-4 py-1.5",
        className,
      )}
    >
      <span className="font-medium">Filtreye göre toplam:</span>
      {items.map((it) => (
        <span key={it.key} data-testid={`list-summary-${it.key}`} className={cn("whitespace-nowrap", it.cont && "-ml-2.5")}>
          {it.cont && <span aria-hidden="true">· </span>}
          {it.label ? `${it.label} ` : ""}
          <strong className={cn("font-semibold tabular-nums text-foreground", it.warn && "text-amber-600 dark:text-amber-400")}>
            {formatDisplay(it.value)}
          </strong>
          {it.unit ? ` ${it.unit}` : ""}
        </span>
      ))}
      {hint && <InfoPopover desc={hint} label="Toplamlar nasıl hesaplanır" />}
    </div>
  );
}

/**
 * DataTable `footerSummary` için: ilk sayfanın `summary`si yoksa ya da hepsi sıfırsa `undefined`
 * (alt çubukta boş ayraç kalmasın); varsa gömülü şerit.
 */
export function listSummaryFooter<S>(
  data: { pages?: unknown[] } | undefined,
  build: (s: S) => ListSummaryItem[],
  hint: string | ((s: S) => string),
): ReactNode | undefined {
  const s = (data?.pages?.[0] as { summary?: S } | undefined)?.summary;
  if (s === undefined) return undefined;
  const items = build(s);
  if (items.every((it) => it.value === 0)) return undefined;
  return <ListSummaryBar inline items={items} hint={typeof hint === "string" ? hint : hint(s)} />;
}
