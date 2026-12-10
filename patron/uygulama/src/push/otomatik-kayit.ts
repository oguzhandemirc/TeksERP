// Telefonu bildirim için KENDİLİĞİNDEN kaydet (2026-12-07; saha: kayıt yalnız ayar ekranından yapıldığı için bildirimler
// "cihaz yok" diye atlanıyordu). Oturum hazırken (açılış ve girişten hemen sonra) oturum kapsamı başına bir kez koşar:
//   · izin SORULMAMIŞ → bir kez sistem izin penceresi → verilirse kayıt; "soruldu" yerelde işaretlenir (bir daha sorulmaz).
//   · izin VERİLMİŞ   → belirteç sessizce alınıp kaydedilir; aynı belirteç + aynı hesap 24 saat içinde yeniden gönderilmez
//     (bulut ve fabrika ucu idempotent upsert; 24 saat yalnız gereksiz isteği keser).
//   · izin REDDEDİLMİŞ / desteklenmiyor / web / derleme kapısı kapalı → hiçbir şey (ayar ekranındaki düğme yine çalışır).
// Her hata yutulur. Kayıt yolu tek: ERP kipi `erpPushEtkinlestir` (`useErpPush.ts`), bulut kipi `bulutCihazKaydet`.
import { useEffect } from "react";
import { Platform } from "react-native";
import type { Api } from "../api/endpoints";
import type { KeyValue } from "../state/browser-store";
import { useSession } from "../state/session";
import { bulutPushHatirlaGizli } from "./bulut-push";
import { readPermission, type PermissionState } from "./permission";
import { registerThisDevice, type RegisterOutcome, type SkipToken } from "./register";
import { NATIVE_PUSH_ETKIN } from "./support";

/** Gizli depoda: son kendiliğinden kaydın hesabı + belirteci + anı (belirteç ham olduğu için düz depoya yazılmaz). */
export const SON_KAYIT_ANAHTARI = "patron.bildirim.sonKayit";
export const IZIN_SORULDU_ANAHTARI = "patron.bildirim.izinSoruldu";
export const YENIDEN_KAYIT_MS = 24 * 60 * 60_000;

export type OtomatikKayitSonucu = "SORULMAZ" | "DEGISMEDI" | "KAYITLI" | "KAYITSIZ" | "HATA";

export interface OtomatikKayitBag {
  izinOku(): Promise<PermissionState>;
  /** Kayıt; `atla` belirteç alındıktan sonra, ağdan ÖNCE çağrılır. */
  kaydet(atla: SkipToken): Promise<{ readonly kind: string }>;
  readonly store: Pick<KeyValue, "get" | "set">;
  now(): number;
}

interface SonKayit {
  hesap: string;
  belirtec: string;
  zaman: number;
}

function sonKayitOku(raw: string | null): SonKayit | null {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<SonKayit>) : null;
    return v && typeof v.hesap === "string" && typeof v.belirtec === "string" && typeof v.zaman === "number" ? (v as SonKayit) : null;
  } catch {
    return null;
  }
}

/** Saf akış: `hesap` = oturum kapsamı (tesis/sunucu + hesap). */
export async function otomatikKayit(hesap: string, d: OtomatikKayitBag): Promise<OtomatikKayitSonucu> {
  try {
    const izin = await d.izinOku();
    if (izin === "REDDEDILDI" || izin === "DESTEKLENMIYOR") return "SORULMAZ";
    if (izin === "SORULMADI") {
      if ((await d.store.get(IZIN_SORULDU_ANAHTARI)) === "1") return "SORULMAZ";
      await d.store.set(IZIN_SORULDU_ANAHTARI, "1");
    }
    const son = sonKayitOku(await d.store.get(SON_KAYIT_ANAHTARI));
    const simdi = d.now();
    const gorulen: { v: string | null } = { v: null };
    const r = await d.kaydet((belirtec) => {
      gorulen.v = belirtec;
      return son !== null && son.hesap === hesap && son.belirtec === belirtec && simdi - son.zaman < YENIDEN_KAYIT_MS;
    });
    if (r.kind === "DEGISMEDI") return "DEGISMEDI";
    if (r.kind !== "KAYITLI") return "KAYITSIZ";
    if (gorulen.v) await d.store.set(SON_KAYIT_ANAHTARI, JSON.stringify({ hesap, belirtec: gorulen.v, zaman: simdi } satisfies SonKayit));
    return "KAYITLI";
  } catch {
    return "HATA";
  }
}

/** Gizli depo çağrı anında alınır: modül yüklenirken yerel depo modülü istenmesin. */
export const otomatikKayitDeposu = (): KeyValue => (require("../state/store") as typeof import("../state/store")).secretStore;

/** Bulut kipi cihaz kaydı — ayar ekranındaki düğme (atla yok) ve kendiliğinden kayıt (atla var) aynı yol. */
export function bulutCihazKaydet(api: Api, vapidKey: string | null, atla?: SkipToken, nativePush: boolean = NATIVE_PUSH_ETKIN): Promise<RegisterOutcome> {
  return registerThisDevice(api, vapidKey, nativePush, bulutPushHatirlaGizli, atla);
}

/** Bulut kipi: oturum hazırken kapsam başına bir kez (ERP kipi `useErpPushKaydi`te). Web'de ve kapı kapalıyken hiçbir şey. */
export function useBulutOtomatikKayit(enabled: boolean, nativePush: boolean = NATIVE_PUSH_ETKIN, os: string = Platform.OS): void {
  const { api, server, scope, offline } = useSession();
  const acik = enabled && !offline && server === null && scope !== null && nativePush && os !== "web";
  useEffect(() => {
    if (!acik || scope === null) return;
    void otomatikKayit(scope, {
      izinOku: () => readPermission(os, nativePush),
      kaydet: (atla) => bulutCihazKaydet(api, null, atla, nativePush),
      store: otomatikKayitDeposu(),
      now: () => Date.now(),
    });
  }, [acik, scope, api, nativePush, os]);
}
