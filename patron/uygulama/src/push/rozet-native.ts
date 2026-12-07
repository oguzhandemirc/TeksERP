// Uygulama simgesi rozeti (expo-notifications). Yalnız etkin native push kapısıyla `rozet.ts`ten `require` edilir.
// iOS'ta sayı simgeye yazılır; Android'de başlatıcı rozet izinleri bilerek ENGELLİ (`app.config.js` ROZET_IZINLERI) —
// çağrı orada etkisizdir (Android kendi bildirim noktasını gösterir).
import * as Notifications from "expo-notifications";

export function setIconBadge(n: number): Promise<boolean> {
  return Notifications.setBadgeCountAsync(n);
}
