import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { destinationLockQueryKey, invalidateAfterShipment, resolveDestination } from './destinationDefault';
import { DestinationLockRow } from './DestinationLockRow';
import { PackingGroupChips } from './PackingGroupChips';
import { reconcileSelection, sacksInSelection, selectionName, shipButtonLabel, type PackingGroupSelection } from './packingGroupSelection';
import {
  Surface,
  Text,
  Button,
  TextInput,
  ActivityIndicator,
  IconButton,
  Icon,
  TouchableRipple,
} from 'react-native-paper';
import AppModal from '../../../components/AppModal';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import ScreenChrome from '../../../components/ScreenChrome';
import RefreshButton from '../../../components/RefreshButton';
import { useManualRefresh } from '../../../hooks/useManualRefresh';
import { BarcodeScannerModal } from '../../../components/BarcodeScannerModal';
import { useHardwareScanMode } from '../../../hooks/useScanMethod';
import HardwareTriggerHint from '../../../components/HardwareTriggerHint';
import RollPickerModal from '../../../components/RollPickerModal';
import { KartelaStockPickerModal } from './KartelaStockPickerModal';
import { AnimatedEntrance, MarqueeText } from '../../../components/motion';
import { colors, palette, spacing, radius, shadow, typography } from '../../../theme';
import {
  packingService,
  type PoolSack,
  type KartelaStockGroup,
  type ShipmentDestination,
} from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { signalScan } from '../../../services/scanFeedback';
import { useAttemptToken } from '../../../offline/attemptToken';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useSackWeigh } from '../../../hooks/useSackWeigh';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import SackNoteSheet from './SackNoteSheet';
import SackManualWeightSheet from './SackManualWeightSheet';
import { SackLabelPrinter, type SackLabelJob } from '../../../components/labels/SackLabelPrinter';
import {
  useShipmentConfirmationEnabled,
  useShipmentLooseLoadEnabled,
  useShippingManualWeightRestrictedEnabled,
  useShippingWeighRequiredEnabled,
  usePackingGroupsEnabled,
  FLAGS_KEY,
} from '../../../hooks/useFeatureFlags';
import { usePermissions } from '../../../hooks/usePermission';
import type { MainStackParamList } from '../../../navigation/types';
import { foldSearchText } from '../../../utils/searchFold';
import { useScanClassifier } from '../../../hooks/useScanSeries';
import { resolvePoolScan } from './resolvePoolScan';
import { showScreenError } from '../../../lib/screenToast';
import { formatFactory } from '../../../lib/factory-time';
import TruncatedText from '../../../components/TruncatedText';
import { useAmbiguousScanPicker } from '../../../components/customerCode/CustomerCodeCandidateModal';
import { CariHoldBlockedScreen, openCariHoldBlock, type CariHoldBlock } from '../Sevkiyat/CariHold';
import { ShipConfirmSheet } from './OrderPick';

// =============================================================================
// Paketleme — ÇUVAL DEPO akış (MÜŞTERİ-BAZLI). Param: { customerId, branchId? }.
// Ekran müşterinin havuz çuvallarını (/pool/sacks) canlı listeler:
//   Çuval aç → topları çuvala okut → tart + KOD (çuval depoda hazır kalır).
// Mühür yok — havuzdaki her çuval düzenlenebilir. "Hemen Sevk Et": bu müşterinin
// dolu çuvallarından SİPARİŞSİZ sevkiyat kurar; sevk onayı KAPALIYSA backend
// doğrudan sevk eder, AÇIKSA PLANNED bırakır (çıkış Sevk Çıkışı'ndan). Sipariş
// eşleştirme/karşılama backend'de (Sevk Çıkışı).
// PAKETLEME GRUBU (`packingGroupsEnabled`): grup seçiliyse liste VE sevk kümesi
// yalnız o grubun çuvalları (`sacksInSelection`, tek yüklem); seçim yoksa ya da
// bayrak kapalıysa havuzun tamamı = bugünkü davranış. Tablet grup kurmaz, seçer.
// =============================================================================

const kgText = (kg: number | null) => (kg != null ? `${kg.toLocaleString('tr-TR')} kg` : 'tartılmadı');
// Tartı zamanı — yalnız saat:dakika (tarih kartta gürültü; çuval aynı gün tartılır).
const hhmm = (iso: string) => formatFactory(iso, 'HH:mm', '');
// Metraj — GERÇEK değeri göster (44,5 → "44,5"). tr-TR ondalık = virgül.
const mText = (m: number) => m.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

const sackCode = (sk: PoolSack) => sk.sackNo;

