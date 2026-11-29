import { useCallback, useRef, useState, type ComponentType } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/layout/PageShell";
import type { ReportCatalogEntry } from "@/lib/report-catalog";
import { cn } from "@/lib/utils";
import type { ReportExportSpec } from "../_components/reportExport";
import { StockKalemTab } from "../Inventory/StockKalemTab";
import { useReportFavorites } from "./favorites";
import { SaveMenu } from "./SaveMenu";
import { useReportV2 } from "./useReportV2";
import { useTrackReportOpen } from "./opened";
import { ReportV2Frame } from "./view/ReportV2Frame";

interface Props {
  entry: ReportCatalogEntry;
}

type ExportBuilder = () => ReportExportSpec | null;
interface ExtraTabDef {
  label: string;
  Component: ComponentType<{ onExportBuilder: (build: ExportBuilder) => void }>;
}

/** Raporun ek sekmesi (v2 zarfının çizemediği döküm): Depo → kalem ve tek tek top listesi (2026-11-29). */
export const REPORT_EXTRA_TABS: Readonly<Record<string, ExtraTabDef>> = {
  "inventory/depo": { label: "Kalem ve top", Component: StockKalemTab },
};

/**
 * Raporlar v2 ortak şablonu (plan §4.1) — her temel raporun TEK görünüşü. Yalnız sunucunun
 * `RaporSunumu`nu çizer: sayı, anlatı, grafik, tablo ve tanım metni sunucudan; istemci cümle kurmaz.
 */
export function ReportV2Page({ entry }: Props) {
  const query = useReportV2(entry);
  useTrackReportOpen(entry.key);
  const { isFavorite, toggle } = useReportFavorites();
  const fav = isFavorite(entry.key);
  const extraDef = REPORT_EXTRA_TABS[entry.key];
  const [extraActive, setExtraActive] = useState(false);
  // Sekme açık görünümünün spec kurucusunu buraya yazar; dışa aktarım çubuğu tıklanınca okur (yeniden çizim yok).
  const builder = useRef<ExportBuilder>(() => null);
  const setBuilder = useCallback((b: ExportBuilder) => {
    builder.current = b;
  }, []);

  return (
    <PageShell className="overflow-hidden">
      <ReportV2Frame
        entry={entry}
        query={query}
        parent={{ label: "Rapor Merkezi", to: "/reports" }}
        leadingActions={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => toggle(entry.key)}
            aria-pressed={fav}
            title={fav ? "Favorilerden çıkar" : "Favorilere ekle"}
          >
            <Star className={cn("h-4 w-4", fav && "fill-warning text-warning")} />
          </Button>
        }
        saveMenu={<SaveMenu reportKey={entry.key} />}
        extraTab={
          extraDef
            ? {
                label: extraDef.label,
                active: extraActive,
                onActiveChange: setExtraActive,
                content: <extraDef.Component onExportBuilder={setBuilder} />,
                buildSpec: () => builder.current(),
              }
            : undefined
        }
      />
    </PageShell>
  );
}
