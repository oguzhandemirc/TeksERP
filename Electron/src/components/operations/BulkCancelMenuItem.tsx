import { Ban } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { Button } from "@/components/ui/button";
import { resolveMenuTargets } from "@/lib/bulk-run";

interface MenuProps<T extends { id: string }> {
  /** Sağ tıklanan satır. */
  row: T;
  /**
   * Seçili satırlar — menü AÇILIRKEN okunur (fonksiyon): `DataTable` satırı memo'lu,
   * render anında yakalanan seçim bayat kalabilirdi.
   */
  getSelected: () => T[];
  /** Tekil hedefte öğe gizlensin mi (tamamlanmış/iptal satır — bugünkü davranış). */
  hideSingle: boolean;
  noun: string;
  onCancel: (targets: T[]) => void;
}

/**
 * Satır menüsündeki "İptal et": sağ tıklanan satır seçimin içindeyse eylem TÜM seçime
 * uygulanır ("Seçili N … iptal et"); dışındaysa yalnız o satıra. Toplu hedefte engelli
 * olanlar önizleme diyaloğunda nedeniyle ayrı listelenir.
 */
export function BulkCancelMenuItem<T extends { id: string }>({ row, getSelected, hideSingle, noun, onCancel }: MenuProps<T>) {
  const targets = resolveMenuTargets(row, getSelected());
  const bulk = targets.length > 1;
  if (!bulk && hideSingle) return null;
  return (
    <ContextMenuItem onSelect={() => onCancel(targets)} className="text-destructive focus:text-destructive">
      <Ban /> {bulk ? `Seçili ${targets.length} ${noun} iptal et` : "İptal et"}
    </ContextMenuItem>
  );
}

/** Seçim çubuğundaki "İptal et (N)". */
export function BulkCancelBarButton<T>({ rows, onCancel }: { rows: T[]; onCancel: (rows: T[]) => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-8 gap-1.5 text-destructive hover:text-destructive"
      disabled={rows.length === 0}
      onClick={() => onCancel(rows)}
    >
      <Ban className="h-3.5 w-3.5" />
      İptal et{rows.length > 0 ? ` (${rows.length})` : ""}
    </Button>
  );
}
