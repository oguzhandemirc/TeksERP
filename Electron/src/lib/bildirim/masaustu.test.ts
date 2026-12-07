// Masaüstü bildirimi çekirdeği (plan §6.7): ilk okuma taban (fırtına yok) · yeni satır TEK OS bildirimi ·
// aynı satır ikinci kez bildirilmez · pencere öndeyse tost · seçilmemiş tür / ALARM / okunmuş bildirilmez ·
// köprü yok (web) ya da seçim boş → liste hiç çekilmez · rozet zil durumundan (bayrak kapalı → null).
// Baloncuk + ses (2026-12-07): önde → baloncuk (açıkken her tür), arkada → yalnız seçili türde OS; ses `sesliMasaustu` + 3 sn.
// NEGATİF SONDA (2026-12-07, geri alındı): ses koşulundan `sesliMasaustu` kaldırıldı + öndeyken yalnız seçili tür → 3 ❌.
import { describe, expect, it, vi } from "vitest";
import type { BildirimDesktopApi } from "@shared/ipc-contract";
import { bubblesEnabled, createDesktopNotifier, desktopTextOf, NOTICE_SOUND_GAP_MS, pickFreshRows, rozetIstegi } from "./masaustu";
import type { NotificationItem } from "./types";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function item(n: number, over: Partial<NotificationItem> = {}): NotificationItem {
  const an = `2026-10-25T10:00:${String(n).padStart(2, "0")}Z`;
  return {
    id: ID(n), tur: "siparis.patron-siparisi", sinif: "BILDIRIM", altTur: "OLAY", grup: "Sipariş",
    baslik: `Patron siparişi ${n}`, govde: "Ali Tekstil", yol: `/operations/orders?focus=o${n}`, konu: { tip: "order", id: `o${n}` },
    sayac: 1, ilkAn: an, sonAn: an, neden: "IZIN", okunduAn: null, erteleBitis: null, cozulduAn: null, ...over,
  };
}

function kur(sonuc: Awaited<ReturnType<BildirimDesktopApi["notify"]>> = { shown: true }, bridgeVar = true) {
  let satirlar: NotificationItem[] = [];
  const g = { onde: false, saat: 1_000_000 };
  const notify = vi.fn(async (_req: unknown) => sonuc);
  const bridge = bridgeVar ? ({ notify, rozet: vi.fn(), onOpen: vi.fn() } as unknown as BildirimDesktopApi) : null;
  const liste = vi.fn(async (_t: readonly string[] | null) => satirlar);
  const tost = vi.fn();
  const ses = vi.fn();
  const n = createDesktopNotifier({ bridge, liste, tost, ses, onde: () => g.onde, simdi: () => g.saat });
  return { n, notify, liste, tost, ses, g, set: (x: NotificationItem[]) => void (satirlar = x) };
}

