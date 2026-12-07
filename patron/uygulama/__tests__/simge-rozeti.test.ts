// Uygulama simgesi rozeti (2026-12-07, Adnan F4 uyarlaması): ERP `/bildirim/ozet` her çekildiğinde okunmamış sayısı
// simgeye yazılır (kapalı gelen kutusu / bozuk sayı → 0); özet hatası rozeti değiştirmez; diğer yöntemler aynen geçer;
// web'de ve native push kapısı kapalıyken native modüle dokunulmaz.
// NEGATİF SONDA (2026-12-07, geri alındı): `badgedNotifier` yazımı kaldırıldı → 2 ❌; kapı denetimi kaldırıldı → 1 ❌.
import type { Bildirimci, BildirimOzeti } from "../src/api/bildirim";

const mockSetBadge = jest.fn(async (_n: number) => true);
jest.mock("expo-notifications", () => ({ setBadgeCountAsync: (n: number) => mockSetBadge(n) }));

const { badgeCountOf, badgedNotifier, writeIconBadge } = require("../src/push/rozet") as typeof import("../src/push/rozet");

function sahte(ozet: () => Promise<BildirimOzeti>): Bildirimci {
  return { ozet: jest.fn(ozet), liste: jest.fn(async () => ({ items: [], nextCursor: null, sayi: 0 })), okundu: jest.fn(async () => ({ degisti: true })), tumunuOkundu: jest.fn(async () => ({ ids: [] })) };
}

beforeEach(() => mockSetBadge.mockClear());

describe("simge rozeti", () => {
  it("⭐ özet çekilince okunmamış sayısı yazılır; özet aynen döner", async () => {
    const yaz = jest.fn();
    const b = badgedNotifier(sahte(async () => ({ enabled: true, okunmamis: 7, epoch: 1, rev: 2 })), yaz);
    await expect(b.ozet()).resolves.toEqual({ enabled: true, okunmamis: 7, epoch: 1, rev: 2 });
    expect(yaz).toHaveBeenCalledWith(7);
  });

  it("⭐ hepsi okununca / gelen kutusu kapalıyken 0 yazılır (rozet silinir)", async () => {
    const yaz = jest.fn();
    await badgedNotifier(sahte(async () => ({ enabled: true, okunmamis: 0 })), yaz).ozet();
    await badgedNotifier(sahte(async () => ({ enabled: false })), yaz).ozet();
    expect(yaz.mock.calls).toEqual([[0], [0]]);
  });

  it("özet hatası rozeti değiştirmez ve hatayı aynen iletir; diğer yöntemler sarılmaz", async () => {
    const yaz = jest.fn();
    const ic = sahte(async () => Promise.reject(new Error("ağ yok")));
    const b = badgedNotifier(ic, yaz);
    await expect(b.ozet()).rejects.toThrow("ağ yok");
    expect(yaz).not.toHaveBeenCalled();
    await b.okundu("x");
    expect(ic.okundu).toHaveBeenCalledWith("x");
  });

  it("sayı biçimi: bozuk/negatif/kesirli değer güvenle", () => {
    expect(badgeCountOf({ enabled: true, okunmamis: 3.7 })).toBe(3);
    expect(badgeCountOf({ enabled: true, okunmamis: -2 })).toBe(0);
    expect(badgeCountOf({ enabled: true, okunmamis: Number.NaN })).toBe(0);
    expect(badgeCountOf(null)).toBe(0);
  });

  it("⭐ native kapı açık telefonda setBadgeCountAsync; web ve kapalı kapıda native modüle dokunulmaz", async () => {
    writeIconBadge(5, { os: "ios", nativePush: true });
    await Promise.resolve();
    expect(mockSetBadge).toHaveBeenCalledWith(5);
    mockSetBadge.mockClear();
    writeIconBadge(5, { os: "web", nativePush: true });
    writeIconBadge(5, { os: "android", nativePush: false });
    expect(mockSetBadge).not.toHaveBeenCalled();
  });
});
