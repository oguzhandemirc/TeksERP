// Sipariş liste süzgeçleri — tek kaynak (eskiden OrdersPage içindeydi). Süzme SUNUCUDA
// (`OrderService.extraWhere` + BaseService); tek satır çubuk bu tanımları kutu olarak çizer.
import type { FilterDef } from "@/components/data-table/FilterBar";
import { customerService } from "@/pages/Customers/service";
import { itemService } from "@/pages/Items/service";
import { colorService } from "@/pages/Colors/service";
import { branchLookupService } from "@/pages/Operations/Shipments/service";
import type { BranchLookupItem } from "@/pages/Operations/Shipments/types";
import { loadAllForPicker } from "@/lib/picker-loader";
import { TERIM } from "@/lib/terim";
import { FASON_FIRMA_KEY, FASON_GUN_KEY, ORDER_SHIP_FILTER_OPTIONS, WHERE_FILTER_KEY } from "./order-where-text";
import { persistConfigOf } from "@/components/data-table/filter-row/def-row-filters";
import type { TableFilterPersistConfig } from "@/components/data-table/filter-row/filter-persist";
import { SHOW_CANCELLED_PARAM } from "@/hooks/useHideCancelled";

export const ORDER_FILTERS: FilterDef[] = [
  {
    kind: "multi-select",
    key: "status",
    label: "Sevk durumu",
    // Etiket listedeki "Sevk durumu" cümlesiyle aynı kaynaktan (`order-where-text.ts`).
    options: [...ORDER_SHIP_FILTER_OPTIONS],
  },
  {
    // "İş Emri" rollup filtresi — backend'de hesaplanır (OrderService.extraWhere →
    // filter[woState]); rozet kolonuyla aynı semantik (work-order-rollup.ts).
    kind: "multi-select",
    key: "woState",
    label: "Üretim",
    options: [
      { value: "NONE", get label() { return `${TERIM.terbiyeIsEmri.cumleBasi.yalin} yok`; } },
      { value: "PLANNED", label: "Planlandı" },
      { value: "IN_PROGRESS", label: "Üretimde" },
      { value: "COMPLETED", label: "Üretildi" },
    ],
  },
  { kind: "multi-lookup", key: "customerId", label: "Müşteri", service: customerService, queryKey: "customers" },
  {
    // Şube SEÇİLEN MÜŞTERİ(LER)E bağlı: müşteri seçilmeden pasif; ham CSV
    // `/api/customer-branches`e aynen geçer, BaseService onu `in` yapar.
    kind: "dependent-lookup",
    key: "branchId",
    label: "Şube",
    dependsOn: "customerId",
    queryKey: "branch-lookup",
    placeholderNoParent: "Şube (önce müşteri)",
    fetchOptions: (customerId) =>
      loadAllForPicker(branchLookupService, { sortBy: "name", sortOrder: "asc", filters: { isActive: "true", customerId } }).then((r) => r.data),
    getLabel: (it) => {
      const b = it as Partial<BranchLookupItem> & { id: string };
      if (!b.name) return b.id;
      return b.city ? `${b.name} (${b.city})` : b.name;
    },
  },
  // Kumaş/renk kalem-içi süzgeçtir (`lines.some`); çoklu seçimde de TEK `some` bloğu:
  // kumaş ∈ seçilenler VE renk ∈ seçilenler AYNI kalemde eşleşmeli.
  { kind: "multi-lookup", key: "itemId", label: "Kumaş", service: itemService, queryKey: "items" },
  { kind: "multi-lookup", key: "colorId", label: "Renk", service: colorService, queryKey: "colors" },
  {
    // Kutu "Tarih" (2026-12-07): "Termin" adı sipariş tarihi seçeneğini gizliyordu. Varsayılan alan
    // yine Termin; "Sipariş tarihi" listedeki sütunla AYNI alan (orderDate), kayıt anı "Kayıt tarihi".
    kind: "dateRange",
    label: "Tarih",
    defaultField: "deadline",
    fieldOptions: [
      { value: "deadline", label: "Termin" },
      { value: "orderDate", label: "Sipariş tarihi" },
      { value: "createdAt", label: "Kayıt tarihi" },
    ],
  },
];

/** Filtre kaydı: yalnız bugün tanımlı kutuların anahtarları geri yüklenir (kaldırılmış süzgeç yok sayılır). */
export function orderPersistConfig(filters: readonly FilterDef[], productionEnabled: boolean): TableFilterPersistConfig {
  const fason = productionEnabled ? [FASON_FIRMA_KEY, FASON_GUN_KEY] : [];
  return persistConfigOf(filters, { extraFilterKeys: [WHERE_FILTER_KEY, ...fason], extraKeys: [SHOW_CANCELLED_PARAM] });
}
