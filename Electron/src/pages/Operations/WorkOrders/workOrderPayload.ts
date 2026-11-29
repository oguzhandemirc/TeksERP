import { WorkOrderType, type MaterialProvider } from "@/types/enums";
import type { WorkOrderFormValues } from "./schema";
import type { FasonStepPlan } from "./FasonPlanningDialog";
import type { CustomRouteStep } from "./RouteDesignerDialog";
import type { OrderLinkAllocationInput } from "./types";

// İş emri form değerlerini backend create/replace payload'ına çevirir. Hem
// liste (WorkOrdersPage) hem tam sayfa detay (Düzenle) bunu kullanır.

function trimOrNull(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  return t === "" ? null : t;
}

function dateOrNull(s: string | null | undefined): string | null {
  if (!s) return null;
  return new Date(s).toISOString();
}

interface StepPlanPayload {
  sequence: number;
  requiredCategoryId: string | null;
  plannedSubcontractorId: string | null;
  notes: string | null;
  /** Fasona renksiz git (2026-08-17 "ekru" kuralı). Bu dosya ELLE kurulan bir
   *  payload olduğu için sessiz bir allowlist'tir — alan buraya yazılmazsa
   *  panelde işaretlenir ve sunucuya HİÇ gitmez. */
  dispatchWithoutColor: boolean;
}

export interface CreatePayload {
  type: string;
  /** İdempotency anahtarı — timeout sonrası tekrar gönderimde mükerrer İE +
   *  refakat kartı önlenir. Yalnız create yolunda gönderilir (replace ALMAZ). */
  clientToken?: string;
  /**
   * Parti Kodu. Boş/atlanırsa backend otomatik üretir ve İKİ REJİM var:
   * kısa parti bayrağı AÇIKKEN `P01`…`P99` (fiziksel plaka seti, körlemesine
   * sarar), KAPALIYKEN `batchDaily` serisinden (bugünkü tohum `P`+GGAAYY+N).
   * Biçim buraya YAZILMAZ: seri tablosundan okunur, panel onu kopyalamaz.
   */
  batchNumber?: string;
  routeTemplateId?: string;
  steps?: CustomRouteStep[];
  targetItemId: string | null;
  targetColorId: string | null;
  targetPropertyIds: string[];
  /** KQ-D6 hedef çeşit değerleri (hedef kurşun gramajı) — yalnız create; sunucu zod'u iki uçta. */
  targetValues?: Array<{ propertyId: string; valueId: string }>;
  orderLineIds?: string[];
  /**
   * YALNIZ yaratmada ve en az bir satıra metre yazıldıysa: bağlanan HER satır, metre girilende
   * `allocatedQty` (sunucu aynı tx'te tavanla doğrular). Metre yoksa alan hiç gitmez (bugünkü gövde).
   */
  orderLineAllocations?: { orderLineId: string; allocatedQty?: number }[];
  /** Fason (müşteri malı) türünde zorunlu müşteri — elle kurulan allowlist, alan burada da yazılır. */
  customerId?: string;
  stepPlanning?: StepPlanPayload[];
  width: number | null;
  targetQuantity: number | null;
  targetWeight: number | null;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  foldType: string | null;
  /** Fason F7b — elle kurulan allowlist: alan burada yazılmazsa sunucuya hiç gitmez. null = bilinmiyor/temizle. */
  materialProvidedBy: MaterialProvider | null;
}

export interface WorkOrderFormMeta {
  fasonPlans: FasonStepPlan[];
  customSteps: CustomRouteStep[];
  /** Kurşun çeşit özelliğinin kimliği; hedef gramaj seçiliyse `targetValues`a yazılır. */
  kursunTargetPropertyId?: string | null;
  /** Yeni iş emri formunda satır başına planlanan pay (> 0 olanlar). Düzenle'de verilmez. */
  allocations?: OrderLinkAllocationInput[];
}

