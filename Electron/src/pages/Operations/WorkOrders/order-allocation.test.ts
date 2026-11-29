import { TERIM } from "@/lib/terim";
import { describe, it, expect } from "vitest";
import {
  allocationErrorText,
  buildAllocations,
  canShowAllocate,
  createBasisSummary,
  fullQtyText,
  isAllocationRejection,
  parseAllocationInput,
  previewAllocation,
  qtyFromServer,
  qtyToInputText,
} from "./order-allocation";
import { buildPayload } from "./workOrderPayload";
import type { OrderAllocationSummary, WorkOrder } from "./types";

const INPUT_1000: OrderAllocationSummary = { basis: 1000, basisKind: "INPUT", allocated: 0, remaining: 1000 };

describe("previewAllocation — yazarken önizleme (tavan sunucudan)", () => {
  it("giren 1000, 800 + 200 → kalan 0, aşım yok", () => {
    const p = previewAllocation(INPUT_1000, [800, 200]);
    expect(p).toMatchObject({ basisLabel: "Giren", basis: 1000, allocated: 1000, remaining: 0, over: false });
  });
  it("800 + 300 → 100 fazla (over)", () => {
    const p = previewAllocation(INPUT_1000, [800, 300]);
    expect(p.remaining).toBe(-100);
    expect(p.over).toBe(true);
  });
  it("TARGET → 'Hedef'; NONE → tavan yok, kalan null, aşım yok", () => {
    expect(previewAllocation({ basis: 500, basisKind: "TARGET", allocated: 0, remaining: 500 }, [100]).basisLabel).toBe("Hedef");
    const none = previewAllocation({ basis: null, basisKind: "NONE", allocated: 0, remaining: null }, [99999]);
    expect(none).toMatchObject({ basisLabel: null, basis: null, remaining: null, over: false });
  });
  it("ondalık kayan nokta kalıntısı yuvarlanır", () => {
    expect(previewAllocation(INPUT_1000, [0.1, 0.2]).allocated).toBe(0.3);
  });
});

describe("sayı dönüşümü — sunucu METİN (Decimal), kullanıcı virgül ondalık", () => {
  it("sunucu '800.000' → 800; bozuk/null → 0", () => {
    expect(qtyFromServer("800.000")).toBe(800);
    expect(qtyFromServer("250.5")).toBe(250.5);
    expect(qtyFromServer("abc")).toBe(0);
    expect(qtyFromServer(null)).toBe(0);
  });
  it("giriş metni: 0 → boş, 250.5 → '250,5' (binlik yok)", () => {
    expect(qtyToInputText("0.000")).toBe("");
    expect(qtyToInputText("250.500")).toBe("250,5");
    expect(qtyToInputText(1000)).toBe("1000");
  });
  it("kullanıcı: boş → 0, '250,5' → 250.5; '1.250' ve negatif REDDEDİLİR", () => {
    expect(parseAllocationInput("")).toBe(0);
    expect(parseAllocationInput("250,5")).toBe(250.5);
    expect(parseAllocationInput("1.250")).toBeNull();
    expect(parseAllocationInput("-5")).toBeNull();
    expect(parseAllocationInput("abc")).toBeNull();
  });
});

describe("allocationErrorText — details.code okunur (body.code değil)", () => {
  const over = {
    response: {
      status: 400,
      data: {
        message: "sunucu cümlesi",
        details: { code: "ALLOCATION_OVER_BASIS", basis: 1000, basisKind: "INPUT", allocated: 1100, remaining: -100 },
      },
    },
  };
  it("aşım → kalan = tavan − diğer bağlar (istek 300, diğerleri 800 → kalan 200)", () => {
    expect(allocationErrorText(over, 300)).toBe(`Paylaştırılan toplam, ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme} giren metreyi aşıyor (kalan 200 m).`);
  });
  it("NEGATİF SONDA: kod body.code'da gelirse aşım cümlesi KURULMAZ (sunucu mesajı basılır)", () => {
    const wrong = { response: { status: 400, data: { code: "ALLOCATION_OVER_BASIS", message: "sunucu cümlesi" } } };
    expect(allocationErrorText(wrong, 300)).toBe("sunucu cümlesi");
  });
  it("409 → yenile/tekrar dene eki (mesajda yoksa)", () => {
    const c = { response: { status: 409, data: { message: "İş emri değişti.", details: { code: "WO_PLAN_FROZEN" } } } };
    expect(allocationErrorText(c, 0)).toBe("İş emri değişti. Ekranı yenileyip tekrar deneyin.");
  });
});

