import { PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkOrder } from "./types";

/**
 * Y3 (ana iş emri D6): bağlı dokumadan doğup stokta bekleyen ham top önerisi. Sayıyı sunucu verir
 * (`chainWaiting`, Parti Ekle'nin statü kümesi); 0 ya da alan yoksa (eski backend / bağsız iş emri) çizilmez.
 */
export function ChainWaitingBanner({ wo, onAddBatch }: { wo: WorkOrder; onAddBatch?: () => void }) {
  const w = wo.chainWaiting;
  if (!w || w.count <= 0) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-info/40 bg-info/10 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        Bu dokumadan (<span className="font-medium">{w.weavingOrderNumber}</span>) <span className="font-semibold">{w.count}</span> top stokta bekliyor.
      </span>
      {onAddBatch ? (
        <Button type="button" size="sm" variant="outline" className="gap-1" onClick={onAddBatch}>
          <PackagePlus className="h-3.5 w-3.5" /> Parti Ekle
        </Button>
      ) : null}
    </div>
  );
}
