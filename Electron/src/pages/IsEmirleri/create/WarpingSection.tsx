// Devere aşaması: N adet PLANNED levent, aynı çözgü kartı, stoğa (zincirde dokuma iş emrine sunucu bağlar — K5).
import { Handshake, Layers } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { FieldGrid } from "@/components/forms/WideFormDialog";
import { Input } from "@/components/ui/input";
import { EntityPickerModal } from "@/components/forms/entity-picker/EntityPickerModal";
import { warpSpecService } from "@/pages/WarpSpecs/service";
import type { WarpSpec } from "@/pages/WarpSpecs/types";
import { useWarpSpecRecordForm } from "@/pages/WarpSpecs/useWarpSpecRecordForm";
import { subcontractorService } from "@/pages/Subcontractors/service";
import type { Subcontractor } from "@/pages/Subcontractors/types";
import { useSubcontractorRecordForm } from "@/pages/Subcontractors/useSubcontractorRecordForm";
import { PlaceToggle } from "./PlaceToggle";
import type { WarpingValues } from "./stages";

interface Props {
  value: WarpingValues;
  onChange: (v: WarpingValues) => void;
}

export function WarpingSection({ value: v, onChange }: Props) {
  const specForm = useWarpSpecRecordForm();
  const subForm = useSubcontractorRecordForm();
  const set = <K extends keyof WarpingValues>(k: K, x: WarpingValues[K]) => onChange({ ...v, [k]: x });
  return (
    <FieldGrid cols={4}>
      <FormField label="Çözgü kartı" required info="Dokuma da seçiliyse dokumanın çözgü kartı boş bırakılınca bu kart yazılır.">
        <EntityPickerModal<WarpSpec> value={v.warpSpecId || null} onChange={(id) => set("warpSpecId", id ?? "")} service={warpSpecService} recordForm={specForm}
          queryKey="warp-specs-plan" getLabel={(s) => s.name} getSubLabel={(s) => `${s.code} · ${s.endsCount} tel`} icon={Layers} title="Çözgü kartı seç" placeholder="Çözgü kartı seç" />
      </FormField>
      <FormField label="Levent adedi" required>
        <Input type="number" min={1} max={50} step={1} value={v.beamCount} onChange={(e) => set("beamCount", e.target.value)} data-testid="warp-beam-count" />
      </FormField>
      <FormField label="Levent boyu (m)" required info="Her levent için plan metresi.">
        <Input type="number" min={1} step="0.001" value={v.plannedLengthM} onChange={(e) => set("plannedLengthM", e.target.value)} data-testid="warp-length" />
      </FormField>
      <FormField label="Nerede sarılacak">
        <PlaceToggle value={v.originKind === "SUBCONTRACT" ? "OUT" : "IN"} onChange={(p) => onChange({ ...v, originKind: p === "OUT" ? "SUBCONTRACT" : "IN_HOUSE", subcontractorId: p === "OUT" ? v.subcontractorId : "" })} testId="warp-place" />
      </FormField>
      {v.originKind === "SUBCONTRACT" && (
        <FormField label="Devereci (fasoncu)" required>
          <EntityPickerModal<Subcontractor> value={v.subcontractorId || null} onChange={(id) => set("subcontractorId", id ?? "")} service={subcontractorService} recordForm={subForm}
            queryKey="subcontractors-plan-warp" getLabel={(s) => s.name} icon={Handshake} title="Fasoncu seç" placeholder="Fasoncu seç" />
        </FormField>
      )}
    </FieldGrid>
  );
}
