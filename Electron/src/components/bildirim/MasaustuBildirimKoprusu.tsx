// =============================================================================
// MASAÜSTÜ KÖPRÜSÜ — zil (tek kaynak) → baloncuk (sonner) / OS bildirimi + ses + görev çubuğu rozeti (plan §6.7)
// =============================================================================
// DOM üretmez. Köprü yoksa (web paneli) IPC'ye hiç dokunmaz, yalnız baloncuk; bayrak kapalıysa hiçbir şey. Rozet
// sayısı zil rozetinin sayısıdır (`/ozet.okunmamis`); baloncuk kapalı ve seçili tür yoksa liste çekilmez.
// =============================================================================
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { isAppPath, type BildirimRozetRequest } from "@shared/bildirim-notify";
import type { BildirimDesktopApi } from "@shared/ipc-contract";
import { bildirimService } from "@/services/bildirimService";
import { useOptionalPreferences } from "@/providers/PreferencesProvider";
import { useTabsStore } from "@/store/tabs";
import { bellClient, useNotificationCatalog, useNotificationInboxFlag } from "@/lib/bildirim/hooks";
import { desktopKinds } from "@/lib/bildirim/masaustu-tercih";
import { BUBBLE_LIFETIME_MS, bildirimBridge, bubblesEnabled, createDesktopNotifier, DESKTOP_SCAN_LIMIT, rozetIstegi } from "@/lib/bildirim/masaustu";
import { playNoticeTone } from "@/pages/Operations/LoomAlarms/alarm-sound";

const BOS: readonly string[] = [];

export function MasaustuBildirimKoprusu() {
  const bridge = useMemo(() => bildirimBridge(), []);
  const { acik } = useNotificationInboxFlag();
  const prefsBildirim = useOptionalPreferences()?.prefs.bildirim;
  const legacy = prefsBildirim?.masaustuTurler;
  const baloncuk = bubblesEnabled(prefsBildirim);
  // Seçim sunucu hücresinden (MASAUSTU ACIK) ∪ N3 anahtarı (bir sürüm); kimlik anahtarla sabit tutulur.
  const katalog = useNotificationCatalog(!!bridge && acik);
  const turlerKey = desktopKinds(katalog.data?.hucreler, legacy).join(",");
  const turler = useMemo(() => (turlerKey ? turlerKey.split(",") : BOS), [turlerKey]);
  const zil = useSyncExternalStore(bellClient.dinle, bellClient.durum, bellClient.durum);
  const navigateActive = useTabsStore((s) => s.navigateActive);
  const navRef = useRef(navigateActive);
  navRef.current = navigateActive;

  const ac = useMemo(
    () => (id: string, yol: string) => {
      if (!isAppPath(yol)) return;
      navRef.current(yol);
      void bildirimService.okundu(id).then(() => bellClient.tazele()).catch(() => undefined);
    },
    [],
  );

  const notifier = useMemo(
    () =>
      createDesktopNotifier({
        bridge,
        liste: async (t) =>
          (await bildirimService.liste({ sekme: "okunmamis", ...(t ? { turler: t } : {}), limit: DESKTOP_SCAN_LIMIT })).items,
        tost: (top, extra) =>
          toast(top.baslik, {
            id: `bildirim-${top.id}`,
            duration: BUBBLE_LIFETIME_MS,
            closeButton: true,
            description: extra > 0 ? `${top.govde} · ve ${extra} yeni bildirim daha` : top.govde,
            action: { label: "Aç", onClick: () => ac(top.id, top.yol) },
          }),
        ses: () => void playNoticeTone(),
      }),
    [bridge, ac],
  );

  // Baloncuk web panelinde de çalışır; OS bildirimi ve rozet yalnız köprüyle.
  const etkin = !!bridge && acik;
  useEffect(() => {
    if (!acik || (turler.length === 0 && !baloncuk) || (!bridge && !baloncuk)) return;
    notifier.turleriAyarla(turler);
    notifier.baloncukAyarla(baloncuk);
    void notifier.kontrol();
    const birak = bellClient.abone();
    const olayBirak = bellClient.olayDinle((o) => {
      if (o !== "alarm") void notifier.kontrol();
    });
    return () => {
      olayBirak();
      birak();
      // Yeniden açılınca kapalıyken biriken okunmamışlar bildirilmesin: taban yeniden kurulur.
      notifier.turleriAyarla(BOS);
      notifier.baloncukAyarla(false);
    };
  }, [acik, bridge, baloncuk, turler, notifier]);
  useEffect(() => () => notifier.sifirla(), [notifier]);

  useEffect(() => {
    if (!bridge) return;
    return bridge.onOpen((e) => ac(e.bildirimId, e.yol));
  }, [bridge, ac]);

  useTaskbarBadge(bridge, etkin ? rozetIstegi(zil) : null);
  return null;
}

/** Rozet aynası: yalnız değişince yollanır; kapanışta (çıkış / bayrak kapandı) önceki rozet temizlenir. */
function useTaskbarBadge(bridge: BildirimDesktopApi | null, istek: BildirimRozetRequest | null): void {
  const anahtar = istek ? `${istek.okunmamis}|${istek.alarm}` : "";
  const sonRef = useRef("");
  useEffect(() => {
    if (!bridge) return;
    if (istek && anahtar !== sonRef.current) {
      sonRef.current = anahtar;
      void bridge.rozet(istek).catch(() => undefined);
    } else if (!istek && sonRef.current) {
      sonRef.current = "";
      void bridge.rozet({ okunmamis: 0, alarm: false }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `istek` anahtarla temsil edilir
  }, [bridge, anahtar]);
  useEffect(
    () => () => {
      if (bridge && sonRef.current) void bridge.rozet({ okunmamis: 0, alarm: false }).catch(() => undefined);
    },
    [bridge],
  );
}
