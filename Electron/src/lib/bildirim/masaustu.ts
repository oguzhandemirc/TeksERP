// =============================================================================
// MASAÜSTÜ BİLDİRİMİ — zil olayından yeni satır tespiti + baloncuk/OS bildirimi + ses + rozet aynası (saf çekirdek)
// =============================================================================
// Yalnız BİLDİRİM sınıfı; tezgah alarmı kendi kanalından bildirir. İlk okuma "taban"dır (açılışta birikmiş
// okunmamışlar fırtına yapmaz); aynı satır ikinci kez gösterilmez (bellek-içi görülen kümesi).
// Yer kararı: pencere ÖNDE → uygulama içi baloncuk (baloncuk tercihi açıksa her yeni satır, kapalıysa yalnız
// masaüstü seçili türler); ARKADA → OS bildirimi, yalnız masaüstü seçili türlerde ve yalnız köprü varken (web yok).
// Ses: gösterilen partide sunucunun `sesliMasaustu` dediği satır varsa tek ton, art arda en az `NOTICE_SOUND_GAP_MS`.
// =============================================================================
import { isAppPath, type BildirimRozetRequest } from "@shared/bildirim-notify";
import type { BildirimDesktopApi } from "@shared/ipc-contract";
import type { BellState } from "./zil-istemcisi";
import type { NotificationItem } from "./types";

/** Tek seferde çekilen okunmamış satır sayısı (yeni satır tespiti için yeter; fazlası tek bildirimde sayılır). */
export const DESKTOP_SCAN_LIMIT = 20;
/** İki bildirim sesi arasındaki en kısa aralık; içinde gelen yeni parti sessiz kalır (baloncuk yine çıkar). */
export const NOTICE_SOUND_GAP_MS = 3_000;
/** Baloncuğun ekranda kalma süresi. */
export const BUBBLE_LIFETIME_MS = 8_000;

/** Baloncuk tercihi: kayıt yoksa AÇIK (yeni görsel ek); yalnız açıkça `false` kapatır. */
export function bubblesEnabled(pref: { baloncuk?: boolean } | undefined): boolean {
  return pref?.baloncuk !== false;
}

/** Electron köprüsü; web panelinde/testte null → OS bildirimi ve rozet yok (baloncuk yine çalışır). */
export function bildirimBridge(): BildirimDesktopApi | null {
  return typeof window !== "undefined" ? (window.api?.bildirim ?? null) : null;
}

/** Pencere önde mi: görünür VE odakta (arkada / simge durumunda false). */
export function isForeground(doc: Pick<Document, "visibilityState" | "hasFocus"> | undefined = typeof document !== "undefined" ? document : undefined): boolean {
  return !!doc && doc.visibilityState === "visible" && doc.hasFocus();
}

/** Yeni satırlar: okunmamış, BİLDİRİM sınıfı, (küme verilmişse) seçili tür, görülmemiş; en yeni önce. */
export function pickFreshRows(
  items: readonly NotificationItem[],
  seen: ReadonlySet<string>,
  secili: ReadonlySet<string> | null,
): NotificationItem[] {
  return items
    .filter((b) => !b.okunduAn && b.sinif === "BILDIRIM" && (secili === null || secili.has(b.tur)) && !seen.has(b.id) && isAppPath(b.yol))
    .sort((a, b) => (a.sonAn < b.sonAn ? 1 : a.sonAn > b.sonAn ? -1 : 0));
}

/** Bir parti yeni satır için TEK bildirim metni (en yeni + "ve N bildirim daha"). */
export function desktopTextOf(top: NotificationItem, extra: number): { baslik: string; govde?: string } {
  const title = top.baslik.slice(0, 120);
  const more = extra > 0 ? `ve ${extra} yeni bildirim daha` : "";
  const body = [top.govde, more].filter(Boolean).join(" · ").slice(0, 300);
  return body ? { baslik: title, govde: body } : { baslik: title };
}

export interface DesktopNotifierDeps {
  bridge: BildirimDesktopApi | null;
  /** `null` = bütün türler (baloncuk açık), değilse yalnız verilen türler. */
  liste: (turler: readonly string[] | null) => Promise<NotificationItem[]>;
  /** Uygulama içi baloncuk (parti başına bir tane: en yeni + kalan sayısı). */
  tost: (top: NotificationItem, extra: number) => void;
  onde?: () => boolean;
  ses?: () => void;
  simdi?: () => number;
}