export default function PaketlemeScreen() {
  // Portrait kilidi yalnızca telefonda — tablette yatay kalsın.
  usePortraitLock(useDeviceType() === 'phone');
  const qc = useQueryClient();
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const route = useRoute<RouteProp<MainStackParamList, 'Paketleme'>>();
  const customerId = route.params.customerId;
  const branchId = route.params.branchId ?? null;

  // Sevk yönü cariden/şubeden KİLİTLİ gelir (sunucudan okunur); yalnız zincir boşken
  // operatör bir kez seçer ve seçim sevkiyatla karta yazılır.
  const [picked, setPicked] = useState<ShipmentDestination | null>(null);
  const lockQ = useQuery({
    queryKey: destinationLockQueryKey(customerId, branchId),
    queryFn: () => packingService.getDestinationLock(customerId, branchId),
    staleTime: 10_000,
  });
  const { destination, chosen, needsPick } = resolveDestination({ lock: lockQ.data, picked });

  const [scanOpen, setScanOpen] = useState(false);
  // El terminali: OKUT görünürken (yükleme bitti) ekran tuş okumasını doğrudan dinler.
  const hardware = useHardwareScanMode();
  const [listOpen, setListOpen] = useState(false);
  const [kartelaOpen, setKartelaOpen] = useState(false);
  // Listeden eklenen toplar — picker'da gizle (açık picker snapshot'ı anlık güncellenmez).
  const [pickedIds, setPickedIds] = useState<string[]>([]);

  // Aktif çuval — okutma buraya yazılır. State (render) + ref (scan callback yarışını önler).
  const [activeSackId, setActiveSackId] = useState<string | null>(null);
  const activeSackRef = useRef<string | null>(null);
  const setActiveSack = (id: string | null) => {
    activeSackRef.current = id;
    setActiveSackId(id);
  };

  // Saha #8: 300-çuval UX — arama + pencereleme (büyük listede hepsini render etme).
  const [sackSearch, setSackSearch] = useState('');
  const [showAllSacks, setShowAllSacks] = useState(false);
  const SACK_WINDOW = 20;

  // ⋮ taşan aksiyonlar + yorum + elle kg sheet'leri.
  const [actionsTarget, setActionsTarget] = useState<PoolSack | null>(null);
  const [noteTarget, setNoteTarget] = useState<{ id: string; label: string; notes: string | null } | null>(null);
  const [manualWeighTarget, setManualWeighTarget] = useState<{ id: string; label: string; weightKg: number | null } | null>(null);
  const [printJob, setPrintJob] = useState<SackLabelJob | null>(null);

  const [moveTarget, setMoveTarget] = useState<{ rollId: string; fromSackId: string; label: string } | null>(null);
  // Dolu çuval silme onayı — içindeki toplar (depoya dönecekler) somut listelenir.
  const [removeSackTarget, setRemoveSackTarget] = useState<PoolSack | null>(null);
  // D4-KUC3e: "Hemen Sevk Et" 409 CARI_HOLD → Sevk Kapısı'yla aynı tam ekran (metin sunucudan).
  const [holdBlock, setHoldBlock] = useState<CariHoldBlock | null>(null);

  // Sevk onayı açık: createShipment PLANNED bırakır (çıkış Sevk Çıkışı'ndan).
  // Kapalı (varsayılan): backend doğrudan sevk eder (tek adım).
  const confirmationEnabled = useShipmentConfirmationEnabled();
  const looseLoadEnabled = useShipmentLooseLoadEnabled();
  // Tartı rejimi — kapalıyken (varsayılan) yalnız yurtdışı sevk tartı ister.
  const weighRequiredFlag = useShippingWeighRequiredEnabled();
  // Elle kg kısıtı. ⚠️ Otorite SUNUCUDA; burada yalnız menü satırı çizilmez
  // (gri/çalışmayan bir satır olmayan yolu vaat eder). Mobil `has()` domain
  // joker'ini (`shipping:*`) tanımaz — sapma FAIL-CLOSED yönde ve zararsız:
  // sunucu isteği yine kabul eder, kullanıcı yalnız kısayolu görmez.
  const { has } = usePermissions();
  const manualWeightRestricted = useShippingManualWeightRestrictedEnabled();
  const canEnterManualWeight = !manualWeightRestricted || has('shipping:write');

  const scanBusy = useRef(false);
  const ensureSackRef = useRef<Promise<string> | null>(null);

  // İdempotency (A4): token mantıksal "çuval aç" denemesi başına BİR kez üretilir —
  // timeout-retry AYNI token'la gider, backend mükerrer boş çuval yerine ilkini döner.
  // Başarıda ve kesin 4xx'te yenilenir (operatörün bilinçli "yeni çuval" isteği taze token alır); belirsiz hatada
  // korunur (retry koruması). Çuval açma ile sevk AYRI denemelerdir.
  const openSackAttempt = useAttemptToken();
  const shipAttempt = useAttemptToken();

  const poolQ = useQuery({
    queryKey: ['pool-sacks', customerId],
    queryFn: () => packingService.listCustomerPoolSacks(customerId),
    staleTime: 5_000,
  });
  const pool = poolQ.data?.data ?? null;
  const sacks = pool?.sacks ?? [];
  const customer = pool?.customer ?? null;

  // Render'dan bağımsız güncel çuval listesi (scan callback stale closure önlemi).
  // Grup seçiliyse okutma hedefi de o grubun çuvalları (aşağıda `groupSacks` atanır).
  const sacksRef = useRef<PoolSack[]>([]);

  const refreshPool = () => {
    void qc.invalidateQueries({ queryKey: ['pool-sacks', customerId] });
    void qc.invalidateQueries({ queryKey: ['packing-groups', customerId] });
  };

  // Paketleme grubu seçimi — bayrak kapalıyken grup ucu HİÇ çağrılmaz, şerit çizilmez,
  // seçim boş kalır ⇒ aşağıdaki süzgeç havuzu aynen geçirir (bayt bayt eski davranış).
  const packingGroupsEnabled = usePackingGroupsEnabled();
  const [groupSel, setGroupSel] = useState<PackingGroupSelection>(null);
  const groupsQ = useQuery({
    queryKey: ['packing-groups', customerId],
    queryFn: () => packingService.listPackingGroups(customerId),
    enabled: packingGroupsEnabled,
    staleTime: 5_000,
  });
  const groups = packingGroupsEnabled ? (groupsQ.data?.data ?? []) : [];
  // Seçili grup canlıdan düştüyse (son çuvalı sevk edildi) "Tümü"ye dön — ölü gruba kilitli kalma.
  const groupKey = groups.map((g) => g.id).join(',');
  useEffect(() => {
    if (!packingGroupsEnabled || groupsQ.isPending) return;
    setGroupSel((cur) => reconcileSelection(cur, new Set(groups.map((g) => g.id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupKey, packingGroupsEnabled, groupsQ.isPending]);

  // Tartı: TEK DOKUNUŞ (oku → doğrudan kaydet). Modal yok; elle giriş ⋮ menüsünde.
  const sackWeigh = useSackWeigh(refreshPool);

  const refresh = useManualRefresh(
    () => {
      // Admin'in toggle ettiği bayrakları (sevk onayı) hemen yansıt.
      void qc.invalidateQueries({ queryKey: FLAGS_KEY });
      return poolQ.refetch();
    },
    'Çuvallar güncellendi',
  );
  const finishAndBack = () => {
    invalidateAfterShipment(qc, customerId);
    nav.goBack();
  };

  // Aktif çuval yoksa bir çuval seç (okutmadan önce). Yoksa yeni aç.
  // Mühür yok → havuzdaki her çuval okutulabilir.
  const ensureActiveSack = (): Promise<string> => {
    const list = sacksRef.current;
    const cur = activeSackRef.current;
    // Aktif çuval varsa kullan (listede yoksa da: yeni açılmış, refetch gelmedi).
    if (cur) return Promise.resolve(cur);
    const existing = list[list.length - 1];
    if (existing) {
      setActiveSack(existing.id);
      return Promise.resolve(existing.id);
    }
    if (ensureSackRef.current) return ensureSackRef.current;
    const p = packingService
      .openSack({ customerId, branchId, clientToken: openSackAttempt.token() })
      .then((res) => {
        openSackAttempt.onSuccess(); // başarı → sonraki açılış taze token
        const sid = res.data.id;
        setActiveSack(sid);
        return sid;
      })
      .catch((e: unknown) => {
        openSackAttempt.onFailure(e);
        throw e;
      })
      .finally(() => {
        ensureSackRef.current = null;
      });
    ensureSackRef.current = p;
    return p;
  };

  // Seçerek kartela ekle — aktif çuvalı garanti et, sonra adet stoktan düş.
  const addKartelaFromStock = async (group: KartelaStockGroup, count: number): Promise<number> => {
    const sackId = await ensureActiveSack();
    const res = await packingService.addKartelaToSack(sackId, {
      itemId: group.itemId,
      colorId: group.colorId,
      count,
    });
    refreshPool();
    void qc.invalidateQueries({ queryKey: ['kartela', 'stock'] });
    return res.data?.added ?? count;
  };

  // Grup seçimi süzgeci — liste ve sevk kümesi AYNI yüklemden (operatör gördüğünü sevk eder).
  const groupSacks = sacksInSelection(sacks, groupSel, packingGroupsEnabled);
  const ungroupedCount = sacks.filter((s) => (s.packingGroupId ?? null) === null).length;
  // Dolu (top/kartela içeren) çuvallar — "Hemen Sevk Et" bunları gönderir (grup seçiliyse yalnız o grup).
  const shippableSacks = groupSacks.filter((s) => s.rollCount + s.swatchCount > 0);
  sacksRef.current = groupSacks;
  const rollCount = sacks.reduce((a, s) => a + s.rollCount, 0);
  const swatchCount = sacks.reduce((a, s) => a + s.swatchCount, 0);
  const totalKg = sacks.reduce((a, s) => a + (s.weightKg ?? 0), 0);

  // Aktif çuval geçersiz/yoksa son çuvala düşür (görünür küme değişince — grup seçimi dahil).
  const sackKey = groupSacks.map((s) => s.id).join(',');
  useEffect(() => {
    const ids = groupSacks.map((s) => s.id);
    if (ids.length === 0) {
      if (activeSackRef.current) setActiveSack(null);
      return;
    }
    if (!activeSackRef.current || !ids.includes(activeSackRef.current)) {
      setActiveSack(ids[ids.length - 1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sackKey]);

  const openSackMut = useMutation({
    mutationFn: () => packingService.openSack({ customerId, branchId, clientToken: openSackAttempt.token() }),
    onSuccess: (res) => {
      openSackAttempt.onSuccess(); // başarı → sonraki açılış taze token
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setActiveSack(res.data.id);
      Toast.show({ type: 'success', text1: 'Çuval açıldı', text2: 'Topları bu çuvala okut.' });
      refreshPool();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      openSackAttempt.onFailure(e);
      showScreenError(e, 'Çuval açılamadı');
    },
  });

  const moveRollMut = useMutation({
    mutationFn: ({ rollId, sackId }: { rollId: string; sackId: string }) =>
      packingService.moveRollToSack(rollId, sackId),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: 'success', text1: 'Aktarıldı', text2: res.message });
      setMoveTarget(null);
      refreshPool();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      showScreenError(e, 'Aktarılamadı');
    },
  });

  const removeSackMut = useMutation({
    mutationFn: ({ sackId, withContents }: { sackId: string; withContents?: boolean }) =>
      packingService.removeSack(sackId, withContents),
    onSuccess: (res, variables) => {
      setRemoveSackTarget(null);
      if (variables.withContents) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Toast.show({ type: 'success', text1: 'Çuval silindi', text2: res.message });
      }
      refreshPool();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      showScreenError(e, 'Silinemedi');
    },
  });

  const removeRollMut = useMutation({
    mutationFn: (rollId: string) => packingService.removeRollFromSack(rollId),
    onSuccess: () => refreshPool(),
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      showScreenError(e, 'Çıkarılamadı');
    },
  });

  // "Hemen Sevk Et" — dolu çuvallardan SİPARİŞSİZ sevkiyat kur. Sevk onayı kapalıysa
  // backend doğrudan sevk eder (dispatched=true); açıksa PLANNED bırakır. Sipariş
  // eşleştirme yapılmaz (orderIds boş).
  const [shipConfirmOpen, setShipConfirmOpen] = useState(false);
  const shipMut = useMutation({
    mutationFn: async (orderIds: string[]) => {
      const sackIds = shippableSacks.map((s) => s.id);
      const created = await packingService.createShipmentFromSacks({
        sackIds,
        customerId,
        branchId,
        // Onay kartında sipariş seçildiyse tahsis o siparişlere; boşsa siparişsiz (bugünkü davranış).
        orderIds: orderIds.length > 0 ? orderIds : undefined,
        destination: destination ?? undefined,
        ...(chosen ? { destinationChosen: true as const } : {}),
        clientToken: shipAttempt.token(),
      });
      // ⚠️ UYARILAR YANITIN KÖKÜNDE (`ApiResponse.warnings`), `data`nın İÇİNDE
      // DEĞİL — `created.data` döndürüp geçmek 2026-09-03'e kadar tabletin
      // hiçbir uyarı GÖRMEMESİNİN sebebiydi ("uyar" rejimi sahada sessizdi).
      return { ...created.data, warnings: created.warnings ?? [] };
    },
    onSuccess: (data) => {
      shipAttempt.onSuccess(); // başarı → taze token (ekran zaten kapanır)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: data.dispatched ? 'Sevk edildi' : 'Sevkiyat kuruldu — Sevk Çıkışı’ndan onayla',
        text2: data.shipmentNo,
      });
      // Engel-olmayan notlar AYRI bir toast'ta ve DAHA UZUN durur: başarı
      // toast'ının `text2`sine sıkıştırmak sevkiyat numarasını yutardı ve uyarı
      // metni iki satıra sığmıyor. Sıra load-bearing (başarı önce görünür).
      if (data.warnings.length > 0) {
        Toast.show({
          type: 'info',
          text1: 'Dikkat',
          text2: data.warnings.join(' · '),
          visibilityTime: 8000,
        });
      }
      finishAndBack();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      shipAttempt.onFailure(e);
      setShipConfirmOpen(false);
      if (openCariHoldBlock(e, setHoldBlock)) return;
      showScreenError(e, 'Sevkiyat kurulamadı');
    },
  });

  // Barkod türü SUNUCU TABLOSUNDAN (biçim tablette sabit değil); tablo yoksa
  // yedek tablo devreye girer ve okutma çalışmaya devam eder.
  const { classify } = useScanClassifier();
  const isSackKind = (code: string) => classify(code).kind === 'SACK';

  // FIFO okuma kuyruğu — meşgulken gelen okumalar sırayla işlenir (yavaş ağda düşme yok).
  const pendingScansRef = useRef<string[]>([]);
  const processingCodeRef = useRef<string | null>(null);

  const drainScans = async (): Promise<void> => {
    if (scanBusy.current) return;
    const code = pendingScansRef.current.shift();
    if (!code) return;
    scanBusy.current = true;
    processingCodeRef.current = code;
    try {
      // Çuval etiketi basılabildiği için operatör onu top alanına okutacak;
      // top sanıp backend'e göndermek yanıltıcı "Top bulunamadı" verir.
      // ⚠️ Karar `resolvePoolScan`ta ve sırası ÖNEMLİ: önce HAVUZDA aranır,
      // sonra sınıflandırmaya bakılır — elle kod verilmiş çuval (`manualSackNo`,
      // ör. "A-17") seri biçiminin dışındadır ve hiçbir sınıflandırıcı onu
      // tanıyamaz; arama önce koştuğu için yine de bulunur.
      const karar = resolvePoolScan(code, sacksRef.current, isSackKind);
      if (karar.action === 'select-sack') {
        setActiveSack(karar.sack.id);
        signalScan('accept');
        Toast.show({ type: 'success', text1: 'Çuval seçildi', text2: `${karar.sack.sackNo} artık aktif` });
        return;
      }
      if (karar.action === 'sack-not-in-pool') {
        signalScan('reject');
        Toast.show({
          type: 'error',
          text1: 'Çuval bu havuzda değil',
          text2: `${code} bu müşterinin depo çuvalları arasında yok (sevk edilmiş olabilir).`,
          visibilityTime: 6000,
        });
        return;
      }
      const sackId = await ensureActiveSack();
      const res = await packingService.scanIntoSack(sackId, code);
      signalScan('accept');
      Toast.show({
        type: 'success',
        text1: res.data?.kind === 'SWATCH' ? 'Kartela eklendi' : 'Top eklendi',
        text2: res.message,
      });
      refreshPool();
    } catch (e) {
      signalScan('reject');
      // D4-F4: belirsiz müşteri barkodu → aday modalı; seçilen topun İÇ barkodu kuyruğa girer.
      if (ambiguous.intercept(e)) return;
      showScreenError(e, 'Eklenemedi');
    } finally {
      setTimeout(() => {
        scanBusy.current = false;
        processingCodeRef.current = null;
        void drainScans();
      }, 600);
    }
  };

  const handleScan = (barcode: string) => {
    const code = barcode.trim();
    if (!code) return;
    // Aynı kod işlenmekte ya da kuyrukta: MÜKERRER okutma. Sessiz dönmek
    // "okumadı" izlenimi verip operatörü üçüncü kez okutmaya itiyordu.
    if (processingCodeRef.current === code || pendingScansRef.current.includes(code)) {
      signalScan('duplicate');
      return;
    }
    pendingScansRef.current.push(code);
    void drainScans();
  };

  const ambiguous = useAmbiguousScanPicker(handleScan);

  const activeSack = sacks.find((s) => s.id === activeSackId) ?? null;
  const activeLabel = activeSack ? sackCode(activeSack) : null;

  // Saha #8: görünür çuval kümesi (arama + pencereleme).
  const sackQ = foldSearchText(sackSearch);
  const isLargeSackList = groupSacks.length > SACK_WINDOW;
  const filteredSacks = sackQ
    ? groupSacks.filter((s) => foldSearchText(s.sackNo).includes(sackQ))
    : groupSacks;
  const windowed = sackQ || showAllSacks || !isLargeSackList;
  const visibleSacks = windowed
    ? filteredSacks
    : filteredSacks.filter((s, i) => s.id === activeSackId || i >= filteredSacks.length - SACK_WINDOW);
  const hiddenSackCount = filteredSacks.length - visibleSacks.length;
  const expandContent = (id: string) => !isLargeSackList || id === activeSackId || Boolean(sackQ);

  // ── Sevk kısıtları — dolu çuval + (yurtdışı ise) tartı. Mühür/şube kısıtı yok.
  const requireWeigh = destination === 'EXPORT' || weighRequiredFlag;
  const unweighed = shippableSacks.filter((s) => (s.weightKg ?? 0) <= 0);
  const canShip = shippableSacks.length > 0 && destination != null && (!requireWeigh || unweighed.length === 0);

  const groupName = packingGroupsEnabled ? selectionName(groupSel, groups) : null;

  let shipHint = '';
  if (needsPick) shipHint = 'Sevk yönünü seçin — ilk sevk, seçim karta yazılır.';
  else if (shippableSacks.length === 0) shipHint = groupName ? `“${groupName}” grubunda dolu çuval yok.` : 'Dolu çuval yok — çuvala top/kartela okut.';
  else if (requireWeigh && unweighed.length > 0)
    shipHint =
      destination === 'EXPORT'
        ? `${unweighed.length} çuval tartısız (yurtdışı — tartı zorunlu).`
        : // ⚠️ "İÇERİK DEĞİŞTİ" CÜMLESİ LOAD-BEARING: tartılı bir çuvala sonradan
          // top eklenince kg SIFIRLANIR (bayat kg irsaliyeye gitmesin diye) ve
          // operatör bunu "sistem tartımı unuttu" diye okuyup destek arar.
          `${unweighed.length} çuval tartısız — sevk öncesi tartı zorunlu. ` +
          'Çuvala sonradan top eklendiyse tartı sıfırlanmıştır, yeniden tartın.';

  // ⋮ menüsü — kartta yer kaplamayan taşan aksiyonlar. Sık kullanılan (dokun=aktif,
  // ⚖=tart) kartta kalır; gerisi buraya. Silme onayı DEĞİŞMEZ: dolu çuval yine
  // etkilenen topları tek tek listeleyen onaydan geçer (yıkıcı-işlem kuralı).
  const buildSackActions = (sk: PoolSack): SackAction[] => [
    // ⚠️ SATIRIN KENDİSİ ÇİZİLMEZ (koşullu spread) — devre dışı bir satır
    // "yetkim olsa çalışırdı" demez, "bozuk" der. Sebep, tartı düğmesinin
    // ipucunda yazılı kalır.
    ...(canEnterManualWeight
      ? ([
          {
            key: 'manual-kg',
            icon: 'keyboard-outline',
            label: 'Elle kg gir',
            hint: sackWeigh.hasScale ? 'Kantar okunamazsa' : 'Bu yerde kantar tanımlı değil',
            onPress: () =>
              setManualWeighTarget({ id: sk.id, label: sackCode(sk), weightKg: sk.weightKg }),
          },
        ] as SackAction[])
      : []),
    {
      key: 'label',
      icon: 'tag-outline',
      label: 'Etiket bas',
      hint: 'Barkod = çuval no · okutunca bu çuval aktif olur',
      onPress: () => setPrintJob({ sackId: sk.id, label: sackCode(sk) }),
    },
    {
      key: 'note',
      icon: 'comment-text-outline',
      label: sk.notes ? 'Notu düzenle' : 'Not ekle',
      hint: 'Kendimiz için — istenirse belgede de çıkar',
      onPress: () => setNoteTarget({ id: sk.id, label: sackCode(sk), notes: sk.notes }),
    },
    {
      key: 'delete',
      icon: 'trash-can-outline',
      label: 'Çuvalı sil',
      danger: true,
      onPress: () =>
        sk.rollCount > 0 || sk.swatchCount > 0
          ? setRemoveSackTarget(sk)
          : removeSackMut.mutate({ sackId: sk.id }),
    },
  ];

  const loadingReal = poolQ.isLoading || !pool;

  return (
    <ScreenChrome
      title=""
      onStepBack={() => nav.goBack()}
      headerExtras={
        <RefreshButton
          headerStyle
          onPress={refresh.onRefresh}
          refreshing={refresh.refreshing}
          isError={refresh.isError}
          errorMessage={refresh.errorMessage}
          successMessage={refresh.successMessage}
        />
      }
    >
      <View style={styles.subBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subBarContent}
        >
          <Icon source="package-variant-closed" size={14} color={colors.textOnDarkMuted} />
          <Text style={styles.subBarTitle}>Paketleme</Text>
          <View style={styles.subBarDivider} />
          <Text style={styles.subBarCode}>{customer?.name ?? '—'}</Text>
        </ScrollView>
      </View>

      {loadingReal ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.loadingText}>Çuvallar yükleniyor…</Text>
        </View>
      ) : (
        <>
          <ScrollView
            style={styles.root}
            contentContainerStyle={styles.scrollContent}
            refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} colors={[colors.brand]} tintColor={colors.brand} />}
          >
            {/* ── Hero: müşteri + KPI + kapsam ── */}
            <AnimatedEntrance index={0}>
              <Surface style={styles.hero} elevation={0}>
                <View style={styles.heroTop}>
                  <View style={styles.heroIcon}>
                    <Icon source="package-variant-closed" size={22} color={colors.brand} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TruncatedText style={styles.heroCustomer} revealOnTap testID="paket-musteri">
                      {customer?.name ?? '—'}
                    </TruncatedText>
                    <Text style={styles.heroBranch} numberOfLines={1}>
                      Çuval Havuzu · {sacks.length} çuval · {shippableSacks.length} dolu
                    </Text>
                  </View>
                </View>

                <View style={styles.kpiRow}>
                  <View style={styles.kpi}>
                    <Text style={styles.kpiNum}>{rollCount}</Text>
                    <Text style={styles.kpiLabel}>top</Text>
                  </View>
                  <View style={styles.kpiSep} />
                  <View style={styles.kpi}>
                    <Text style={styles.kpiNum}>{sacks.length}</Text>
                    <Text style={styles.kpiLabel}>çuval</Text>
                  </View>
                  <View style={styles.kpiSep} />
                  <View style={styles.kpi}>
                    <Text style={styles.kpiNum}>{totalKg.toLocaleString('tr-TR')}</Text>
                    <Text style={styles.kpiLabel}>kg brüt</Text>
                  </View>
                </View>

                {swatchCount > 0 && (
                  <Text style={styles.swatchNote}>+{swatchCount} kartela okutuldu</Text>
                )}

                {/* Saha #19: yurtiçi/yurtdışı — cariden/şubeden kilitli; boşsa ilk sevkte seçilir */}
                <DestinationLockRow lock={lockQ.data} picked={picked} onPick={setPicked} hasBranch={!!branchId} />
              </Surface>
            </AnimatedEntrance>

            {/* ── Çuvallar ── */}
            <AnimatedEntrance index={1}>
              <Surface style={styles.card} elevation={0}>
                <View style={styles.cardHeadRow}>
                  <Text style={styles.cardTitle}>Çuvallar ({sacks.length})</Text>
                  <Button
                    compact
                    mode="contained-tonal"
                    icon="plus"
                    // paper'da `loading` tıklamayı ENGELLEMEZ — çift dokunuş + otomatik
                    // retry mükerrer boş çuval açardı; disabled ile in-flight kilitlenir.
                    loading={openSackMut.isPending}
                    disabled={openSackMut.isPending}
                    onPress={() => openSackMut.mutate()}
                  >
                    Yeni Çuval
                  </Button>
                </View>

                {packingGroupsEnabled && groups.length > 0 && (
                  <PackingGroupChips groups={groups} selection={groupSel} ungroupedCount={ungroupedCount} onChange={setGroupSel} />
                )}

                {isLargeSackList && (
                  <TextInput
                    mode="outlined"
                    dense
                    placeholder="Çuval ara (kod)…"
                    value={sackSearch}
                    onChangeText={setSackSearch}
                    left={<TextInput.Icon icon="magnify" />}
                    right={
                      sackSearch ? <TextInput.Icon icon="close" onPress={() => setSackSearch('')} /> : undefined
                    }
                    style={styles.sackSearch}
                  />
                )}

                {sacks.length === 0 ? (
                  <View style={styles.empty}>
                    <Icon source="sack" size={30} color={colors.borderStrong} />
                    <Text style={styles.emptyText}>Henüz çuval yok</Text>
                    <Text style={styles.emptyHint}>“Yeni Çuval” aç ya da “Top Okut” — ilk çuval otomatik açılır.</Text>
                  </View>
                ) : groupSacks.length === 0 ? (
                  <Text style={styles.sackEmpty}>Bu grupta çuval yok.</Text>
                ) : filteredSacks.length === 0 ? (
                  <Text style={styles.sackEmpty}>“{sackSearch}” ile eşleşen çuval yok.</Text>
                ) : (
                  visibleSacks.map((s) => {
                    const active = s.id === activeSackId;
                    const num = sacks.indexOf(s) + 1;
                    return (
                      <View key={s.id} style={[styles.sackCard, active && styles.sackCardActive]}>
                        <View style={styles.sackHeadRow}>
                          <TouchableRipple
                            onPress={() => setActiveSack(s.id)}
                            style={styles.sackHeadTap}
                            borderless={false}
                          >
                            <View style={styles.sackHeadTapInner}>
                              <View style={[styles.sackIcon, active && styles.sackIconActive]}>
                                <Icon
                                  source="sack"
                                  size={18}
                                  color={active ? colors.brand : colors.textSecondary}
                                />
                              </View>
                              <View style={{ flex: 1 }}>
                                <View style={styles.sackTitleRow}>
                                  <Text style={styles.sackLabel}>Çuval {num}</Text>
                                  {active && (
                                    <View style={styles.activeTag}>
                                      <Text style={styles.activeTagText}>aktif</Text>
                                    </View>
                                  )}
                                </View>
                                <Text style={styles.sackMeta}>
                                  {s.rollCount} top
                                  {s.swatchCount > 0 ? ` · ${s.swatchCount} kartela` : ''} ·{' '}
                                  <Text style={s.weightKg != null ? styles.kgOk : undefined}>
                                    {kgText(s.weightKg)}
                                  </Text>
                                  {/* Tartı izi — tek dokunuş tartıdan sonra "hangi çuval tartıldı"
                                      modal açmadan görünür. */}
                                  {s.weightKg != null && s.weighedAt ? ` ✓ ${hhmm(s.weighedAt)}` : ''}
                                </Text>
                                <Text style={styles.sackMeta}>{s.sackNo}</Text>
                                {/* Not GÖSTERGESİ — dokunulamaz, yer kaplamaz; düzenleme ⋮'de. */}
                                {s.notes ? (
                                  <View style={styles.noteRow}>
                                    <Icon source="comment-text-outline" size={12} color={colors.textSecondary} />
                                    <Text style={styles.noteText} numberOfLines={1}>
                                      {s.notes}
                                    </Text>
                                  </View>
                                ) : null}
                                {/* İZ ÇİPLERİ — SALT-OKUNUR (bu tur): masaüstünde bırakılan
                                    işaret tablette görünür, tabletten değiştirilmez.
                                    ⚠️ Ayrı bir etiket SAYACI basılmaz — Sevk Kapısı ile
                                    /pool zaten iki farklı rakam üretiyor, üçüncüsü olmasın.
                                    ⚠️ Renk yalnız NOKTADADIR: hex'i çipin ZEMİNİ yapmak
                                    koyu/açık etiketlerde okunmaz metin üretirdi (katalog
                                    rengi serbest, kontrast garantisi yok). */}
                                {(s.tags ?? []).length > 0 ? (
                                  <View style={styles.tagRow}>
                                    {(s.tags ?? []).map((t) => (
                                      <View
                                        key={t.id}
                                        style={[styles.tagChip, !t.isActive && styles.tagChipInactive]}
                                      >
                                        <View style={[styles.tagDot, { backgroundColor: t.hex }]} />
                                        <Text style={styles.tagChipText} numberOfLines={1}>
                                          {t.name}
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                ) : null}
                              </View>
                            </View>
                          </TouchableRipple>
                          {/* TEK DOKUNUŞ tartı: kantardan oku → doğrudan kaydet. Modal YOK. */}
                          <IconButton
                            icon={sackWeigh.weighingSackId === s.id ? 'progress-clock' : 'scale'}
                            size={22}
                            iconColor={colors.textSecondary}
                            disabled={sackWeigh.busy}
                            onPress={() =>
                              void sackWeigh.weigh(
                                { id: s.id, label: sackCode(s) },
                                canEnterManualWeight
                                  ? { onScaleUnavailable: () => setManualWeighTarget({ id: s.id, label: sackCode(s), weightKg: s.weightKg }) }
                                  : undefined,
                              )
                            }
                            accessibilityLabel="Çuvalı tart (kantardan oku ve kaydet)"
                          />
                          <IconButton
                            icon="dots-vertical"
                            size={22}
                            iconColor={colors.textSecondary}
                            onPress={() => setActionsTarget(s)}
                            accessibilityLabel="Çuval işlemleri"
                          />
                        </View>

                        {s.rollCount + s.swatchCount === 0 ? (
                          <Text style={styles.sackEmpty}>
                            {active ? 'Boş — “Top Okut” ile bu çuvala ekle' : 'Boş'}
                          </Text>
                        ) : !expandContent(s.id) ? (
                          <Text style={styles.sackCollapsed}>
                            {s.rollCount} top — içeriği görmek için çuvala dokun
                          </Text>
                        ) : (
                          <View style={styles.sackContent}>
                            {s.rolls.map((r) => (
                              <View key={r.id} style={styles.sackRollRow}>
                                <View style={{ flex: 1 }}>
                                  <MarqueeText text={r.barcode ?? '—'} style={styles.sackRollBarcode} />
                                  <TruncatedText style={styles.covMeta}>
                                    {r.item.name}
                                    {r.color ? ` · ${r.color.name}` : ''} · {mText(r.currentQty)}m
                                  </TruncatedText>
                                </View>
                                {sacks.length > 1 && (
                                  <IconButton
                                    icon="swap-horizontal"
                                    size={20}
                                    iconColor={colors.brand}
                                    onPress={() =>
                                      setMoveTarget({ rollId: r.id, fromSackId: s.id, label: r.barcode ?? r.item.name })
                                    }
                                    accessibilityLabel="Başka çuvala aktar"
                                  />
                                )}
                                <IconButton
                                  icon="close-circle"
                                  size={20}
                                  iconColor={colors.danger}
                                  onPress={() => removeRollMut.mutate(r.id)}
                                />
                              </View>
                            ))}
                            {s.swatches.map((sw) => (
                              <View key={sw.id} style={styles.sackRollRow}>
                                <View style={{ flex: 1 }}>
                                  <TruncatedText style={styles.covMeta}>
                                    Kartela · {sw.item?.name ?? '—'}
                                    {sw.color ? ` · ${sw.color.name}` : ''}
                                  </TruncatedText>
                                </View>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })
                )}

                {hiddenSackCount > 0 && (
                  <Button mode="text" icon="chevron-down" onPress={() => setShowAllSacks(true)} style={{ marginTop: 4 }}>
                    {hiddenSackCount} çuval daha göster
                  </Button>
                )}
                {showAllSacks && isLargeSackList && !sackQ && (
                  <Button mode="text" icon="chevron-up" onPress={() => setShowAllSacks(false)} style={{ marginTop: 4 }}>
                    Listeyi daralt
                  </Button>
                )}
              </Surface>
            </AnimatedEntrance>
          </ScrollView>

          {/* ── Sabit alt: Hemen Sevk Et + okutma ── */}
          <View style={styles.footer}>
            {!canShip ? (
              <Text style={styles.footerBlockHint}>{shipHint || 'Çuvala top okut, tart.'}</Text>
            ) : (
              <Text style={styles.footerOrderlessHint}>
                {groupName
                  ? `Yalnız “${groupName}” grubunun dolu çuvalları gider — sipariş sonraki adımda seçilir.`
                  : 'Havuzdaki dolu çuvallar gider — sipariş sonraki adımda seçilir (boş bırakılırsa siparişsiz).'}
              </Text>
            )}
            <View style={styles.footerRow}>
              <Button
                mode="contained"
                icon="truck-fast"
                buttonColor={colors.successDark}
                disabled={!canShip || shipMut.isPending}
                loading={shipMut.isPending}
                onPress={() => setShipConfirmOpen(true)}
                style={styles.footerBtnFlex}
                contentStyle={styles.footerBtnContent}
              >
                {shipButtonLabel({ confirmationEnabled, count: shippableSacks.length, selectionName: groupName })}
              </Button>
            </View>
            {/* Çuvalsız sevk (dökme / araba) — bayrak kapalıyken düğme yok, ekran bugünkü gibi. */}
            {looseLoadEnabled && (
              <Button
                mode="outlined"
                icon="truck-outline"
                onPress={() =>
                  nav.navigate('CuvalsizSevk', { customerId, branchId, customerName: customer?.name ?? '' })
                }
                style={styles.looseBtn}
                contentStyle={styles.looseBtnContent}
                testID="paketleme-cuvalsiz-sevk"
              >
                Çuvalsız Sevk (dökme / araba)
              </Button>
            )}

            <View style={styles.scanRow}>
              <Button
                mode="contained-tonal"
                icon="format-list-bulleted"
                onPress={() => setListOpen(true)}
                style={styles.listBtn}
                contentStyle={styles.scanBtnContent}
              >
                Listeden
              </Button>
              <Button
                mode="contained-tonal"
                icon="layers"
                onPress={() => setKartelaOpen(true)}
                style={styles.listBtn}
                contentStyle={styles.scanBtnContent}
              >
                Kartela
              </Button>
              {hardware ? (
                <HardwareTriggerHint
                  label={activeLabel ? `Tuşla okut → ${activeLabel}` : 'Tuşla okut'}
                  style={styles.scanBtnFlex}
                />
              ) : (
                <Button
                  mode="contained"
                  icon="barcode-scan"
                  buttonColor={colors.brand}
                  onPress={() => setScanOpen(true)}
                  style={styles.scanBtnFlex}
                  contentStyle={styles.scanBtnContent}
                  labelStyle={styles.scanBtnLabel}
                >
                  {activeLabel ? `Top Okut → ${activeLabel}` : 'Top Okut'}
                </Button>
              )}
            </View>
          </View>
        </>
      )}

      {ambiguous.modal}
      <BarcodeScannerModal
        visible={scanOpen}
        listenWhileHidden={!loadingReal}
        onDismiss={() => setScanOpen(false)}
        onScan={handleScan}
        title={activeLabel ? `${activeLabel}'e okut` : 'Depodan top okut'}
        notice={activeLabel ? undefined : 'Taradığın toplar otomatik ilk çuvala eklenir.'}
        continuous
      />

      <RollPickerModal
        visible={listOpen}
        onDismiss={() => {
          setListOpen(false);
          setPickedIds([]);
        }}
        onSelect={(roll) => {
          setPickedIds((prev) => [...prev, roll.id]);
          void handleScan(roll.barcode ?? '');
        }}
        filters={{ status: 'WAREHOUSE', shipmentScope: 'free' }}
        title={activeLabel ? `${activeLabel}'e Top Seç` : 'Depodan Top Seç'}
        subtitle="Serbest depodaki toplar · seçince çuvala eklenir"
        excludeIds={[...pickedIds, ...sacks.flatMap((s) => s.rolls.map((r) => r.id))]}
        emptyText="Serbest depoda top yok"
        accent={colors.brand}
      />

      <KartelaStockPickerModal
        visible={kartelaOpen}
        onDismiss={() => setKartelaOpen(false)}
        onAdd={addKartelaFromStock}
      />

      {/* ⋮ taşan aksiyonlar (elle kg / yorum / sil) — tartı buradan DEĞİL, kartta tek dokunuş. */}
      <SackActionsSheet
        target={actionsTarget ? { id: actionsTarget.id, label: sackCode(actionsTarget) } : null}
        actions={actionsTarget ? buildSackActions(actionsTarget) : []}
        onDismiss={() => setActionsTarget(null)}
      />

      <SackNoteSheet target={noteTarget} onDismiss={() => setNoteTarget(null)} onSaved={refreshPool} />

      <SackLabelPrinter job={printJob} onDone={() => setPrintJob(null)} />
      <CariHoldBlockedScreen block={holdBlock} onClose={() => setHoldBlock(null)} />
      {/* Hemen Sevk Et onayı — sipariş seçimi + sunucu önizlemesi; seçim yoksa siparişsiz. */}
      <ShipConfirmSheet
        visible={shipConfirmOpen}
        onDismiss={() => setShipConfirmOpen(false)}
        customerId={customerId}
        branchId={branchId}
        sackIds={shippableSacks.map((s) => s.id)}
        title={shipButtonLabel({ confirmationEnabled, count: shippableSacks.length, selectionName: groupName })}
        submitting={shipMut.isPending}
        onConfirm={(orderIds) => shipMut.mutate(orderIds)}
      />

      <SackManualWeightSheet
        target={manualWeighTarget}
        onDismiss={() => setManualWeighTarget(null)}
        onSave={(kg) =>
          manualWeighTarget
            ? sackWeigh.saveManual({ id: manualWeighTarget.id, label: manualWeighTarget.label }, kg)
            : Promise.resolve(false)
        }
      />

      {/* Aktarma modalı — topu başka açık çuvala taşı */}
      <AppModal visible={moveTarget !== null} onDismiss={() => setMoveTarget(null)}>
        <Surface style={styles.sheet} elevation={4}>
          <Text variant="titleMedium" style={styles.sheetTitle}>
            Topu Çuvala Taşı
          </Text>
          <Text style={styles.covMeta}>{moveTarget?.label}</Text>
          <ScrollView style={{ maxHeight: 280, marginTop: spacing.sm }}>
            {sacks
              .filter((s) => s.id !== moveTarget?.fromSackId)
              .map((s) => (
                <Button
                  key={s.id}
                  mode="outlined"
                  icon="sack"
                  style={{ marginBottom: spacing.sm }}
                  contentStyle={{ justifyContent: 'flex-start' }}
                  loading={moveRollMut.isPending}
                  disabled={moveRollMut.isPending}
                  onPress={() => moveTarget && moveRollMut.mutate({ rollId: moveTarget.rollId, sackId: s.id })}
                >
                  {sackCode(s)} · {s.rollCount} top · {kgText(s.weightKg)}
                </Button>
              ))}
            {sacks.filter((s) => s.id !== moveTarget?.fromSackId).length === 0 && (
              <Text style={styles.emptyHint}>Başka çuval yok — önce yeni çuval aç.</Text>
            )}
          </ScrollView>
          <View style={styles.actions}>
            <Button onPress={() => setMoveTarget(null)} style={styles.actionBtn}>
              Kapat
            </Button>
          </View>
        </Surface>
      </AppModal>

      {/* Dolu çuval sil — depoya dönecek toplar somut listelenir. */}
      <AppModal visible={removeSackTarget !== null} onDismiss={() => setRemoveSackTarget(null)}>
        <Surface style={styles.sheet} elevation={4}>
          <Text variant="titleMedium" style={styles.sheetTitle}>
            {removeSackTarget ? sackCode(removeSackTarget) : ''} Sil
          </Text>
          <Text style={styles.covMeta}>
            Bu çuval silinince içindeki {removeSackTarget?.rollCount ?? 0} top depoya dönecek
            {removeSackTarget && removeSackTarget.swatchCount > 0
              ? ` (+${removeSackTarget.swatchCount} kartela)`
              : ''}
            . Topları tek tek çıkarmana gerek yok.
          </Text>
          <ScrollView style={{ maxHeight: 240, marginTop: spacing.sm }}>
            {(removeSackTarget?.rolls ?? []).map((r) => (
              <TruncatedText key={r.id} style={styles.covMeta}>
                • {r.barcode ?? '—'} · {r.item.name}
                {r.color ? ` · ${r.color.name}` : ''} · {mText(r.currentQty)}m
              </TruncatedText>
            ))}
            {(removeSackTarget?.swatchCount ?? 0) > 0 && (
              <Text style={styles.covMeta}>• +{removeSackTarget?.swatchCount} kartela depoya dönecek</Text>
            )}
          </ScrollView>
          <View style={styles.actions}>
            <Button onPress={() => setRemoveSackTarget(null)} style={styles.actionBtn}>
              Vazgeç
            </Button>
            <Button
              mode="contained"
              icon="trash-can-outline"
              buttonColor={colors.danger}
              style={styles.actionBtn}
              loading={removeSackMut.isPending}
              disabled={removeSackMut.isPending}
              onPress={() =>
                removeSackTarget && removeSackMut.mutate({ sackId: removeSackTarget.id, withContents: true })
              }
            >
              Sil — Depoya Döndür
            </Button>
          </View>
        </Surface>
      </AppModal>
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },

  // ── Başlık şeridi (topbar altı, koyu tema, yatay kayar) ──
  subBar: {
    backgroundColor: palette.slate[800],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.slate[700],
  },
  subBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  subBarTitle: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textOnDarkMuted },
  subBarDivider: { width: 1, height: 14, backgroundColor: palette.slate[600] },
  subBarCode: {
    fontSize: typography.size.sm,
    fontWeight: '700',
    color: colors.textOnDark,
    letterSpacing: 0.3,
  },

  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  loadingText: { fontSize: typography.size.sm, color: colors.textMuted },

  // ── Hero ──
  hero: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.sm,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCustomer: { fontSize: typography.size.lg, fontWeight: '700', color: colors.text },
  heroBranch: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: 1 },

  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.lg,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
  },
  kpi: { flex: 1, alignItems: 'center' },
  kpiSep: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border, marginVertical: spacing.xs },
  kpiNum: { fontSize: typography.size.xxl, fontWeight: '700', color: colors.text },
  kpiLabel: { fontSize: typography.size.xs, color: colors.textMuted, marginTop: 1 },

  swatchNote: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' },


  // ── Kartlar ──
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { fontSize: typography.size.base, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
  cardHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },

  covMeta: { fontSize: typography.size.xs, color: colors.textMuted, marginTop: 2 },

  // ── Çuval kartı ──
  sackCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  sackCardActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  sackHeadRow: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xs },
  sackHeadTap: { flex: 1 },
  sackHeadTapInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  sackIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sackIconActive: { backgroundColor: colors.surface },
  sackTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sackLabel: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  sackMeta: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 1 },
  sackMetaWarn: { color: colors.warningText, fontWeight: '700' },
  activeTag: {
    backgroundColor: colors.brand,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  activeTagText: { fontSize: typography.size.xs, fontWeight: '700', color: colors.textOnDark },

  sackEmpty: {
    fontSize: typography.size.xs,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    fontStyle: 'italic',
  },
  sackSearch: { marginHorizontal: spacing.md, marginBottom: spacing.sm },
  sackCollapsed: {
    fontSize: typography.size.xs,
    color: colors.textSecondary,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  sackContent: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  sackRollRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 2 },
  sackRollBarcode: { fontFamily: 'monospace', fontSize: typography.size.sm, fontWeight: '700', color: colors.text },

  // Boş durum
  empty: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  emptyText: { fontSize: typography.size.sm, fontWeight: '600', color: colors.textMuted },
  emptyHint: { fontSize: typography.size.xs, color: colors.textMuted, textAlign: 'center' },

  // ── Sabit alt footer ──
  footer: {
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  // Sevk engeli (dolu çuval yok / tartısız) — muted değil, dikkat çeksin.
  footerBlockHint: {
    fontSize: typography.size.sm,
    color: colors.warningText,
    fontWeight: '700',
    textAlign: 'center',
  },
  // Siparişsiz sevk uyarısı — belirgin (marka rengi + kalın).
  footerOrderlessHint: {
    fontSize: typography.size.sm,
    color: colors.brand,
    fontWeight: '700',
    textAlign: 'center',
  },
  footerBtnContent: { height: 54 },
  footerRow: { flexDirection: 'row', gap: spacing.sm },
  looseBtn: { marginTop: spacing.sm },
  looseBtnContent: { minHeight: 56 },
  footerBtnFlex: { flex: 1 },

  scanRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  listBtn: { borderRadius: radius.md },
  scanBtnFlex: { flex: 1, borderRadius: radius.md },
  scanBtnContent: { height: 54 },
  scanBtnLabel: { fontSize: typography.size.base, fontWeight: '700', letterSpacing: 0.3 },

  // ── Modal'lar ──
  // Tartılmış çuvalın kg'si vurgulu — operatör tek bakışta hangisi eksik görsün.
  kgOk: { color: colors.successDark, fontWeight: '700' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  noteText: { flex: 1, color: colors.textSecondary, fontSize: 11, fontStyle: 'italic' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 3 },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  // Katalogdan çıkarılmış (pasif) etiketin ESKİ ataması görünmeye devam eder —
  // soluk çizilir. Gizlemek, rafta duran fiziksel işaretle ekranı çelişkiye sokardı.
  tagChipInactive: { opacity: 0.5 },
  tagDot: { width: 7, height: 7, borderRadius: 4 },
  tagChipText: { color: colors.textSecondary, fontSize: 10, maxWidth: 120 },
  sheet: { width: '100%', borderRadius: radius.lg, padding: spacing.lg, backgroundColor: colors.surface },
  sheetTitle: { fontWeight: '700', marginBottom: spacing.xs, color: colors.text },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  actionBtn: { flex: 1 },
});
