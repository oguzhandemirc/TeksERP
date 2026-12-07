// Bitirme sihirbazı saf modeli — sunucu sözleşmesinin istemci aynası.
// Negatif sonda: optionsFor'da boyalı süzgeç kaldırılınca, stepsFor'da noProduction koşulu ters çevrilince,
// buildFinishPayload'da rollIds kopyalanıp süzülünce, fason firesinde taraf varsayılanı silinince ilgili vaka kırmızı.
import { describe, expect, it } from "vitest";
import {
  applyAction,
  buildFinishPayload,
  canFinishWorkOrder,
  defaultChoices,
  metersComplete,
  metersNeededIn,
  optionsFor,
  parseMeters,
  stepsFor,
  type FinishGroup,
  type FinishPayloadInput,
  type GroupChoices,
  type RollOverrides,
} from "./finish-wizard";
import { actionLabel, finishErrorCode, finishErrorMessage, summaryLines } from "./finish-wizard-text";

const station = (over: Partial<FinishGroup> = {}): FinishGroup => ({
  key: "STATION:s1",
  place: "STATION",
  stepId: "s1",
  stationName: "Tambur",
  rollIds: ["r1", "r2"],
  rollCount: 2,
  meters: 200,
  hasDyed: false,
  dyedCount: 0,
  rolls: [
    { id: "r1", barcode: "B1", qty: 100, dyed: false },
    { id: "r2", barcode: "B2", qty: 100, dyed: false },
  ],
  ...over,
});
const fason = (over: Partial<FinishGroup> = {}): FinishGroup =>
  station({ key: "FASON:f1", place: "FASON", stepId: "f1", stationName: "Boyahane", rollIds: ["f1r"], rollCount: 1, ...over });

const dec = (choices: GroupChoices, overrides: RollOverrides = {}) => ({ choices, overrides });
const input = (g: FinishGroup, over: Partial<FinishPayloadInput> = {}): FinishPayloadInput => ({
  mode: "CANCEL",
  preview: { groups: [g], orderLinked: false },
  choices: { [g.key]: { action: "STOCK" } },
  overrides: {},
  reason: "abc",
  reasonCode: null,
  scrapReasonCode: null,
  scrapReasonText: null,
  ...over,
});

describe("optionsFor", () => {
  it("iptalde ve fasonda üç karar", () => {
    expect(optionsFor(station(), "CANCEL")).toEqual(["STOCK", "SCRAP", "CANCELLED"]);
    expect(optionsFor(fason(), "CLOSE")).toEqual(["STOCK", "SCRAP", "CANCELLED"]);
  });
  it("kapatmada istasyon grubu altı karar; boyalı grupta stoğa geri YOK", () => {
    expect(optionsFor(station(), "CLOSE")).toHaveLength(6);
    const dyed = optionsFor(station({ hasDyed: true, dyedCount: 1 }), "CLOSE");
    expect(dyed).not.toContain("STOCK");
    expect(dyed).toHaveLength(5);
  });
});

describe("stepsFor", () => {
  it("üretim yoksa 'Üretim bitti mi?' atlanır", () => {
    expect(stepsFor({ noProduction: true, groups: [] }, dec({}))).toEqual(["reason", "summary"]);
    expect(stepsFor({ noProduction: false, groups: [] }, dec({}))[0]).toBe("mode");
  });
  it("fire seçilince (top ezmesi dahil) fire sebebi adımı girer", () => {
    const g = station();
    const p = { noProduction: false, groups: [g] };
    expect(stepsFor(p, dec({ [g.key]: { action: "STOCK" } }))).not.toContain("scrapReason");
    expect(stepsFor(p, dec({ [g.key]: { action: "SCRAP" } }))).toContain("scrapReason");
    expect(stepsFor(p, dec({ [g.key]: { action: "STOCK" } }, { r1: { action: "SCRAP" } }))).toContain("scrapReason");
  });
  it("hatalı kayıt seçilince ROLL_CANCEL sebebi genel sebepten ÖNCE girer", () => {
    const g = station();
    const steps = stepsFor({ noProduction: false, groups: [g] }, dec({ [g.key]: { action: "STOCK" } }, { r1: { action: "CANCELLED" } }));
    expect(steps.slice(-3)).toEqual(["cancelReason", "reason", "summary"]);
  });
});

describe("defaultChoices", () => {
  it("iptalde ham stok; kapatmada istasyon grubu seçimsiz, fason ham stok", () => {
    expect(defaultChoices([station()], "CANCEL")["STATION:s1"]).toEqual({ action: "STOCK" });
    expect(defaultChoices([station()], "CLOSE")["STATION:s1"]).toEqual({ action: null });
    expect(defaultChoices([fason()], "CLOSE")["FASON:f1"]).toEqual({ action: "STOCK" });
  });
});

