import { useMemo, useState } from "react";
import { Link2 } from "lucide-react";
import { FormSection } from "@/components/forms/FormSection";
import { Callout } from "@/components/ui/callout";
import { TERIM } from "@/lib/terim";
import { AllocationInput, AllocationSummaryBar } from "./AllocationParts";
import {
  allocationErrorText,
  createBasisSummary,
  fmtM,
  fullQtyText,
  isAllocationRejection,
  parseAllocationInput,
  previewAllocation,
  type AllocationPreview,
} from "./order-allocation";
import type { PickedOrderLine } from "./OrderPickerDialog";
import type { OrderLinkAllocationInput } from "./types";

export interface CreateAllocationState {
  /** Metre girilen (> 0) ölçülen satırlar; boşsa gövdeye `orderLineAllocations` HİÇ girmez. */
  allocations: OrderLinkAllocationInput[];
  invalid: boolean;
  preview: AllocationPreview;
  qty: Readonly<Record<string, string>>;
  setQty: (lineId: string, v: string) => void;
  error: string | null;
  /** Kayıt reddi → bölümün altında cümle (yalnız paylaştırma kodu). */
  onSubmitError: (err: unknown) => void;
}

/**
 * Yeni iş emri formunun planlanan pay hesabı (saf türetme): KG/ADET satır (openQty null) metre almaz.
 * Tavan = hedef metre (top henüz yok); kayıtta sunucu aynı boğazdan yeniden doğrular.
 */
export function useCreateAllocation(
  picked: readonly PickedOrderLine[],
  targetQuantity: number | string | null | undefined,
): CreateAllocationState {
  const [qty, setQtyMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const derived = useMemo(() => {
    const allocations: OrderLinkAllocationInput[] = [];
    let invalid = false;
    for (const l of picked) {
      if (l.openQty == null) continue;
      const v = parseAllocationInput(qty[l.lineId] ?? "");
      if (v === null) invalid = true;
      else if (v > 0) allocations.push({ orderLineId: l.lineId, allocatedQty: v });
    }
    const preview = previewAllocation(createBasisSummary(targetQuantity), allocations.map((a) => a.allocatedQty));
    return { allocations, invalid, preview };
  }, [picked, qty, targetQuantity]);
  return {
    ...derived,
    qty,
    setQty: (lineId, v) => { setQtyMap((p) => ({ ...p, [lineId]: v })); setError(null); },
    error,
    onSubmitError: (err) => { if (isAllocationRejection(err)) setError(allocationErrorText(err, derived.preview.allocated)); },
  };
}

/**
 * "Siparişlere planlanan pay" — yalnız YENİ iş emrinde, kalem seçiliyken. Boş bırakılan satır bağlanır
 * ama metre ayrılmaz (bugünkü davranış). Pay PLANDIR: karşılama sevkte doğar.
 */
export function CreateAllocationSection({ lines, state }: { lines: readonly PickedOrderLine[]; state: CreateAllocationState }) {
  return (
    <FormSection
      title="Siparişlere planlanan pay"
      description={`Her siparişin ne kadarını bu ${TERIM.terbiyeIsEmri.cekimKucuk.ayrilma} karşılamayı planladığınızı yazın ya da Tamamı'na basın. Boş bırakırsanız sipariş yine bağlanır, metre ayrılmaz; sonradan detaydaki Paylaştır ile de değişir.`}
      icon={Link2}
      tone="blue"
      optional
    >
      <div className="space-y-2">
        {/* FormSection zaten kart: tablo içte ikinci kart çizmez (liste standardı) — kenardan kenara, ince ayraç. */}
        <div className="max-h-[40vh] overflow-auto border-y">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-xs">
              <tr>
                <th className="p-2 text-left font-medium">Sipariş / Müşteri</th>
                <th className="p-2 text-left font-medium">Kumaş / Renk</th>
                <th className="p-2 text-right font-medium" title="Siparişin henüz sevk edilmemiş metresi. Örnek: 1000 istendi, 350 sevk edildi → 650 m açık.">
                  Açık metre
                </th>
                <th className="p-2 text-right font-medium text-primary" title={`Bu ${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} metresinden bu siparişe ayrılan (plan). Boş = pay yok.`}>
                  Planlanan pay (m)
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.lineId} className="border-t">
                  <td className="p-2">
                    <div className="font-mono text-xs">{l.orderNumber}</div>
                    <div className="text-xs text-muted-foreground">{l.customerName}</div>
                  </td>
                  <td className="p-2 text-xs">{[l.itemName, l.itemColorName].filter(Boolean).join(" · ")}</td>
                  {/* Ana sayı AÇIK (istenen − sevk); metre dışı kalemde büyük sayı "—", miktar küçük satırda. */}
                  <td className="p-2 text-right tabular-nums">
                    <div className={l.openQty == null ? "font-medium text-muted-foreground" : "font-medium"}>
                      {l.openQty == null ? "—" : `${fmtM(l.openQty)} m`}
                    </div>
                    <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                      {fmtM(Number(l.quantity))} istendi{l.openQty == null ? " · metre dışı" : ""}
                    </div>
                  </td>
                  <td className="p-2">
                    {l.openQty == null ? (
                      <div className="text-right text-[11px] text-muted-foreground">metre dışı</div>
                    ) : (
                      <AllocationInput
                        label={`${l.orderNumber} planlanan pay`}
                        value={state.qty[l.lineId] ?? ""}
                        onChange={(v) => state.setQty(l.lineId, v)}
                        fullValue={fullQtyText(l.openQty)}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AllocationSummaryBar preview={state.preview} />
        {state.error && <Callout tone="danger">{state.error}</Callout>}
      </div>
    </FormSection>
  );
}
