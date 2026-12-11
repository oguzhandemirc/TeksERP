// =============================================================================
// DOKUMA İŞİ FORMU — alan grupları (diyalog gövdesi 80 satır tavanına sığsın diye)
// =============================================================================
// ⚠️ Çözgü kartı seçici ÇÖZGÜ KARTI REJİMİNE bağlıdır (devere ∨ dokuma; `useWarpSpecEnabled`, D4/K1):
// `/api/warp-specs` `requireWarpSpecRegime` arkasında; levent ön-dolumu (BeamPrefillField) devere kapısında kalır.
// =============================================================================
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Controller, type UseFormReturn } from "react-hook-form";
import { Factory, Package, Palette, Handshake, Ruler } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EntityPickerModal } from "@/components/forms/entity-picker/EntityPickerModal";
import { useFeatureFlags, useWarpSpecEnabled } from "@/hooks/usePricingEnabled";
import { itemLifecycleOf, pickableLifecycle } from "@/lib/item-lifecycle";
import { itemService } from "@/pages/Items/service";
import type { Item } from "@/pages/Items/types";
import { colorService } from "@/pages/Colors/service";
import type { Color } from "@/pages/Colors/types";
import { SubcontractorCategoryPicker } from "@/components/forms/SubcontractorCategoryPicker";
import { DOKUMA_CATEGORY_CODE } from "@/lib/subcontractor-category-codes";
import { warpSpecService } from "@/pages/WarpSpecs/service";
import type { WarpSpec } from "@/pages/WarpSpecs/types";
import type { WeavingOrderFormValues } from "./schema";
import { WEAVING_KIND_LABEL } from "./types";
import { DatePickerInput } from "@/components/forms/DatePickerInput";
import { PlannedMHint, type PlannedMSuggestion } from "./BeamPrefillField";
import { useItemRecordForm } from "@/pages/Items/useItemRecordForm";
import { useColorRecordForm } from "@/pages/Colors/useColorRecordForm";

type Form = UseFormReturn<WeavingOrderFormValues>;

/** Kumaş · renk · (çözgü kartı rejimi açıksa) çözgü kartı. */
/** E4 ön-dolum: kumaş seçilince kartın varsayılan çözgü kartı alana yazılır — YALNIZ alan boşken (kullanıcı seçimi ezilmez);
 *  sunucu da boş gönderilirse aynı varsayılanı uygular (`createWeavingOrder`), yani ekranda görünen = kaydedilecek. */
function useItemWarpSpecPrefill(form: Form, enabled: boolean): void {
  const itemId = form.watch("itemId");
  const q = useQuery({ queryKey: ["items", "ref-select-by-id", itemId], queryFn: () => itemService.getById(itemId), enabled: enabled && Boolean(itemId) });
  const suggested = q.data?.data?.warpSpecId ?? null;
  useEffect(() => {
    if (!enabled || !suggested) return;
    if (!form.getValues("warpSpecId")) form.setValue("warpSpecId", suggested, { shouldDirty: true });
  }, [enabled, suggested, form]);
}

export function FabricFields({ form }: { form: Form }) {
  const colorForm = useColorRecordForm();
  const itemForm = useItemRecordForm(["FABRIC"]);
  const warpSpecEnabled = useWarpSpecEnabled();
  useItemWarpSpecPrefill(form, warpSpecEnabled);
  // Yeni dokuma işi = yeni üretim planı (A3): Tükenene kadar kart ayara bağlı listelenir.
  const flags = useFeatureFlags().data?.data;
  const err = form.formState.errors;
  return (
    <>
      <FormField label="Kumaş" error={err.itemId} required>
        <Controller
          control={form.control}
          name="itemId"
          render={({ field }) => (
            <EntityPickerModal<Item>
              value={field.value || null}
              onChange={(id) => field.onChange(id ?? "")}
              service={itemService} recordForm={itemForm}
              queryKey="items-weaving-fabric"
              filters={{ itemType: "FABRIC", lifecycleStatus: pickableLifecycle("plan", flags) }}
              getLabel={(i) => i.name}
              getSubLabel={(i) => (itemLifecycleOf(i) === "PHASE_OUT" ? `${i.code} · Tükenene kadar` : i.code)}
              icon={Package}
              title="Dokunacak kumaşı seç"
              placeholder="Kumaş seç"
            />
          )}
        />
      </FormField>
      <FormField label="Renk" error={err.colorId} info="Ham dokumada boş bırakılır; renk sonraki adımlarda gelir.">
        <Controller
          control={form.control}
          name="colorId"
          render={({ field }) => (
            <EntityPickerModal<Color>
              value={field.value || null}
              onChange={(id) => field.onChange(id ?? "")}
              service={colorService} recordForm={colorForm}
              queryKey="colors-weaving"
              getLabel={(c) => c.name}
              getSubLabel={(c) => c.code}
              icon={Palette}
              nullable
              noneLabel="Renk yok (ham)"
              placeholder="Renk yok (ham)"
            />
          )}
        />
      </FormField>
      {warpSpecEnabled && (
        <FormField label="Çözgü kartı" error={err.warpSpecId}>
          <Controller
            control={form.control}
            name="warpSpecId"
            render={({ field }) => (
              <EntityPickerModal<WarpSpec>
                value={field.value || null}
                onChange={(id) => field.onChange(id ?? "")}
                service={warpSpecService}
                queryKey="warp-specs-weaving"
                getLabel={(w) => w.name}
                getSubLabel={(w) => w.code}
                icon={Ruler}
                nullable
                noneLabel="Çözgü kartı yok"
                placeholder="Çözgü kartı seç"
              />
            )}
          />
        </FormField>
      )}
    </>
  );
}

