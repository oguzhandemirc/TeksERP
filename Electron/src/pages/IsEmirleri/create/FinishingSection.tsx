// Terbiye aşaması (zincirde): ne · hangi rota · kaç metre · ne zaman · içeride/fasonda. Tek aşama terbiye bu bölümü
// kullanmaz — bugünkü tam formu (belge okut, kısayol rotaları) açar.
import { useQuery } from "@tanstack/react-query";
import { Handshake, Package, Palette, Route as RouteIcon } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { FieldGrid } from "@/components/forms/WideFormDialog";
import { Input } from "@/components/ui/input";
import { DatePickerInput } from "@/components/forms/DatePickerInput";
import { EntityPickerModal } from "@/components/forms/entity-picker/EntityPickerModal";
import { itemService } from "@/pages/Items/service";
import type { Item } from "@/pages/Items/types";
import { useItemRecordForm } from "@/pages/Items/useItemRecordForm";
import { colorService } from "@/pages/Colors/service";
import type { Color } from "@/pages/Colors/types";
import { useColorRecordForm } from "@/pages/Colors/useColorRecordForm";
import { routeService } from "@/pages/Routes/service";
import type { ProductionRoute } from "@/pages/Routes/types";
import { useRouteRecordForm } from "@/pages/Routes/useRouteRecordForm";
import { subcontractorService } from "@/pages/Subcontractors/service";
import type { Subcontractor } from "@/pages/Subcontractors/types";
import { useSubcontractorRecordForm } from "@/pages/Subcontractors/useSubcontractorRecordForm";
import { PlaceToggle } from "./PlaceToggle";
import type { FinishingValues } from "./stages";
import { TERIM } from "@/lib/terim";

/** Seçili rotanın adım sıraları — "Fasonda" seçilince her adıma fasoncu planı yazmak için. */
export function useRouteSequences(routeId: string): number[] {
  const q = useQuery({ queryKey: ["routes", "by-id", routeId], queryFn: () => routeService.getById(routeId), enabled: Boolean(routeId), staleTime: 60_000 });
  return (q.data?.data?.steps ?? []).map((s) => s.sequence);
}

interface Props {
  value: FinishingValues;
  onChange: (v: FinishingValues) => void;
}

export function FinishingSection({ value: v, onChange }: Props) {
  const itemForm = useItemRecordForm(["FABRIC"]);
  const colorForm = useColorRecordForm();
  const routeForm = useRouteRecordForm();
  const subForm = useSubcontractorRecordForm();
  const set = <K extends keyof FinishingValues>(k: K, x: FinishingValues[K]) => onChange({ ...v, [k]: x });
  return (
    <FieldGrid cols={4}>
      <FormField label="Mamul kumaş" info="Terbiye sonunda çıkacak kumaş; boş kalırsa dokunan kumaş üzerinden yürür.">
        <EntityPickerModal<Item> value={v.targetItemId || null} onChange={(id) => set("targetItemId", id ?? "")} service={itemService} recordForm={itemForm}
          queryKey="items-plan-finishing" filters={{ itemType: "FABRIC" }} getLabel={(i) => i.name} getSubLabel={(i) => i.code} icon={Package} title="Mamul kumaşı seç" placeholder="Kumaş seç" nullable />
      </FormField>
      <FormField label="Renk">
        <EntityPickerModal<Color> value={v.targetColorId || null} onChange={(id) => set("targetColorId", id ?? "")} service={colorService} recordForm={colorForm}
          queryKey="colors-plan-finishing" getLabel={(c) => c.name} getSubLabel={(c) => c.code} icon={Palette} title="Renk seç" placeholder="Renk seç" nullable />
      </FormField>
      <FormField label="Rota" required info="Terbiyede izlenecek istasyon sırası (tambura kadar).">
        <EntityPickerModal<ProductionRoute> value={v.routeTemplateId || null} onChange={(id) => set("routeTemplateId", id ?? "")} service={routeService} recordForm={routeForm}
          queryKey="routes-plan-finishing" getLabel={(r) => r.name} getSubLabel={(r) => r.code} icon={RouteIcon} title="Rota seç" placeholder="Rota seç" />
      </FormField>
      <FormField label="Hedef metre" info="Boş kalırsa dokunan metre esas alınır.">
        <Input type="number" min={0} step="0.01" value={v.targetQuantity} onChange={(e) => set("targetQuantity", e.target.value)} data-testid="finishing-qty" />
      </FormField>
      <FormField label="Planlı bitiş">
        <DatePickerInput value={v.plannedEndDate} onChange={(d) => set("plannedEndDate", d)} aria-label="Terbiye planlı bitiş" />
      </FormField>
      <FormField label="Nerede yapılacak">
        <PlaceToggle value={v.executionKind === "SUBCONTRACTED" ? "OUT" : "IN"} onChange={(p) => onChange({ ...v, executionKind: p === "OUT" ? "SUBCONTRACTED" : "IN_HOUSE", subcontractorId: p === "OUT" ? v.subcontractorId : "" })} testId="finishing-place" />
      </FormField>
      {v.executionKind === "SUBCONTRACTED" && (
        <FormField label="Fasoncu" required info={`Rotanın her adımına bu fasoncu planlanır; adım bazında ${TERIM.terbiyeIsEmri.tekilKucuk} detayından değiştirilebilir.`}>
          <EntityPickerModal<Subcontractor> value={v.subcontractorId || null} onChange={(id) => set("subcontractorId", id ?? "")} service={subcontractorService} recordForm={subForm}
            queryKey="subcontractors-plan-finishing" getLabel={(s) => s.name} icon={Handshake} title="Fasoncu seç" placeholder="Fasoncu seç" />
        </FormField>
      )}
    </FieldGrid>
  );
}
