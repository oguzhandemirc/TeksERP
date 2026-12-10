// =============================================================================
// Tambur "tekrar bas" adedi — kullanıcı tercihi hook'u (TEK KAYNAK)
// =============================================================================
// Kaynak: hesaptaki tercih blob'u (`/auth/preferences` → `tambur.reprintCopies`);
// kural `reprintCopies.ts` başlığında.
// ⚠️ queryKey kullanıcı kimliğini taşır: istasyon tableti vardiyada el değiştirir,
// A'nın tercihi hiçbir yarışta B'nin baskısına sızmasın. `['preferences']` önekiyle
// diske yazılır (çevrimdışı açılışta son bilinen tercih geçerli).
// ⚠️ YAZIM = TAZE OKU → BİRLEŞTİR → YAZ: PUT blob'un tamamını değiştirir; bayat
// önbellek üstüne yazmak panelden kaydedilmiş başka tercihi silebilirdi.
// =============================================================================
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';

import { preferencesService } from '../../../services/preferences.service';
import { useAuthStore } from '../../../store/authStore';
import { useSessionStore } from '../../../store/sessionStore';
import { useFeatureFlags } from '../../../hooks/useFeatureFlags';
import {
  effectiveReprintCopies,
  readReprintCopiesPref,
  systemReprintCopies,
  withReprintCopiesPref,
} from './reprintCopies';

export function useTamburReprintCopies() {
  const userId = useAuthStore((s) => s.user?.userId ?? null);
  const flags = useFeatureFlags().data;
  const stationDefault = useSessionStore((s) => s.active?.station?.defaultLabelCopies ?? null);
  const qc = useQueryClient();
  const queryKey = ['preferences', 'user', userId] as const;

  const q = useQuery({
    queryKey,
    queryFn: () => preferencesService.get(),
    enabled: !!userId,
    staleTime: 5 * 60_000,
  });

  const systemCopies = systemReprintCopies(flags?.labelCopiesSource, stationDefault, flags?.labelCopies);
  // Oturum yoksa tercih YOK say (fail-closed = sistem adedi, bugünkü davranış).
  const pref = userId ? readReprintCopiesPref(q.data) : null;
  const effective = effectiveReprintCopies(pref, systemCopies);

  const save = useMutation({
    mutationFn: async (copies: number | null) => {
      const fresh = await preferencesService.get();
      return preferencesService.save(withReprintCopiesPref(fresh, copies));
    },
    onSuccess: (saved) => {
      qc.setQueryData(queryKey, saved);
      // Aynı blob'u okuyan diğer mobil tüketiciler (modül sırası, fason varsayılanı).
      void qc.invalidateQueries({ queryKey: ['preferences'], exact: true });
    },
  });

  return {
    /** Yeniden basımın göndereceği adet — tercih yoksa undefined (parametresiz istek). */
    copies: effective.copies,
    /** Rozette gösterilen adet (tercih ya da sistem adedi). */
    shown: effective.shown,
    source: effective.source,
    systemCopies,
    /** Kaydet; `null` = tercihi kaldır. Kayıt düşerse tercih DEĞİŞMEDİ — sessiz
     *  geçmek operatöre "ayarladım" dedirtip eski adedi bastırırdı. */
    saveCopies: async (copies: number | null): Promise<boolean> => {
      try {
        await save.mutateAsync(copies);
      } catch {
        Toast.show({ type: 'error', text1: 'Adet kaydedilemedi', text2: 'Bağlantını kontrol edip tekrar dene.' });
        return false;
      }
      Toast.show({
        type: 'success',
        text1: copies == null ? `Tekrar basma sistem ayarına döndü (×${systemCopies})` : `Tekrar basma adedi: ${copies}`,
      });
      return true;
    },
    saving: save.isPending,
  };
}