/** Kim dokuyor (XOR: fasonda ⇔ fasoncu dolu — backend ikinci hat). */
export function PartyFields({ form }: { form: Form }) {
  const err = form.formState.errors;
  const kind = form.watch("executionKind");
  return (
    <>
      <FormField label="Kim dokuyor" error={err.executionKind} required>
        <Controller
          control={form.control}
          name="executionKind"
          render={({ field }) => (
            <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
              {/* Yanındaki modal seçicilerle aynı yüz: solda ikon, değer sola yaslı. */}
              <SelectTrigger className="justify-start gap-2 [&>span]:flex-1 [&>span]:text-left">
                <Factory className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(WEAVING_KIND_LABEL).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      {kind === "SUBCONTRACTED" && (
        <FormField label="Fasoncu" error={err.subcontractorId} required>
          <Controller
            control={form.control}
            name="subcontractorId"
            render={({ field }) => (
              <SubcontractorCategoryPicker
                value={field.value || null}
                onChange={(id) => field.onChange(id ?? "")}
                categoryCode={DOKUMA_CATEGORY_CODE}
                queryKey="subcontractors-weaving"
                getLabel={(s) => s.name}
                getSubLabel={(s) => s.code}
                icon={Handshake}
                title="Dokuyan fasoncuyu seç"
                placeholder="Fasoncu seç"
              />
            )}
          />
        </FormField>
      )}
    </>
  );
}

/** Hedef metre · plan tarihleri · not (çağıran ızgaraya dizer; not tam satır). Levent önerisi yalnız İPUCU: alanı kullanıcı "Uygula" ile doldurur. */
export function PlanFields({ form, suggestion = null }: { form: Form; suggestion?: PlannedMSuggestion | null }) {
  const err = form.formState.errors;
  return (
    <>
      <FormField
        label="Hedef metre"
        htmlFor="plannedM"
        error={err.plannedM}
        info="Boş = açık uçlu iş (levent bitene kadar). Hedefe ulaşmak işi KAPATMAZ; kapanış açık bir karardır."
      >
        <Input id="plannedM" {...form.register("plannedM")} inputMode="decimal" placeholder="1200" />
        <PlannedMHint suggestion={suggestion} onApply={(m) => form.setValue("plannedM", String(m), { shouldDirty: true, shouldValidate: true })} />
      </FormField>
      <FormField label="Planlanan başlangıç" htmlFor="plannedStartDate" error={err.plannedStartDate}>
          <Controller control={form.control} name="plannedStartDate" render={({ field }) => <DatePickerInput id="plannedStartDate" value={field.value ?? ""} onChange={field.onChange} />} />
        </FormField>
        <FormField label="Planlanan bitiş" htmlFor="plannedEndDate" error={err.plannedEndDate}>
          <Controller control={form.control} name="plannedEndDate" render={({ field }) => <DatePickerInput id="plannedEndDate" value={field.value ?? ""} onChange={field.onChange} />} />
        </FormField>
      <FormField label="Not" htmlFor="notes" error={err.notes} className="col-span-full">
        <Textarea id="notes" {...form.register("notes")} rows={2} placeholder="Tahar, sıklık, özel istek…" />
      </FormField>
    </>
  );
}
