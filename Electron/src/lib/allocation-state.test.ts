import { describe, it, expect } from "vitest";
import { ALLOCATION_STATE_LABEL, allocationCellParts, allocationExportText } from "./allocation-state";
import { woAllocationParts } from "@/pages/Operations/WorkOrders/allocation-column";
import { orderAllocationParts } from "@/pages/Operations/Orders/columns";

describe("allocation-state — durum SUNUCUDAN, istemci karşılaştırmaz", () => {
  it("hücre metni '970 / 1000', payda yoksa '—'; durum yoksa NONE", () => {
    expect(allocationCellParts(970, 1000, "SHORT")).toEqual({ text: "970 / 1000", state: "SHORT" });
    expect(allocationCellParts(null, null, null)).toEqual({ text: "0 / —", state: "NONE" });
  });

  it("NEGATİF: sayılar tam olsa da sunucu SHORT dediyse SHORT kalır (istemci yeniden hesaplamaz)", () => {
    expect(allocationCellParts(1000, 1000, "SHORT").state).toBe("SHORT");
  });

  it("dışa aktarım metni etiketi taşır; 'karşılandı' kelimesi hiçbir etikette yok", () => {
    expect(allocationExportText(allocationCellParts(1030, 1000, "OVER"))).toBe("1030 / 1000 (pay fazla)");
    expect(allocationExportText(null)).toBe("—");
    for (const l of Object.values(ALLOCATION_STATE_LABEL)) expect(l).not.toMatch(/karşıla/i);
  });
});

describe("liste sütunları", () => {
  it("İE: allocation yoksa (eski sunucu) null; stok İE'de pay 0 ise null; siparişli İE'de 0 da gösterilir", () => {
    expect(woAllocationParts({ type: "ORDER_PRODUCTION", allocation: undefined, allocationState: undefined } as never)).toBeNull();
    const zero = { basis: 1000, basisKind: "TARGET", allocated: 0, remaining: 1000 };
    expect(woAllocationParts({ type: "STOCK_PRODUCTION", allocation: zero, allocationState: "NONE" } as never)).toBeNull();
    expect(woAllocationParts({ type: "ORDER_PRODUCTION", allocation: zero, allocationState: "NONE" } as never)).toEqual({ text: "0 / 1000", state: "NONE" });
  });

  it("sipariş: metre ölçülmüyorsa null; ölçülüyorsa sunucu durumu", () => {
    expect(orderAllocationParts({ allocatedMeters: 0, measuredMeters: null, allocationState: null } as never)).toBeNull();
    expect(orderAllocationParts({ allocatedMeters: 980, measuredMeters: 1000, allocationState: "FULL" } as never)).toEqual({ text: "980 / 1000", state: "FULL" });
  });
});
