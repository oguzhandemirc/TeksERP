// Bu cihazı bildirim için kaydet — izin isteme + belirteç + `POST /cihazlar`. Platform ayrımı burada:
//   · iOS/Android: yalnız `NATIVE_PUSH` açıkken `register-native.ts` (expo-notifications izni → Expo push belirteci);
//     kapalıyken izin istenmez, native modüle dokunulmaz, ağ çağrısı yapılmaz.
//   · Web: service worker (`/bildirim-sw.js`) + Push API aboneliği (VAPID açık anahtarı sunucudan) → platform web.
// İzin reddi/desteklenmeyen ortam HATA değil DURUMdur (ekran açıklar); ağ/sunucu hatası olduğu gibi yükselir.
import { Platform } from "react-native";
import type { Api } from "../api/endpoints";
import { base64UrlToBytes } from "../lib/notification-form";
import { NATIVE_PUSH_ETKIN, NATIVE_PUSH_SOON } from "./support";

// `DEGISMEDI` yalnız `atla` verilip belirteç için doğru dönünce çıkar (ağa gidilmez; kendiliğinden kayıt —
// `otomatik-kayit.ts`). Ekrandaki düğme `atla` vermez, hep kaydeder.
export type RegisterOutcome =
  | { readonly kind: "KAYITLI"; readonly deviceId: string }
  | { readonly kind: "DEGISMEDI" }
  | { readonly kind: "IZIN_YOK" | "DESTEKLENMIYOR" | "YAPILANDIRMA_EKSIK"; readonly message: string };

/** Kendiliğinden kayıtta "bu belirteç bu hesapla yakın zamanda kaydedildi mi" yüklemi. */
export type SkipToken = (belirtec: string) => boolean;

const SW_PATH = "/bildirim-sw.js";

/** Kayıt başarılıysa belirteç çıkışta bırakılmak üzere hatırlanır (`bulut-push.ts`). */
export type BelirtecHatirla = (belirtec: string) => Promise<void>;

async function registerWeb(api: Api, vapidKey: string | null, hatirla?: BelirtecHatirla): Promise<RegisterOutcome> {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav?.serviceWorker || !("PushManager" in globalThis) || !("Notification" in globalThis)) {
    return { kind: "DESTEKLENMIYOR", message: "Bu tarayıcı bildirim desteklemiyor (iPhone'da 16.4+ ve ana ekrana eklenmiş olmalı)" };
  }
  if (!vapidKey) return { kind: "YAPILANDIRMA_EKSIK", message: "Sunucuda web bildirimi yapılandırılmamış" };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { kind: "IZIN_YOK", message: "Tarayıcı bildirim izni verilmedi" };
  const reg = await nav.serviceWorker.register(SW_PATH);
  const existing = await reg.pushManager.getSubscription();
  const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(vapidKey) as BufferSource }));
  const belirtec = JSON.stringify(sub.toJSON());
  const device = await api.deviceRegister({ platform: "web", belirtec, ad: "Tarayıcı" });
  await hatirla?.(belirtec);
  return { kind: "KAYITLI", deviceId: device.id };
}

export function registerThisDevice(api: Api, vapidKey: string | null, nativePush: boolean = NATIVE_PUSH_ETKIN, hatirla?: BelirtecHatirla, atla?: SkipToken): Promise<RegisterOutcome> {
  if (Platform.OS === "web") return registerWeb(api, vapidKey, hatirla);
  if (!nativePush) return Promise.resolve({ kind: "DESTEKLENMIYOR", message: NATIVE_PUSH_SOON });
  const native = (require("./register-native") as typeof import("./register-native")).registerNative;
  return atla ? native(api, hatirla, atla) : native(api, hatirla);
}
