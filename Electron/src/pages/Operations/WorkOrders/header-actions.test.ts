// İE detay başlığı eylem yerleşimi: her eylem tam bir grupta; görünmeyen öğe/boş grup çizilmez; tek öğeli grup düz düğme.
import { describe, expect, it } from "vitest";
import {
  HEADER_ACTION_GROUPS,
  SHEET_ACTION_GROUPS,
  sheetActionVisibility,
  headerActionVisibility,
  layoutHeaderActions,
  type HeaderActionId,
  type HeaderActionVisibility,
} from "./header-actions";
import type { WorkOrder } from "./types";

const ALL: HeaderActionId[] = [
  "addBatch", "fasonReceive", "linkOrder", "unlinkOrder", "changeColor",
  "changeWidth", "documents", "events", "finish",
];
const vis = (on: HeaderActionId[]): HeaderActionVisibility =>
  Object.fromEntries(ALL.map((a) => [a, on.includes(a)])) as HeaderActionVisibility;
const wo = (status: string, links = 0) =>
  ({ status, type: "STOCK_PRODUCTION", targetItemId: null, targetColorId: null, orderLinks: Array.from({ length: links }, (_, i) => ({ orderLineId: `l${i}` })) }) as unknown as WorkOrder;

describe("İE başlık eylem grupları", () => {
  it("§1 her eylem TAM BİR grupta", () => {
    const seen = HEADER_ACTION_GROUPS.flatMap((g) => g.actions);
    expect([...seen].sort()).toEqual([...ALL].sort());
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("§2 hepsi görünür → üç menü + Durum'da tek Bitir düğmesi (kapatma ve iptal TEK kapı)", () => {
    const slots = layoutHeaderActions(vis(ALL));
    expect(slots.map((s) => [s.kind, s.group])).toEqual([
      ["menu", "uretim"], ["menu", "degistir"], ["menu", "kayitlar"], ["button", "durum"],
    ]);
    expect(slots[3]).toEqual({ kind: "button", group: "durum", action: "finish" });
  });

  it("§3 görünmeyen öğe çizilmez, boş grup çizilmez, tek öğeli grup düz düğme", () => {
    const slots = layoutHeaderActions(vis(["documents", "events", "linkOrder", "fasonReceive"]));
    expect(slots.find((s) => s.group === "degistir")).toBeUndefined();
    expect(slots.find((s) => s.group === "durum")).toBeUndefined();
    const uretim = slots.find((s) => s.group === "uretim");
    expect(uretim?.kind === "menu" && uretim.items.map((i) => (i.kind === "item" ? i.action : "-"))).toEqual(["fasonReceive", "linkOrder"]);
    expect(layoutHeaderActions(vis([]))).toEqual([]);
  });

  it("§4 görünürlük eski düğmelerle aynı: izinsiz yalnız Belgeler + Hareketler", () => {
    const v = headerActionVisibility(wo("IN_PROGRESS", 1), []);
    expect(ALL.filter((a) => v[a])).toEqual(["documents", "events"]);
  });

  it("§5 durum kapıları: Bitir yalnız açık kayıtta; COMPLETED'ta plan değişikliği/Bitir/Parti Ekle/Bağ Kopar yok", () => {
    const p = headerActionVisibility(wo("PLANNED", 1), ["workorder:write"]);
    expect(p.finish && p.addBatch && p.changeColor && p.unlinkOrder).toBe(true);
    const c = headerActionVisibility(wo("COMPLETED", 1), ["workorder:write"]);
    expect(ALL.filter((a) => c[a])).toEqual(["fasonReceive", "linkOrder", "documents", "events"]);
    expect(headerActionVisibility(wo("SUPERSEDED"), ["workorder:write"]).finish).toBe(false);
    const i = headerActionVisibility(wo("IN_PROGRESS"), ["workorder:write"]);
    expect(i.finish).toBe(true);
    expect(i.unlinkOrder).toBe(false);
  });
});

describe("İE yan panel eylem grupları (aynı görünürlük kaynağı)", () => {
  it("§S1 başlığın her eylemi + edit + printHistory TAM BİR panel grubunda", () => {
    const seen = SHEET_ACTION_GROUPS.flatMap((g) => g.actions);
    expect([...seen].sort()).toEqual([...ALL, "edit", "printHistory"].sort());
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("§S2 panel görünürlüğü başlığınkini birebir taşır; edit düzenleme yolu ister, printHistory baskı izni", () => {
    const w = wo("IN_PROGRESS");
    const perms = ["workorder:write"];
    const s = sheetActionVisibility(w, perms, true);
    for (const a of ALL) expect(s[a]).toBe(headerActionVisibility(w, perms)[a]);
    expect(s.edit).toBe(true);
    expect(s.printHistory).toBe(false);
    expect(sheetActionVisibility(w, perms, false).edit).toBe(false);
    expect(sheetActionVisibility(w, ["system:print-history"], true)).toMatchObject({ printHistory: true, edit: false });
  });
});