describe("createDesktopNotifier", () => {
  it("ilk okuma tabandır; sonra gelen yeni satır tek OS bildirimi, ikinci kez bildirilmez", async () => {
    const k = kur();
    k.n.turleriAyarla(["siparis.patron-siparisi"]);
    k.set([item(1), item(2)]);
    await k.n.kontrol();
    expect(k.notify).not.toHaveBeenCalled();
    k.set([item(3), item(1), item(2)]);
    await k.n.kontrol();
    expect(k.notify).toHaveBeenCalledTimes(1);
    expect(k.notify).toHaveBeenCalledWith({
      kind: "siparis.patron-siparisi", baslik: "Patron siparişi 3", govde: "Ali Tekstil",
      yol: "/operations/orders?focus=o3", klass: "BILDIRIM", bildirimId: ID(3),
    });
    await k.n.kontrol();
    expect(k.notify).toHaveBeenCalledTimes(1);
    expect(k.liste).toHaveBeenLastCalledWith(["siparis.patron-siparisi"]);
  });

  it("aynı partide birden çok yeni satır → en yenisi + 've N yeni bildirim daha'", async () => {
    const k = kur();
    k.n.turleriAyarla(["siparis.patron-siparisi"]);
    await k.n.kontrol();
    k.set([item(4), item(6), item(5)]);
    await k.n.kontrol();
    expect(k.notify).toHaveBeenCalledTimes(1);
    expect(k.notify.mock.calls[0]![0]).toMatchObject({ bildirimId: ID(6), govde: "Ali Tekstil · ve 2 yeni bildirim daha" });
  });

  it("pencere öndeyse (focused) OS bildirimi yok → uygulama içi tost", async () => {
    const k = kur({ shown: false, reason: "focused" });
    k.n.turleriAyarla(["siparis.patron-siparisi"]);
    await k.n.kontrol();
    k.set([item(7)]);
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledWith(expect.objectContaining({ id: ID(7) }), 0);
  });

  it("OS bildirimi çıktıysa tost yok; desteklenmiyorsa da tost yok", async () => {
    for (const r of [{ shown: true } as const, { shown: false, reason: "unsupported" } as const]) {
      const k = kur(r);
      k.n.turleriAyarla(["siparis.patron-siparisi"]);
      await k.n.kontrol();
      k.set([item(8)]);
      await k.n.kontrol();
      expect(k.tost).not.toHaveBeenCalled();
    }
  });

  it("köprü yok (web) ya da seçim boş → liste hiç çekilmez, hata yok", async () => {
    const web = kur({ shown: true }, false);
    web.n.turleriAyarla(["siparis.patron-siparisi"]);
    await web.n.kontrol();
    await web.n.kontrol();
    expect(web.liste).not.toHaveBeenCalled();
    const bos = kur();
    await bos.n.kontrol();
    expect(bos.liste).not.toHaveBeenCalled();
  });

  it("seçim değişince yeni taban: eski okunmamışlar bildirilmez", async () => {
    const k = kur();
    k.n.turleriAyarla(["siparis.patron-siparisi"]);
    await k.n.kontrol();
    k.n.turleriAyarla(["siparis.patron-siparisi", "sistem.yedek-basarisiz"]);
    k.set([item(9, { tur: "sistem.yedek-basarisiz" })]);
    await k.n.kontrol();
    expect(k.notify).not.toHaveBeenCalled();
  });

  it("liste hatası sessizdir ve sonraki zil yeniden dener", async () => {
    const k = kur();
    k.n.turleriAyarla(["siparis.patron-siparisi"]);
    k.liste.mockRejectedValueOnce(new Error("ağ"));
    await expect(k.n.kontrol()).resolves.toBeUndefined();
    await k.n.kontrol();
    expect(k.liste).toHaveBeenCalledTimes(2);
  });
});

describe("baloncuk + ses (2026-12-07)", () => {
  const SIP = "siparis.patron-siparisi";
  const YEDEK = "sistem.yedek-basarisiz";

  it("⭐ baloncuk açık + pencere önde: seçilmemiş tür dahil her yeni satır baloncuk; OS bildirimi yok; liste süzgeçsiz", async () => {
    const k = kur();
    k.g.onde = true;
    k.n.baloncukAyarla(true);
    await k.n.kontrol();
    expect(k.liste).toHaveBeenLastCalledWith(null);
    k.set([item(1, { tur: YEDEK }), item(2)]);
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledTimes(1);
    expect(k.tost).toHaveBeenCalledWith(expect.objectContaining({ id: ID(2) }), 1);
    expect(k.notify).not.toHaveBeenCalled();
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledTimes(1);
  });

  it("⭐ baloncuk açık + pencere arkada: OS bildirimi yalnız masaüstü seçili türde; seçilmemiş tür sessizce görüldü sayılır", async () => {
    const k = kur();
    k.n.turleriAyarla([SIP]);
    k.n.baloncukAyarla(true);
    await k.n.kontrol();
    k.set([item(3, { tur: YEDEK })]);
    await k.n.kontrol();
    expect(k.notify).not.toHaveBeenCalled();
    k.set([item(4), item(3, { tur: YEDEK })]);
    await k.n.kontrol();
    expect(k.notify).toHaveBeenCalledTimes(1);
    expect(k.notify.mock.calls[0]![0]).toMatchObject({ bildirimId: ID(4) });
    expect(k.tost).not.toHaveBeenCalled();
  });

  it("baloncuk kapalı + önde: yalnız masaüstü seçili türde baloncuk (bugünkü tost davranışı)", async () => {
    const k = kur();
    k.g.onde = true;
    k.n.turleriAyarla([SIP]);
    await k.n.kontrol();
    expect(k.liste).toHaveBeenLastCalledWith([SIP]);
    k.set([item(5)]);
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledWith(expect.objectContaining({ id: ID(5) }), 0);
  });
});

