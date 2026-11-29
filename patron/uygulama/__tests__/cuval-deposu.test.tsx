// Patron çuval deposu + sevkiyat çuval dökümü (2026-11-29): §1 görünüm katmanı fabrikanın alanlarını yalnız biçimler
// (yaş · kumaş · sevk partisi · karışık etiket; hesap yok) · §2 eski fabrika (yeni alanlar yok) çökmez, satır eskisi gibi ·
// §3 telefonda kart satırları, geniş ekranda ortak VeriTablosu · §4 sevkiyat dökümü geniş ekranda çuval → top tablosu (BRÜT).
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type React from "react";

const mockApi = { snapshot: jest.fn(), list: jest.fn(), record: jest.fn(), viewPrefGet: jest.fn(), viewPrefSet: jest.fn() };
const mockCache = {
  load: jest.fn(async (_k: string, f: () => Promise<unknown>) => ({ data: await f(), offline: false, savedAt: "2026-11-29T09:00:00.000Z" })),
  peek: jest.fn(async () => null),
};
const mockSession = {
  api: mockApi, cache: mockCache, markOnline: jest.fn(), permissions: ["bulut:sevkiyat:oku"] as string[], offline: false, offlineSince: null,
  facility: null, facilities: [], switchError: null, factoryStamp: "2026-11-29T08:55:00Z",
};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock("../src/state/session", () => ({ useSession: () => mockSession }));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePathname: () => "/",
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => (require("react") as typeof import("react")).useEffect(() => cb(), [cb]),
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const RN = require("react-native") as typeof import("react-native");
const Depot = (require("../app/(app)/cuvallar/index") as { default: () => React.ReactElement }).default;
const Detail = (require("../app/(app)/cuvallar/[id]") as { default: () => React.ReactElement }).default;
const { ShipmentContentSection } = require("../src/ui/sevkiyat/ShipmentContentSection") as typeof import("../src/ui/sevkiyat/ShipmentContentSection");
const view = require("../src/lib/stok-cuval") as typeof import("../src/lib/stok-cuval");

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const R1 = "33333333-3333-4333-8333-333333333333";
const R2 = "44444444-4444-4444-8444-444444444444";
const C1 = "55555555-5555-4555-8555-555555555555";
const top = (id: string, extra: Record<string, unknown> = {}) => ({ id, topNo: `T-${id.slice(0, 4)}`, urun: "Tül 280", renk: "Ekru", en: 280, kat: null, kalite: "A", metre: 50, etiketMusteri: null, etiketFarkli: false, ...extra });
const DEPO = {
  ozet: { cuval: 2, top: 3, metre: 150, kg: 21.5, tartiliCuval: 1, sevkeAtanan: 1 },
  cariler: [{ cariKartId: C1, ad: "Akın Tekstil", cuval: 2, top: 3, metre: 150, kg: 21.5 }],
  cuvallar: [
    {
      id: S1, cuvalNo: "CV-0001", tur: "SACK", etiket: null, cariKartId: C1, cari: "Akın Tekstil", sube: null, durum: "DEPODA", sevkiyatId: null, sevkiyatNo: null,
      kg: 21.5, top: 2, metre: 100, olusturulma: "2026-11-20", toplar: [top(R1), top(R2, { urun: "Saten", etiketMusteri: "Beta Ltd", etiketFarkli: true })],
      yasGun: 9, kumaslar: ["Tül 280", "Saten"], partiAdi: "Cuma tırı", partiKodu: "PRT-2611-0007", partiDurumu: "OPEN", ambalajNo: 3, etiketFarkliTop: 1,
    },
    // Eski fabrika satırı: yeni alanlar YOK.
    {
      id: S2, cuvalNo: "CV-0002", tur: "SACK", etiket: null, cariKartId: C1, cari: "Akın Tekstil", sube: null, durum: "SEVKE_ATANDI", sevkiyatId: null, sevkiyatNo: "SV-9",
      kg: null, top: 1, metre: 50, olusturulma: "2026-11-28", toplar: [top("66666666-6666-4666-8666-666666666666", { etiketMusteri: undefined, etiketFarkli: undefined })],
    },
  ],
  kirpildi: false,
};

async function flush() {
  await act(async () => undefined);
  await act(async () => undefined);
}
const size = (width: number) => jest.spyOn(RN, "useWindowDimensions").mockReturnValue({ width, height: 1280, scale: 2, fontScale: 1 });

beforeEach(() => {
  for (const f of Object.values(mockApi)) f.mockReset();
  mockApi.snapshot.mockImplementation(async (p: string) => ({ projeksiyon: p, veri: DEPO, surum: "2026-11-29T08:55:00.000Z" }));
  mockApi.viewPrefGet.mockImplementation(async () => ({ anahtar: "x", deger: null }));
  mockParams = {};
});
afterEach(() => jest.restoreAllMocks());

