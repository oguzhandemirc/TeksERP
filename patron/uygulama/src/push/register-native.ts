// Telefon (iOS/Android) bildirim kaydı: izin → Expo push belirteci → `POST /cihazlar`. Yalnız `NATIVE_PUSH` açıkken
// `register.ts`ten `require` edilir; modül yüklenince expo-notifications native modülü istenir.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Api } from "../api/endpoints";
import type { BelirtecHatirla, RegisterOutcome, SkipToken } from "./register";
import { kanallariKur } from "./kanallar-native";
import { VARSAYILAN_SES } from "./sesler";

export async function registerNative(api: Api, hatirla?: BelirtecHatirla, atla?: SkipToken): Promise<RegisterOutcome> {
  if (!Device.isDevice) return { kind: "DESTEKLENMIYOR", message: "Bildirim yalnız gerçek cihazda alınabilir (öykünücü değil)" };
  // Android 13+: POST_NOTIFICATIONS çalışma zamanı istemi ancak bir kanal VARKEN çıkar → kanal izinden ÖNCE kurulur.
  // Bulut kipinde ses seçimi yok: varsayılan TeksERP kanalları (bulut iletisi aynı kimliği yollar), eski `varsayilan` silinir.
  await kanallariKur(VARSAYILAN_SES);
  const current = await Notifications.getPermissionsAsync();
  const status = current.granted ? current.status : (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return { kind: "IZIN_YOK", message: "Bildirim izni verilmedi; telefon ayarlarından açabilirsiniz" };
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { kind: "YAPILANDIRMA_EKSIK", message: "Uygulama derlemesinde bildirim proje kimliği yok" };
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  if (atla?.(token)) return { kind: "DEGISMEDI" };
  const platform = Platform.OS === "ios" ? "ios" : "android";
  const device = await api.deviceRegister({ platform, belirtec: token, ...(Device.deviceName ? { ad: Device.deviceName.slice(0, 120) } : {}) });
  await hatirla?.(token);
  return { kind: "KAYITLI", deviceId: device.id };
}

/** İzin durumunu OKUR, istemez (Bildirim Ayarları ekranı açılışı). */
export async function nativePermission(): Promise<"VERILDI" | "REDDEDILDI" | "SORULMADI"> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return "VERILDI";
  return p.status === "denied" && !p.canAskAgain ? "REDDEDILDI" : "SORULMADI";
}
