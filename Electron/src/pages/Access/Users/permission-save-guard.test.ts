import { describe, expect, it } from "vitest";
import { needsRemovalConfirm, removedPermissionIds } from "./permission-save-guard";

describe("permission-save-guard", () => {
  it("kaldırılanlar = temel kümede olup seçimde olmayanlar (eklenenler sayılmaz)", () => {
    expect(removedPermissionIds(["a", "b", "c"], ["b", "x"])).toEqual(["a", "c"]);
    expect(removedPermissionIds([], ["x"])).toEqual([]);
  });

  it("canlı olay: 66'dan 66'sı kaldırılıyor → onay", () => {
    expect(needsRemovalConfirm(66, 66)).toBe(true);
  });

  it("5 ve üstü her zaman onay; 4/66 onaysız", () => {
    expect(needsRemovalConfirm(5, 100)).toBe(true);
    expect(needsRemovalConfirm(4, 66)).toBe(false);
  });

  it("kümenin yarısından fazlası onay; tam yarısı ve azı onaysız", () => {
    expect(needsRemovalConfirm(2, 3)).toBe(true);
    expect(needsRemovalConfirm(1, 1)).toBe(true);
    expect(needsRemovalConfirm(2, 4)).toBe(false);
    expect(needsRemovalConfirm(1, 6)).toBe(false);
  });

  it("kaldırma yoksa onay yok", () => {
    expect(needsRemovalConfirm(0, 0)).toBe(false);
    expect(needsRemovalConfirm(0, 10)).toBe(false);
  });
});
