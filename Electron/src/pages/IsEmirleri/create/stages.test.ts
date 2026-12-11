// İş emri oluştur saf kuralları: aralık, zincir kilidi, gönderim yolu, plan gövdesi (sözleşme alanları).
import { describe, expect, it } from "vitest";
import { buildPayload } from "@/pages/Operations/WeavingOrders/useWeavingOrderMutations";
import { weavingOrderFormDefaults, type WeavingOrderFormValues } from "@/pages/Operations/WeavingOrders/schema";
import { buildPlanBody, effectiveTo, FINISHING_DEFAULTS, finishingErrors, stageRange, submitMode, WARPING_DEFAULTS, warpingErrors, weavingBody } from "./stages";

const weaving: WeavingOrderFormValues = {
  ...weavingOrderFormDefaults,
  itemId: "item-1",
  plannedM: "1500",
  orderLines: [{ orderLineId: "ol-1", allocatedM: "700" }, { orderLineId: "ol-2", allocatedM: "" }],
};

describe("aralık ve zincir kilidi", () => {
  it("bitişik aralık; ters seçim boş", () => {
    expect(stageRange("WARPING", "FINISHING")).toEqual(["WARPING", "WEAVING", "FINISHING"]);
    expect(stageRange("WEAVING", "WEAVING")).toEqual(["WEAVING"]);
    expect(stageRange("FINISHING", "WARPING")).toEqual([]);
  });
  it("⭐ zincir kapalıyken Nereye = Nereden (tek aşama)", () => {
    expect(effectiveTo("WEAVING", "FINISHING", false)).toBe("WEAVING");
    expect(effectiveTo("WEAVING", "FINISHING", true)).toBe("FINISHING");
    expect(effectiveTo("FINISHING", "WEAVING", true)).toBe("FINISHING");
  });
  it("⭐ tek aşama dokuma/terbiye bugünkü uç; devere ve çok aşama Ana iş emri", () => {
    expect(submitMode(["WEAVING"])).toBe("WEAVING_ORDER");
    expect(submitMode(["FINISHING"])).toBe("WORK_ORDER");
    expect(submitMode(["WARPING"])).toBe("PLAN");
    expect(submitMode(["WEAVING", "FINISHING"])).toBe("PLAN");
  });
});

describe("plan gövdesi", () => {
  it("⭐ dokuma aşaması = bugünkü form gövdesi eksi orderLines (bayt-eşit)", () => {
    const { orderLines, ...rest } = buildPayload(weaving);
    const w = weavingBody(weaving);
    expect(JSON.stringify(w.weaving)).toBe(JSON.stringify(rest));
    expect(w.orderLines).toEqual(orderLines);
  });
  it("⭐ V→D→T: sipariş kalemleri bir kez üstte; terbiye sipariş üretimi; fasonda her rota adımına fasoncu", () => {
    const body = buildPlanBody({
      clientToken: "tok-1",
      stages: ["WARPING", "WEAVING", "FINISHING"],
      notes: "  acil  ",
      warping: { ...WARPING_DEFAULTS, warpSpecId: "ws-1", beamCount: "4", plannedLengthM: "3000" },
      weaving,
      finishing: { ...FINISHING_DEFAULTS, routeTemplateId: "r-1", targetQuantity: "1400", executionKind: "SUBCONTRACTED", subcontractorId: "sub-9" },
      routeStepSequences: [1, 2],
    });
    expect(body.clientToken).toBe("tok-1");
    expect(body.notes).toBe("acil");
    expect(body.warping).toEqual({ warpSpecId: "ws-1", beamCount: 4, plannedLengthM: 3000, originKind: "IN_HOUSE", subcontractorId: null, notes: null });
    expect(body.weaving && "orderLines" in body.weaving).toBe(false);
    expect(body.orderLines).toEqual([{ orderLineId: "ol-1", allocatedM: 700 }, { orderLineId: "ol-2", allocatedM: null }]);
    expect(body.finishing).toMatchObject({ type: "ORDER_PRODUCTION", routeTemplateId: "r-1", targetQuantity: 1400 });
    expect(body.finishing?.stepPlanning).toEqual([{ sequence: 1, plannedSubcontractorId: "sub-9" }, { sequence: 2, plannedSubcontractorId: "sub-9" }]);
  });
  it("yalnız devere: dokuma/terbiye/sipariş anahtarı gitmez", () => {
    const body = buildPlanBody({ clientToken: "t", stages: ["WARPING"], notes: "", warping: { ...WARPING_DEFAULTS, warpSpecId: "ws", plannedLengthM: "100" }, weaving, finishing: FINISHING_DEFAULTS, routeStepSequences: [] });
    expect(Object.keys(body).sort()).toEqual(["clientToken", "warping"]);
  });
  it("eksik alan iletileri", () => {
    expect(warpingErrors(WARPING_DEFAULTS)).toHaveLength(2);
    expect(warpingErrors({ ...WARPING_DEFAULTS, warpSpecId: "w", plannedLengthM: "5", beamCount: "51" })).toEqual(["Devere: levent adedi 1–50 arası olmalı"]);
    expect(finishingErrors({ ...FINISHING_DEFAULTS, executionKind: "SUBCONTRACTED" })).toHaveLength(2);
  });
});
