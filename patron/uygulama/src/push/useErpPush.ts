// ERP telefon push: oturum hazırken kapsam başına bir kez KENDİLİĞİNDEN kayıt (`otomatik-kayit.ts`: izin sorulmamışsa bir
// kez sorar, verilmişse sessiz kaydeder, aynı belirteç 24 saat yeniden gönderilmez) + cihaz belirteci değişince yeniden
// kayıt (izin İSTEMEZ). Çevrimdışıyken yazma yok; hatalar yutulur.
import { useEffect } from "react";
import { useSession } from "../state/session";
import { secretStore } from "../state/store";
import { erpPushAcik, erpPushEtkinlestir, yerelPortlar, type PushPortlari } from "./erp-push";
import { otomatikKayit } from "./otomatik-kayit";

export function useErpPushKaydi(enabled: boolean, portlar: () => PushPortlari = yerelPortlar, nativePush?: boolean, now: () => number = Date.now): void {
  const { yetenek, server, pushCihazci, offline, scope } = useSession();
  const acik = enabled && !offline && server !== null && pushCihazci !== null && erpPushAcik(yetenek.patronPush, nativePush);
  const hesap = scope ?? server;
  useEffect(() => {
    if (!acik || server === null || pushCihazci === null || hesap === null) return;
    const b = { acik: true, adres: server, cihazci: pushCihazci, store: secretStore, portlar };
    void otomatikKayit(hesap, {
      izinOku: () => portlar().izinOku(),
      kaydet: (atla) => erpPushEtkinlestir(b, { iste: true, atla }),
      store: secretStore,
      now,
    });
    return portlar().belirtecDegisince(() => void erpPushEtkinlestir(b, { iste: false }).catch(() => undefined));
  }, [acik, server, pushCihazci, portlar, hesap, now]);
}
