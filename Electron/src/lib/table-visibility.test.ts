import { describe, it, expect } from "vitest";
import { resolveVisibility, toStoredVisibility, VISIBILITY_REV_KEY } from "./table-visibility";

// Paylaştırma sütunları önce varsayılan kapalıydı; tercih TAM durumu sakladığı için başka bir
// sütunu ellemiş kullanıcının kaydında `allocation: false` duruyor (bilinçli seçim değil).
describe("sütun görünürlüğü — varsayılanı açılan sütunun tek seferlik geçişi", () => {
  const LEGACY = ["allocation"];

  it("hiç kayıt yok → varsayılan", () => {
    expect(resolveVisibility({ targetQuantity: true }, undefined, LEGACY)).toEqual({ targetQuantity: true });
  });

  it("eski (işaretsiz) kayıttaki `allocation: false` düşer, diğer tercihler kalır", () => {
    const stored = { allocation: false, customer: false, targetQuantity: true };
    expect(resolveVisibility({ targetQuantity: true }, stored, LEGACY)).toEqual({ targetQuantity: true, customer: false });
  });

  it("eski kayıtta listede olmayan sütunun `false`u kullanıcının tercihidir → kalır", () => {
    expect(resolveVisibility({}, { fasonFirms: false }, LEGACY)).toEqual({ fasonFirms: false });
  });

  it("işaretli (yeni) kayıtta `allocation: false` bilinçli tercihtir → korunur; işaret tabloya sızmaz", () => {
    const stored = toStoredVisibility({ allocation: false });
    expect(stored[VISIBILITY_REV_KEY]).toBe(true);
    const v = resolveVisibility({}, stored, LEGACY);
    expect(v).toEqual({ allocation: false });
    expect(VISIBILITY_REV_KEY in v).toBe(false);
  });

  it("geçiş listesi verilmeyen tabloda eski kayıt olduğu gibi okunur (bugünkü davranış)", () => {
    expect(resolveVisibility({ a: true }, { a: false, b: false })).toEqual({ a: false, b: false });
  });
});