describe("bildirim sesi (2026-12-07)", () => {
  const SIP = "siparis.patron-siparisi";

  it("⭐ ses yalnız gösterilen partide `sesliMasaustu` satırı varken; art arda 3 sn içinde ikinci kez çalmaz", async () => {
    const k = kur();
    k.g.onde = true;
    k.n.baloncukAyarla(true);
    await k.n.kontrol();
    k.set([item(6)]);
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledTimes(1);
    expect(k.ses).not.toHaveBeenCalled();
    k.set([item(7, { sesliMasaustu: true })]);
    await k.n.kontrol();
    expect(k.ses).toHaveBeenCalledTimes(1);
    k.g.saat += 1_000;
    k.set([item(8, { sesliMasaustu: true })]);
    await k.n.kontrol();
    expect(k.ses).toHaveBeenCalledTimes(1);
    k.g.saat += NOTICE_SOUND_GAP_MS;
    k.set([item(9, { sesliMasaustu: true })]);
    await k.n.kontrol();
    expect(k.ses).toHaveBeenCalledTimes(2);
  });

  it("OS bildirimi çıkınca da ses (Electron bildirimi sessiz, sesi renderer çalar); ilk okuma sessiz", async () => {
    const k = kur();
    k.n.turleriAyarla([SIP]);
    k.set([item(10, { sesliMasaustu: true })]);
    await k.n.kontrol();
    expect(k.ses).not.toHaveBeenCalled();
    k.set([item(11, { sesliMasaustu: true })]);
    await k.n.kontrol();
    expect(k.notify).toHaveBeenCalledTimes(1);
    expect(k.ses).toHaveBeenCalledTimes(1);
  });

  it("baloncuk tercihi değişince yeni taban; web (köprü yok) + baloncuk açık → önde baloncuk", async () => {
    const k = kur({ shown: true }, false);
    k.g.onde = true;
    k.n.baloncukAyarla(true);
    k.set([item(12)]);
    await k.n.kontrol();
    expect(k.tost).not.toHaveBeenCalled();
    k.set([item(13), item(12)]);
    await k.n.kontrol();
    expect(k.tost).toHaveBeenCalledWith(expect.objectContaining({ id: ID(13) }), 0);
  });

  it("bubblesEnabled: kayıt yoksa açık, yalnız false kapatır", () => {
    expect(bubblesEnabled(undefined)).toBe(true);
    expect(bubblesEnabled({})).toBe(true);
    expect(bubblesEnabled({ baloncuk: false })).toBe(false);
  });
});

describe("pickFreshRows", () => {
  it("okunmuş, ALARM, seçilmemiş tür, görülmüş ve dış adresli satır elenir", () => {
    const secili = new Set(["siparis.patron-siparisi", "dokuma.tezgah-alarmi"]);
    const rows = [
      item(1, { okunduAn: "2026-10-25T10:00:00Z" }),
      item(2, { sinif: "ALARM", tur: "dokuma.tezgah-alarmi" }),
      item(3, { tur: "sistem.yedek-basarisiz" }),
      item(4),
      item(5, { yol: "https://kotu.example/x" }),
      item(6),
    ];
    expect(pickFreshRows(rows, new Set([ID(6)]), secili).map((b) => b.id)).toEqual([ID(4)]);
  });
});

describe("rozetIstegi + desktopTextOf", () => {
  const s = { hazir: true, destek: true, enabled: true, okunmamis: 12, alarmAcik: 1 };
  it("zil çizilmiyorsa (bayrak kapalı / eski backend / ilk özet yok) rozet isteği yok", () => {
    expect(rozetIstegi({ ...s, enabled: false })).toBeNull();
    expect(rozetIstegi({ ...s, destek: false })).toBeNull();
    expect(rozetIstegi({ ...s, hazir: false })).toBeNull();
  });
  it("sayı zil rozetinin sayısı; açık alarm → alarm:true", () => {
    expect(rozetIstegi(s)).toEqual({ okunmamis: 12, alarm: true });
    expect(rozetIstegi({ ...s, okunmamis: 0, alarmAcik: 0 })).toEqual({ okunmamis: 0, alarm: false });
  });
  it("boş gövde alanı yollanmaz", () => {
    expect(desktopTextOf(item(1, { govde: "" }), 0)).toEqual({ baslik: "Patron siparişi 1" });
  });
});