/** Metre girilmiş satır varsa her bağlı satır için öğe; yoksa undefined (alan gönderilmez). */
function orderLineAllocationsOf(
  orderLineIds: string[],
  allocations: OrderLinkAllocationInput[] | undefined,
): CreatePayload["orderLineAllocations"] {
  const qty = new Map((allocations ?? []).filter((a) => a.allocatedQty > 0).map((a) => [a.orderLineId, a.allocatedQty]));
  if (qty.size === 0) return undefined;
  return orderLineIds.map((orderLineId) => {
    const q = qty.get(orderLineId);
    return q === undefined ? { orderLineId } : { orderLineId, allocatedQty: q };
  });
}

export function buildPayload(
  v: WorkOrderFormValues,
  meta: WorkOrderFormMeta,
  targetQuantityEnabled: boolean,
): CreatePayload {
  const customerGoods = v.type === WorkOrderType.CUSTOMER_GOODS_SERVICE;
  // Fason (müşteri malı) siparişe bağlanmaz; müşteri İE'nin üstünde durur.
  const orderLineIds = customerGoods ? [] : (v.orderLineIds ?? []);
  const hasLines = orderLineIds.length > 0;
  const usingCustom = meta.customSteps.length > 0;

  // Custom rota: steps[] gönder; routeTemplateId yok, stepPlanning'e gerek yok.
  // Şablon rota: routeTemplateId + (varsa) stepPlanning overlay.
  const routePart: Pick<CreatePayload, "routeTemplateId" | "steps" | "stepPlanning"> = usingCustom
    ? { steps: meta.customSteps }
    : (() => {
        const stepPlanning: StepPlanPayload[] = meta.fasonPlans
          // ⚠️ `dispatchWithoutColor` süzgece DE girer: yalnız o kutuyu işaretleyip
          //    firma/kategori/not girmeyen adım aksi halde tamamen düşerdi.
          .filter(
            (p) =>
              p.requiredCategoryId ||
              p.plannedSubcontractorId ||
              p.notes.trim() ||
              p.dispatchWithoutColor,
          )
          .map((p) => ({
            sequence: p.sequence,
            requiredCategoryId: p.requiredCategoryId,
            plannedSubcontractorId: p.plannedSubcontractorId,
            notes: p.notes.trim() === "" ? null : p.notes.trim(),
            dispatchWithoutColor: p.dispatchWithoutColor,
          }));
        return {
          routeTemplateId: v.routeTemplateId,
          ...(stepPlanning.length > 0 ? { stepPlanning } : {}),
        };
      })();

  // Parti kodu: doluysa gönder (manuel/override/düzenleme); boşsa hiç gönderme
  // → backend otomatik üretir (otomatik mod).
  const batchNumber = trimOrNull(v.batchNumber);
  const orderLineAllocations = hasLines ? orderLineAllocationsOf(orderLineIds, meta.allocations) : undefined;

  return {
    // Tip artık formda seçilmez — bağlı kalem varsa siparişe özel, yoksa stoğa.
    type: customerGoods ? WorkOrderType.CUSTOMER_GOODS_SERVICE : hasLines ? WorkOrderType.ORDER_PRODUCTION : WorkOrderType.STOCK_PRODUCTION,
    ...(customerGoods && v.customerId ? { customerId: v.customerId } : {}),
    ...(batchNumber ? { batchNumber } : {}),
    ...routePart,
    targetItemId: v.targetItemId ?? null,
    targetColorId: v.targetColorId ?? null,
    targetPropertyIds: v.targetPropertyIds ?? [],
    ...(meta.kursunTargetPropertyId && v.kursunTargetValueId
      ? { targetValues: [{ propertyId: meta.kursunTargetPropertyId, valueId: v.kursunTargetValueId }] }
      : {}),
    ...(hasLines ? { orderLineIds } : {}),
    ...(orderLineAllocations ? { orderLineAllocations } : {}),
    width: v.width ?? null,
    targetQuantity: targetQuantityEnabled ? (v.targetQuantity ?? null) : null,
    targetWeight: targetQuantityEnabled ? (v.targetWeight ?? null) : null,
    plannedStartDate: dateOrNull(v.plannedStartDate),
    plannedEndDate: dateOrNull(v.plannedEndDate),
    foldType: trimOrNull(v.foldType),
    materialProvidedBy: v.materialProvidedBy ?? null,
  };
}
