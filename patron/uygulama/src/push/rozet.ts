// Uygulama simgesi rozeti = fabrika gelen kutusunun okunmamış sayısı (2026-12-07, Adnan F4 uyarlaması). Kaynak tek:
// ERP `GET /bildirim/ozet` — hangi ekran çekerse çeksin (`badgedNotifier` sarmalı) sayı simgeye yazılır; okundu
// işlemi etiketi geçersizleyip özeti yeniden çektirir. Çıkışta 0. Bulut kipinde sayı yok → rozete dokunulmaz.
// Web'de ve native push kapısı kapalıyken hiçbir şey yapmaz; hata yutulur (rozet uygulamayı asla bozmaz).
import { Platform } from "react-native";
import type { Bildirimci, BildirimOzeti } from "../api/bildirim";
import { NATIVE_PUSH_ETKIN } from "./support";

export interface BadgeGate {
  readonly os?: string;
  readonly nativePush?: boolean;
}

/** Özetten rozet sayısı: kapalı gelen kutusu / bilinmeyen sayı → 0. */
export function badgeCountOf(o: Pick<BildirimOzeti, "enabled" | "okunmamis"> | null): number {
  const n = o?.enabled ? o.okunmamis : 0;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function writeIconBadge(n: number, g: BadgeGate = {}): void {
  if ((g.os ?? Platform.OS) === "web" || !(g.nativePush ?? NATIVE_PUSH_ETKIN)) return;
  try {
    void (require("./rozet-native") as typeof import("./rozet-native")).setIconBadge(n).catch(() => undefined);
  } catch {
    // Native modül yok: sessiz geç.
  }
}

/** ERP bildirimcisinin `ozet`ini sarar: başarılı her özet rozeti yazar (hata rozeti değiştirmez). */
export function badgedNotifier(b: Bildirimci, write: (n: number) => void = writeIconBadge): Bildirimci {
  return {
    ...b,
    ozet: async () => {
      const o = await b.ozet();
      write(badgeCountOf(o));
      return o;
    },
  };
}