describe("buildAllocations — Paylaştır gövdesi", () => {
  const l = (id: string, unit = "MT") => ({ orderLineId: id, allocatedQty: 0, orderLine: { unit } }) as unknown as NonNullable<WorkOrder["orderLinks"]>[number];
  it("MT satırlar gider (boş = 0), KG atlanır", () => {
    expect(buildAllocations([l("a"), l("b"), l("kg", "KG")], { a: "800", b: "", kg: "5" })).toEqual([
      { orderLineId: "a", allocatedQty: 800 },
      { orderLineId: "b", allocatedQty: 0 },
    ]);
  });
  it("geçersiz biçim → null", () => {
    expect(buildAllocations([l("a")], { a: "1.000" })).toBeNull();
  });
});

describe("canShowAllocate", () => {
  const wo = (status: string, links = 1) =>
    ({ status, orderLinks: Array.from({ length: links }, (_, i) => ({ orderLineId: `l${i}` })) }) as unknown as WorkOrder;
  const yes = () => true;
  it("açık bağ + izin + açık iş emri → görünür; COMPLETED'da da görünür (backend izin verir)", () => {
    expect(canShowAllocate(wo("IN_PROGRESS"), yes)).toBe(true);
    expect(canShowAllocate(wo("COMPLETED"), yes)).toBe(true);
  });
  it("iptal/devredilmiş, bağsız ya da izinsiz → gizli", () => {
    expect(canShowAllocate(wo("CANCELLED"), yes)).toBe(false);
    expect(canShowAllocate(wo("SUPERSEDED"), yes)).toBe(false);
    expect(canShowAllocate(wo("IN_PROGRESS", 0), yes)).toBe(false);
    expect(canShowAllocate(wo("IN_PROGRESS"), (p) => p !== "workorder:write")).toBe(false);
  });
});

describe("buildPayload — planlanan pay alanı yalnız metre girilince", () => {
  const values = { orderLineIds: ["ol1", "ol2"], targetItemId: "i1", targetColorId: null, targetPropertyIds: [] } as never;

  it("metre yok (Düzenle ya da boş pay) → orderLineAllocations / allocatedQty YOK (bugünkü gövde)", () => {
    for (const allocations of [undefined, [], [{ orderLineId: "ol1", allocatedQty: 0 }]]) {
      const payload = buildPayload(values, { fasonPlans: [], customSteps: [], allocations }, true);
      const json = JSON.stringify(payload);
      expect(payload).toHaveProperty("orderLineIds", ["ol1", "ol2"]);
      expect(json).not.toContain("orderLineAllocations");
      expect(json).not.toContain("allocatedQty");
    }
  });

  it("metre girilen varsa → bağlı HER satır listelenir, allocatedQty yalnız girilende", () => {
    const payload = buildPayload(values, { fasonPlans: [], customSteps: [], allocations: [{ orderLineId: "ol2", allocatedQty: 300 }] }, true);
    expect(payload.orderLineAllocations).toEqual([{ orderLineId: "ol1" }, { orderLineId: "ol2", allocatedQty: 300 }]);
  });

  it("NEGATİF: bağlı olmayan satırın payı gövdeye sızmaz", () => {
    const payload = buildPayload(
      values,
      { fasonPlans: [], customSteps: [], allocations: [{ orderLineId: "ol1", allocatedQty: 100 }, { orderLineId: "yabanci", allocatedQty: 50 }] },
      true,
    );
    expect(payload.orderLineAllocations).toEqual([{ orderLineId: "ol1", allocatedQty: 100 }, { orderLineId: "ol2" }]);
    expect(JSON.stringify(payload)).not.toContain("yabanci");
  });
});

describe("yeni iş emri yardımcıları", () => {
  it("createBasisSummary: hedef > 0 → TARGET tavan; boş/0/bozuk → tavan yok", () => {
    expect(createBasisSummary(1000)).toEqual({ basis: 1000, basisKind: "TARGET", allocated: 0, remaining: 1000 });
    expect(createBasisSummary("500")).toMatchObject({ basis: 500, basisKind: "TARGET" });
    for (const t of [null, undefined, "", 0, "abc"]) expect(createBasisSummary(t)).toMatchObject({ basis: null, basisKind: "NONE" });
  });

  it("fullQtyText: açık metre → giriş metni; ölçülmüyor → boş", () => {
    expect(fullQtyText(250.5)).toBe("250,5");
    expect(fullQtyText(null)).toBe("");
  });

  it("isAllocationRejection: yalnız details.code paylaştırma kodu", () => {
    const err = (details: unknown, extra: object = {}) => ({ response: { data: { details, ...extra } } });
    expect(isAllocationRejection(err({ code: "ALLOCATION_OVER_BASIS" }))).toBe(true);
    expect(isAllocationRejection(err({ code: "ALLOCATION_UNIT_NOT_MEASURED" }))).toBe(true);
    expect(isAllocationRejection(err({ code: "OTHER" }))).toBe(false);
    expect(isAllocationRejection(err(undefined, { code: "ALLOCATION_OVER_BASIS" }))).toBe(false);
    expect(isAllocationRejection(null)).toBe(false);
  });
});
