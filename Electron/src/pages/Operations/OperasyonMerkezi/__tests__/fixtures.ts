// Operasyon Merkezi test satırları — sözleşme (PLAN § Uç) biçiminde; zincir anahtarları isteğe bağlı eklenir.
import type { OpsListResponse, OpsRow } from "../types";

export function opsRow(over: Partial<OpsRow> = {}): OpsRow {
  return {
    lineId: "l1",
    order: { id: "o1", no: "SP-0001", status: "OPEN", deadline: "2026-12-20T21:00:00.000Z" },
    customer: { id: "c1", name: "Gül Perde" },
    item: { id: "i1", name: "Tül 280" },
    color: { id: "r1", name: "Ekru" },
    unit: "MT",
    quantity: 1000,
    planNumber: null,
    hazirM: 120,
    sevkM: 400,
    kalanM: 600,
    risk: "RISKLI",
    uretimRengi: "YELLOW",
    asama: "KISMI_SEVK",
    planBitis: null,
    ...over,
  };
}

export const CHAIN: Pick<OpsRow, "devere" | "dokuma" | "terbiye"> = {
  devere: { toplam: 4, planli: 1, hazir: 1, takili: 1, biten: 1 },
  dokuma: { id: "w1", no: "DK-0007", status: "IN_PROGRESS", producedM: 350, plannedM: 1000, adet: 1 },
  terbiye: { id: "t1", no: "TE-0003", status: "IN_PROGRESS", rotaPct: 60, sinif: "ORDER_PRODUCTION", istasyonlar: [{ id: "s1", ad: "Ram", topSayisi: 3, metre: 240 }], adet: 1 },
};

export function opsList(items: OpsRow[]): OpsListResponse {
  return {
    items,
    nextCursor: null,
    summary: { toplam: items.length, zamaninda: 0, riskli: items.length, gecikti: 0, bekliyor: 0, kalanM: 600 },
    warnings: [],
    guncellendi: "2026-12-11T09:30:15.000Z",
  };
}