describe("buildFinishPayload", () => {
  it("grup rollIds önizlemeden AYNEN gider; hatalı kayıt yoksa ROLL_CANCEL kodu gitmez", () => {
    const g = station();
    const p = buildFinishPayload(input(g, { reason: "  Mükerrer  ", reasonCode: "MUKERRER" }));
    expect(p.groups[0]!.rollIds).toBe(g.rollIds);
    expect(p.reason).toBe("Mükerrer");
    expect(p.reasonCode).toBeNull();
    expect(p.scrapReasonCode).toBeUndefined();
    expect(p.rolls).toBeUndefined();
  });
  it("hatalı kayıt kararı varsa ROLL_CANCEL kodu gider", () => {
    const g = station();
    expect(buildFinishPayload(input(g, { choices: { [g.key]: { action: "CANCELLED" } }, reasonCode: "MUKERRER" })).reasonCode).toBe(
      "MUKERRER",
    );
  });
  it("fason firesinde taraf varsayılanı fasoncu; seçilirse fabrika", () => {
    const g = fason();
    const base = { scrapReasonCode: "TOP_BASI" };
    const p1 = buildFinishPayload(input(g, { ...base, choices: { [g.key]: applyAction(undefined, "SCRAP", "FASON") } }));
    expect(p1.groups[0]).toMatchObject({ action: "SCRAP", scrapParty: "SUBCONTRACTOR" });
    expect(p1.scrapReasonCode).toBe("TOP_BASI");
    const p2 = buildFinishPayload(input(g, { ...base, choices: { [g.key]: { action: "SCRAP", scrapParty: "FACTORY" } } }));
    expect(p2.groups[0]).toMatchObject({ scrapParty: "FACTORY" });
    const p3 = buildFinishPayload(input(g, { ...base, choices: { [g.key]: { action: "SCRAP" } } }));
    expect(p3.groups[0]).toMatchObject({ scrapParty: "SUBCONTRACTOR" });
  });
  it("istasyon firesinde taraf gönderilmez; devirde sipariş bağı önizlemeden", () => {
    const g = station();
    const p = buildFinishPayload(
      input(g, {
        mode: "CLOSE",
        preview: { groups: [g], orderLinked: true },
        choices: { [g.key]: { action: "TRANSFER" } },
        overrides: { r2: { action: "SCRAP" }, yabanci: { action: "SCRAP" } },
        scrapReasonCode: "LEKE",
      }),
    );
    expect(p.groups[0]!.scrapParty).toBeUndefined();
    expect(p.transferOrderMode).toBe("keep");
    // Önizlemede olmayan topun ezmesi gitmez.
    expect(p.rolls).toEqual([{ rollId: "r2", action: "SCRAP" }]);
  });
});

describe("metinler", () => {
  it("özet '2 top ham stoğa · 3 top fire (fasoncu)' kalıbı", () => {
    const s = station();
    const f = fason({ rollIds: ["a", "b", "c"], rollCount: 3 });
    const lines = summaryLines("CANCEL", [s, f], dec({ [s.key]: { action: "STOCK" }, [f.key]: { action: "SCRAP" } }));
    expect(lines).toEqual(["2 top ham stoğa", "3 top fire (fasoncu)"]);
  });
  it("devir etiketi TERIM'den; hata kodu details.code'dan", () => {
    expect(actionLabel("CLOSE", "TRANSFER")).toMatch(/^Yeni .*iş emrine$/);
    expect(actionLabel("CLOSE", "STOCK")).toBe("Stoğa geri");
    expect(finishErrorCode({ response: { data: { code: "X", details: { code: "FINISH_SCOPE_CHANGED" } } } })).toBe(
      "FINISH_SCOPE_CHANGED",
    );
    expect(finishErrorCode({ response: { data: { code: "X" } } })).toBeNull();
    expect(finishErrorMessage({})).toMatch(/bitirilemedi\.$/);
  });
});

describe("canFinishWorkOrder", () => {
  it("yalnız açık kayıt", () => {
    expect(canFinishWorkOrder({ status: "PLANNED" })).toBe(true);
    expect(canFinishWorkOrder({ status: "IN_PROGRESS" })).toBe(true);
    expect(canFinishWorkOrder({ status: "COMPLETED" })).toBe(false);
    expect(canFinishWorkOrder({ status: "SUPERSEDED" })).toBe(false);
    expect(canFinishWorkOrder(null)).toBe(false);
  });
});

describe("ölçülmemiş top metresi", () => {
  const g = station({
    rolls: [
      { id: "r1", barcode: null, qty: 0, dyed: true, unmeasured: true, rawQty: 120 },
      { id: "r2", barcode: "B2", qty: 100, dyed: false, unmeasured: false },
    ],
  });
  it("parseMeters: virgül/nokta, boş ve ≤0 null", () => {
    expect(parseMeters("12,5")).toBe(12.5);
    expect(parseMeters("40")).toBe(40);
    expect(parseMeters("")).toBeNull();
    expect(parseMeters("0")).toBeNull();
    expect(parseMeters("-3")).toBeNull();
    expect(parseMeters("abc")).toBeNull();
  });
  it("yalnız ham stoğa dönen ölçülmemiş top sorulur; top ezmesi soruyu kaldırır", () => {
    const stock = { [g.key]: { action: "STOCK" as const } };
    expect(metersNeededIn(g, dec(stock)).map((r) => r.id)).toEqual(["r1"]);
    expect(metersNeededIn(g, dec({ [g.key]: { action: "SCRAP" } }))).toEqual([]);
    expect(metersNeededIn(g, dec(stock, { r1: { action: "CANCELLED" } }))).toEqual([]);
    expect(metersComplete([g], dec(stock), {})).toBe(false);
    expect(metersComplete([g], dec(stock), { r1: "95" })).toBe(true);
  });
  it("gövdeye yalnız sorulan topun metresi gider", () => {
    expect(buildFinishPayload(input(g, { meters: { r1: "95,5", r2: "999" } })).meters).toEqual([{ rollId: "r1", qty: 95.5 }]);
  });
});