describe("§1 görünüm yalnız biçimler", () => {
  it("yaş, kumaş, sevk partisi ve karışık etiket fabrikanın alanlarından", () => {
    const v = view.sackDepotView(DEPO);
    const s1 = v?.sacks.find((c) => c.id === S1);
    expect(s1?.hucre).toMatchObject({ cuvalNo: "CV-0001", kumas: "Tül 280, Saten", yasGun: "9", durum: "Depoda", parti: "Cuma tırı (PRT-2611-0007) · ambalaj 3", karisik: "1 top başka etiketli", kg: "21,5 kg" });
    expect(s1?.karisik).toBe(true);
    expect(s1?.lines[1]).toContain("Cuma tırı");
    const d = view.sackDetailView(DEPO, S1);
    expect(d?.extra).toContain("parti Cuma tırı");
    expect(d?.rolls.find((r) => r.id === R2)).toMatchObject({ farkli: true, hucre: expect.objectContaining({ etiket: "Beta Ltd", urun: "Saten" }) });
  });

  it("§2 eski fabrika: yeni alanlar yoksa boş hücre, ikinci satır yok, çökme yok", () => {
    const s2 = view.sackDepotView(DEPO)?.sacks.find((c) => c.id === S2);
    expect(s2?.hucre).toMatchObject({ kumas: "", yasGun: "", parti: "", karisik: "", durum: "Sevkiyatta SV-9" });
    expect(s2?.lines).toHaveLength(1);
    expect(s2?.karisik).toBe(false);
  });
});

describe("§3 çuval deposu ekranı", () => {
  it("telefonda kart satırları + karışık rozeti", async () => {
    size(400);
    render(<Depot />);
    await flush();
    expect(screen.getByTestId("cuval-listesi")).toBeTruthy();
    expect(screen.getByTestId(`cuval-${S1}`)).toBeTruthy();
    expect(screen.getByText("Karışık")).toBeTruthy();
    expect(screen.queryByTestId("cuval-tablo")).toBeNull();
  });

  it("geniş ekranda VeriTablosu; satır çuval ayrıntısına gider", async () => {
    size(1024);
    render(<Depot />);
    await flush();
    expect(screen.getByTestId("cuval-tablo")).toBeTruthy();
    expect(screen.getByTestId("cuval-tablo-baslik-yasGun")).toBeTruthy();
    expect(screen.getByText("Cuma tırı (PRT-2611-0007) · ambalaj 3")).toBeTruthy();
    fireEvent.press(screen.getByTestId(`cuval-tablo-satir-${S1}`));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/cuvallar/[id]", params: { id: S1 } });
  });

  it("çuval ayrıntısı geniş ekranda top tablosu, etiket müşterisi sütunu", async () => {
    size(1024);
    mockParams = { id: S1 };
    render(<Detail />);
    await flush();
    expect(screen.getByTestId("cuval-top-tablo")).toBeTruthy();
    expect(screen.getByText("Beta Ltd")).toBeTruthy();
    expect(screen.getByTestId("cuval-ek")).toBeTruthy();
  });
});

describe("§4 sevkiyat çuval dökümü", () => {
  const ICERIK = {
    sevkNo: "SV-1", durum: "DISPATCHED", cikisTarihi: "2026-11-28", olusturulma: "2026-11-27",
    ozet: { cuval: 1, top: 2, metre: "100.000", kg: "20.000", tartiliCuval: 1, iadeTop: 1, iadeMetre: "50.000" },
    cuvallar: [{
      id: S1, cuvalNo: "CV-0001", sira: "1", tur: "SACK", etiket: null, kg: "20.000", top: 2, metre: "100.000", iadeTop: 1, iadeMetre: "50.000",
      toplar: [
        { id: R1, topNo: "T-1", urun: "Tül", renk: null, en: "280", metre: "50.000", iade: false, iadeTarihi: null, yok: false },
        { id: R2, topNo: "T-2", urun: "Tül", renk: null, en: "280", metre: "50.000", iade: true, iadeTarihi: "2026-11-29", yok: false },
      ],
    }],
    cuvalsizToplar: [],
  };
  beforeEach(() => mockApi.record.mockImplementation(async () => ({ id: "x", kayit: ICERIK })));

  it("geniş ekranda çuval tablosu; çuvala dokununca topları tablo, iade satırı BRÜT içerikte", async () => {
    size(1024);
    render(<ShipmentContentSection shipmentId="sv1" />);
    await flush();
    expect(screen.getByTestId("sevk-cuval-tablo")).toBeTruthy();
    expect(screen.queryByTestId("sevk-top-tablo")).toBeNull();
    fireEvent.press(screen.getByTestId(`sevk-cuval-tablo-satir-${S1}`));
    expect(screen.getByTestId("sevk-top-tablo")).toBeTruthy();
    expect(screen.getByTestId(`sevk-top-tablo-satir-${R2}`)).toBeTruthy();
    expect(screen.getByText("İade 29.11.2026")).toBeTruthy();
  });

  it("telefonda açılır çuval satırı (eski görünüm korunur)", async () => {
    size(400);
    render(<ShipmentContentSection shipmentId="sv1" />);
    await flush();
    fireEvent.press(screen.getByTestId(`sevk-cuval-${S1}`));
    expect(screen.getByTestId(`sevk-cuval-toplar-${S1}`)).toBeTruthy();
    expect(screen.getByText("İade")).toBeTruthy();
  });
});
