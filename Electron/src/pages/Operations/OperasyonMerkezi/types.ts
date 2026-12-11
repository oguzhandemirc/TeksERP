// Operasyon Merkezi — `GET /api/operasyon-merkezi` tel tipleri (PLAN-operasyon-merkezi § Uç). Satır = sipariş KALEMİ.
// İzin/modül yoksa ilgili anahtar (devere/dokuma/terbiye) yanıtta HİÇ yoktur — istemci o sütunu çizmez (fail-closed).

export type OpsRisk = "ZAMANINDA" | "RISKLI" | "GECIKTI" | "BEKLIYOR";
export const OPS_RISKS: readonly OpsRisk[] = ["GECIKTI", "RISKLI", "ZAMANINDA", "BEKLIYOR"];

export type OpsAsama = "BEKLIYOR" | "DEVERE" | "DOKUMA" | "TERBIYE" | "HAZIR" | "KISMI_SEVK";
export const OPS_ASAMALAR: readonly OpsAsama[] = ["BEKLIYOR", "DEVERE", "DOKUMA", "TERBIYE", "HAZIR", "KISMI_SEVK"];

export type OpsProductionColor = "WHITE" | "YELLOW" | "GREEN" | "RED";

export interface OpsDevere {
  toplam: number;
  planli: number;
  hazir: number;
  takili: number;
  biten: number;
}

export interface OpsDokuma {
  id: string;
  no: string;
  status: string;
  producedM: number | null;
  plannedM: number | null;
  /** Kaleme bağlı dokuma işi sayısı (gösterilen = seçili iş). */
  adet: number;
}

export interface OpsIstasyon {
  id: string;
  ad: string;
  topSayisi: number;
  metre: number;
}

export interface OpsTerbiye {
  id: string;
  no: string;
  status: string;
  rotaPct: number | null;
  sinif: string;
  istasyonlar: OpsIstasyon[];
  adet: number;
}

export interface OpsRow {
  lineId: string;
  order: { id: string; no: string; status: string; deadline: string | null };
  customer: { id: string; name: string };
  item: { id: string; name: string };
  color: { id: string; name: string } | null;
  unit: string;
  quantity: number;
  planNumber: string | null;
  devere?: OpsDevere | null;
  dokuma?: OpsDokuma | null;
  terbiye?: OpsTerbiye | null;
  hazirM: number | null;
  sevkM: number | null;
  kalanM: number | null;
  risk: OpsRisk;
  uretimRengi: OpsProductionColor;
  /** Sunucunun türettiği aşama (yalnız görünür bölümlerden); `asama` süzgeci bunu okur. */
  asama: OpsAsama;
  planBitis: string | null;
}

/** Tablo satırı: ortak `useDataTable` satır kimliğini `id`den okur. */
export type OpsTableRow = OpsRow & { id: string };

export interface OpsSummary {
  toplam: number;
  zamaninda: number;
  riskli: number;
  gecikti: number;
  bekliyor: number;
  kalanM: number;
}

/** Zincir sütunlarının görünürlüğü (izin ∧ modül) — yanıtın kendisinden; boş sonuçta da geçerli. */
export interface OpsColumns {
  devere: boolean;
  dokuma: boolean;
  terbiye: boolean;
}

export interface OpsListResponse {
  /** Eski sunucu göndermez → istemci satır anahtarlarından türetir. */
  columns?: OpsColumns;
  items: OpsRow[];
  nextCursor: string | null;
  summary: OpsSummary;
  warnings?: string[];
  guncellendi: string;
}

/** Detay ucundaki bağlı belge (Ana iş emri, levent, dokuma, terbiye). */
export interface OpsLinkedDoc {
  id: string;
  no: string;
  status: string;
}

export interface OpsShipment {
  id: string;
  no: string;
  /** `DIRECT` = fasondan doğrudan sevk (adres ayrı); eski toplu DIRECT satırında `id` boş olabilir. */
  kind: "SHIPMENT" | "DIRECT";
  status: string;
  date: string | null;
  metre: number;
}

export interface OpsDetail {
  line: OpsRow;
  belgeler: {
    anaIsEmirleri?: OpsLinkedDoc[];
    leventler?: OpsLinkedDoc[];
    dokuma?: OpsLinkedDoc[];
    terbiye?: OpsLinkedDoc[];
  };
  /** Her zaman vardır (boş dizi olabilir); `order:read` yeter. BRÜT. */
  sevkiyatlar: OpsShipment[];
  /** Yalnız MT kalemde: aynı kumaş/renk/endeki serbest depo metresi — kalemler arasında paylaşılır. */
  serbestDepo?: { metre: number; not: string };
}