export interface DesktopNotifier {
  /** Masaüstü seçili türleri günceller; küme değişirse yeni tabanla başlar (eski okunmamışlar bildirilmez). */
  turleriAyarla(turler: readonly string[]): void;
  /** Baloncuk tercihi; değişirse yeni tabanla başlar. */
  baloncukAyarla(acik: boolean): void;
  /** Zil "degisti"/"tam" dedi ya da ilk açılış: yeni satırları bul, göster. */
  kontrol(): Promise<void>;
  /** Kullanıcı değişti / çıkış: küme ve taban sıfırlanır. */
  sifirla(): void;
}

export function createDesktopNotifier(dep: DesktopNotifierDeps): DesktopNotifier {
  const seen = new Set<string>();
  const onde = dep.onde ?? (() => isForeground());
  const simdi = dep.simdi ?? Date.now;
  let secili = new Set<string>();
  let baloncuk = false;
  let taban = false;
  let sonSes: number | null = null;
  let kosuyor = false;
  let tekrar = false;

  const sesCal = (shown: readonly NotificationItem[]) => {
    if (!dep.ses || !shown.some((b) => b.sesliMasaustu === true)) return;
    const t = simdi();
    if (sonSes !== null && t - sonSes < NOTICE_SOUND_GAP_MS) return;
    sonSes = t;
    dep.ses();
  };
  const goster = (rows: readonly NotificationItem[]) => {
    const top = rows[0];
    if (!top) return;
    dep.tost(top, rows.length - 1);
    sesCal(rows);
  };

  const tur = async (): Promise<void> => {
    // Köprü yoksa (web) masaüstü seçimi etkisiz: OS bildirimi çıkamaz, eski davranışta tost da yoktu.
    const masaustu = dep.bridge ? secili : new Set<string>();
    if (masaustu.size === 0 && !baloncuk) return;
    const items = await dep.liste(baloncuk ? null : [...masaustu].sort());
    if (!taban) {
      items.forEach((b) => seen.add(b.id));
      taban = true;
      return;
    }
    const fresh = pickFreshRows(items, seen, baloncuk ? null : masaustu);
    fresh.forEach((b) => seen.add(b.id));
    const desk = fresh.filter((b) => masaustu.has(b.tur));
    if (onde()) {
      goster(baloncuk ? fresh : desk);
      return;
    }
    const top = desk[0];
    if (!top || !dep.bridge) return;
    const res = await dep.bridge.notify({ kind: top.tur, ...desktopTextOf(top, desk.length - 1), yol: top.yol, klass: "BILDIRIM", bildirimId: top.id });
    if (res.shown) sesCal(desk);
    else if (res.reason === "focused") goster(baloncuk ? fresh : desk);
  };

  // Ardışık zil olayları tek koşuya katlanır; koşu sürerken gelen olay bir tur daha ister.
  const runCheck = async (): Promise<void> => {
    if (kosuyor) {
      tekrar = true;
      return;
    }
    kosuyor = true;
    try {
      do {
        tekrar = false;
        await tur().catch(() => undefined);
      } while (tekrar);
    } finally {
      kosuyor = false;
    }
  };

  return {
    turleriAyarla(turler) {
      const yeni = new Set(turler);
      if (yeni.size === secili.size && [...yeni].every((t) => secili.has(t))) return;
      secili = yeni;
      taban = false;
    },
    baloncukAyarla(acik) {
      if (acik === baloncuk) return;
      baloncuk = acik;
      taban = false;
    },
    kontrol: runCheck,
    sifirla() {
      seen.clear();
      taban = false;
    },
  };
}

/** Zil durumundan rozet isteği: zil çizilmiyorsa (bayrak kapalı / eski backend) null → IPC yok. */
export function rozetIstegi(s: Pick<BellState, "hazir" | "destek" | "enabled" | "okunmamis" | "alarmAcik">): BildirimRozetRequest | null {
  if (!s.hazir || !s.destek || !s.enabled) return null;
  return { okunmamis: Math.max(0, s.okunmamis), alarm: s.alarmAcik > 0 };
}
