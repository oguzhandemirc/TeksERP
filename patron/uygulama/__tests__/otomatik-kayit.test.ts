// Kendiliğinden push kaydı (2026-12-07): izin sorulmamışsa bir kez sorar, verilmişse sessiz kaydeder, aynı belirteç +
// aynı hesap 24 saat içinde yeniden gönderilmez; red/desteklenmiyor → hiçbir şey; her hata yutulur.
import { act, renderHook } from "@testing-library/react-native";

const mockSession: { current: Record<string, unknown> } = { current: {} };
jest.mock("../src/state/session", () => ({ useSession: () => mockSession.current }));
const mockStoreMap = new Map<string, string>();
jest.mock("../src/state/store", () => ({
  secretStore: {
    get: async (k: string) => mockStoreMap.get(k) ?? null,
    set: async (k: string, v: string) => void mockStoreMap.set(k, v),
    remove: async (k: string) => void mockStoreMap.delete(k),
  },
}));

const ok = require("../src/push/otomatik-kayit") as typeof import("../src/push/otomatik-kayit");
const { useErpPushKaydi } = require("../src/push/useErpPush") as typeof import("../src/push/useErpPush");
type Portlar = import("../src/push/erp-push").PushPortlari;
type Izin = import("../src/push/permission").PermissionState;

const TOKEN = "ExponentPushToken[ilk12345]";
const store = () => require("../src/state/store").secretStore as import("../src/state/browser-store").KeyValue;

function bag(o: { izin?: Izin; now?: number; token?: string; sonuc?: string } = {}) {
  const kaydet = jest.fn(async (atla: (b: string) => boolean) => (atla(o.token ?? TOKEN) ? { kind: "DEGISMEDI" } : { kind: o.sonuc ?? "KAYITLI" }));
  return { izinOku: jest.fn(async () => o.izin ?? "VERILDI"), kaydet, store: store(), now: () => o.now ?? 1_000_000 };
}

beforeEach(() => mockStoreMap.clear());

describe("otomatikKayit (saf akış)", () => {
  it("⭐ izin verilmiş → kaydeder ve son kaydı saklar; 24 saat içinde aynı belirteç → DEGISMEDI (ağa gitmez)", async () => {
    const d = bag();
    await expect(ok.otomatikKayit("t1:h1", d)).resolves.toBe("KAYITLI");
    expect(JSON.parse(mockStoreMap.get(ok.SON_KAYIT_ANAHTARI)!)).toEqual({ hesap: "t1:h1", belirtec: TOKEN, zaman: 1_000_000 });
    await expect(ok.otomatikKayit("t1:h1", bag({ now: 1_000_000 + ok.YENIDEN_KAYIT_MS - 1 }))).resolves.toBe("DEGISMEDI");
  });

  it("⭐ 24 saat dolunca / belirteç değişince / hesap değişince yeniden kaydeder", async () => {
    await ok.otomatikKayit("t1:h1", bag());
    await expect(ok.otomatikKayit("t1:h1", bag({ now: 1_000_000 + ok.YENIDEN_KAYIT_MS }))).resolves.toBe("KAYITLI");
    await expect(ok.otomatikKayit("t1:h1", bag({ now: 1_000_000 + ok.YENIDEN_KAYIT_MS, token: "ExponentPushToken[yeni]" }))).resolves.toBe("KAYITLI");
    await expect(ok.otomatikKayit("t1:h2", bag({ now: 1_000_000 + ok.YENIDEN_KAYIT_MS }))).resolves.toBe("KAYITLI");
  });

  it("⭐ izin sorulmamış → bir kez kayıt (izin istenir); ikinci açılışta sorulmaz", async () => {
    const d1 = bag({ izin: "SORULMADI", sonuc: "IZIN_YOK" });
    await expect(ok.otomatikKayit("t1:h1", d1)).resolves.toBe("KAYITSIZ");
    expect(d1.kaydet).toHaveBeenCalledTimes(1);
    const d2 = bag({ izin: "SORULMADI" });
    await expect(ok.otomatikKayit("t1:h1", d2)).resolves.toBe("SORULMAZ");
    expect(d2.kaydet).not.toHaveBeenCalled();
  });

  it("⭐ reddedilmiş / desteklenmiyor → kayıt yok; hata yutulur", async () => {
    for (const izin of ["REDDEDILDI", "DESTEKLENMIYOR"] as const) {
      const d = bag({ izin });
      await expect(ok.otomatikKayit("t1:h1", d)).resolves.toBe("SORULMAZ");
      expect(d.kaydet).not.toHaveBeenCalled();
    }
    const d = bag();
    d.kaydet.mockRejectedValueOnce(new Error("ağ"));
    await expect(ok.otomatikKayit("t1:h1", d)).resolves.toBe("HATA");
  });
});

describe("ERP oturum kancası", () => {
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  function portlar(izin: string) {
    const p = {
      platform: "android" as const,
      izinOku: jest.fn(async () => izin),
      izinIste: jest.fn(async () => "VERILDI"),
      belirtecAl: jest.fn(async () => TOKEN),
      belirtecDegisince: jest.fn(() => () => undefined),
      cihazAdi: jest.fn(() => null),
      kanallariKur: jest.fn(async () => undefined),
      sesiOnizle: jest.fn(async () => undefined),
      kanalAyariniAc: jest.fn(async () => undefined),
    };
    return p as unknown as Portlar & typeof p;
  }
  const oturum = (scope: string) => {
    const kaydet = jest.fn(async () => ({ kayitli: true }));
    mockSession.current = { yetenek: { patronPush: true }, server: "https://a.fabrika.com", pushCihazci: { kaydet, birak: jest.fn() }, offline: false, scope };
    return kaydet;
  };

  it("⭐ açılışta izin sorulmamışsa BİR KEZ istenir ve kaydedilir; aynı oturumun yeniden açılışında 24 saat ağ yok", async () => {
    const kaydet = oturum("srv:h1");
    const p = portlar("SORULMADI");
    const first = renderHook(() => useErpPushKaydi(true, () => p, true));
    await flush();
    expect(p.izinIste).toHaveBeenCalledTimes(1);
    expect(kaydet).toHaveBeenCalledTimes(1);
    first.unmount();
    const p2 = portlar("VERILDI");
    renderHook(() => useErpPushKaydi(true, () => p2, true));
    await flush();
    expect(kaydet).toHaveBeenCalledTimes(1);
  });

  it("⭐ reddedilmiş izin → istenmez, kayıt yok", async () => {
    const kaydet = oturum("srv:h1");
    const p = portlar("REDDEDILDI");
    renderHook(() => useErpPushKaydi(true, () => p, true));
    await flush();
    expect(p.izinIste).not.toHaveBeenCalled();
    expect(kaydet).not.toHaveBeenCalled();
  });
});

describe("bulut oturum kancası", () => {
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  it("⭐ web / derleme kapısı kapalı / ERP bağlantısı / çevrimdışı → hiçbir şey okunmaz", async () => {
    const deviceRegister = jest.fn();
    for (const [s, gate, os] of [
      [{ server: null, offline: false }, true, "web"],
      [{ server: null, offline: false }, false, "android"],
      [{ server: "https://a", offline: false }, true, "android"],
      [{ server: null, offline: true }, true, "android"],
    ] as const) {
      mockSession.current = { api: { deviceRegister }, scope: "t1:h1", ...s };
      renderHook(() => ok.useBulutOtomatikKayit(true, gate, os));
      await flush();
    }
    expect(deviceRegister).not.toHaveBeenCalled();
    expect(mockStoreMap.size).toBe(0);
  });
});
