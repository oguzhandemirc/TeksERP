// Operasyon Merkezi süzgeçleri — tanımlar URL'e `filter[x]` yazar, servis uç parametresine çevirir (süzme SUNUCUDA).
import type { FilterDef } from "@/components/data-table/FilterBar";
import { persistConfigOf } from "@/components/data-table/filter-row/def-row-filters";
import type { TableFilterPersistConfig } from "@/components/data-table/filter-row/filter-persist";
import { customerService } from "@/pages/Customers/service";
import { stationService } from "@/pages/Stations/service";
import { ASAMA_LABEL, RISK_LABEL } from "./labels";
import { OPS_ASAMALAR, OPS_RISKS } from "./types";
import { OPS_DATE_FIELD } from "./service";

export const RISK_FILTER_KEY = "risk";

const BASE: FilterDef[] = [
  { kind: "multi-select", key: RISK_FILTER_KEY, label: "Risk", options: OPS_RISKS.map((r) => ({ value: r, label: RISK_LABEL[r] })) },
  { kind: "multi-lookup", key: "customerId", label: "Müşteri", service: customerService, queryKey: "customers" },
  { kind: "multi-select", key: "asama", label: "Aşama", options: OPS_ASAMALAR.map((a) => ({ value: a, label: ASAMA_LABEL[a] })) },
  { kind: "dateRange", label: "Termin", defaultField: OPS_DATE_FIELD },
];

/** İstasyon süzgeci yalnız istasyon listesini okuyabilen ve terbiye sütununu gören kişiye (lookup 403 vermesin). */
const STATION: FilterDef = { kind: "multi-lookup", key: "istasyon", label: "İstasyon", service: stationService, queryKey: "stations" };

export function opsFilters(withStation: boolean): FilterDef[] {
  return withStation ? [...BASE.slice(0, 3), STATION, BASE[3]!] : BASE;
}

export const OPS_PRIMARY_KEYS: readonly string[] = [RISK_FILTER_KEY, "customerId"];

/** Kayıt allowlist'i her iki biçimin anahtarlarını taşır (istasyon kutusu sonradan görünse de kayıt kaybolmasın). */
export const OPS_PERSIST: TableFilterPersistConfig = persistConfigOf(opsFilters(true));
