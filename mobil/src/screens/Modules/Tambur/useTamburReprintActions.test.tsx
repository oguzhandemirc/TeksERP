// =============================================================================
// Bekçi: Tambur yeniden basma yolları kişisel adedi TEK KAYNAKTAN taşır
// =============================================================================
// • tercih 1 → printAsIs ("Bas", şablon seçimli reprint, düzeltme sonrası) ve
//   reprintLabelStock ("Müşterisiz") 1 kopya
// • tercih yok → adet GİTMEZ (sunucu adedi — bugünkü davranış)
// • yeni doğan topun ilk müşterisiz basımı (printStock) tercih olsa da adetsiz
// Negatif sondalar (elle ölçüldü): printAsIs'te `copies: reprint.copies` silinince
// ilk test; printStock'a `reprint.copies` verilince son test kırmızı.
// =============================================================================
import React, { type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTamburReprintActions } from './useTamburReprintActions';
import type { Roll } from '../../../types/models';

jest.mock('../../../store/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { userId: 'u-1' }, token: 't' }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ data: { labelCopiesSource: 'GLOBAL', labelCopies: 2 } }),
}));
let mockBlob: Record<string, unknown> = {};
jest.mock('../../../services/preferences.service', () => ({
  preferencesService: { get: jest.fn(async () => mockBlob), save: jest.fn() },
}));

const ROLL = { id: 'r1', barcode: 'F0101', status: 'WAREHOUSE' } as unknown as Roll;

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const startPrint = jest.fn();
  const setLabelContext = jest.fn();
  const hook = renderHook(() => useTamburReprintActions({ startPrint, setLabelContext }), { wrapper });
  return { hook, startPrint, setLabelContext };
}

describe('Tambur yeniden basma eylemleri', () => {
  it('tercih 1 → printAsIs 1 kopya, bağlam yok', async () => {
    mockBlob = { theme: 'dark', tambur: { reprintCopies: 1 } };
    const { hook, startPrint, setLabelContext } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.printAsIs(ROLL);
    expect(setLabelContext).toHaveBeenLastCalledWith(undefined);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, null, { copies: 1 });
  });

  it('tercih 1 → Müşterisiz 1 kopya, stok bağlamı', async () => {
    mockBlob = { tambur: { reprintCopies: 1 } };
    const { hook, startPrint, setLabelContext } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.reprintLabelStock(ROLL);
    expect(setLabelContext).toHaveBeenLastCalledWith({ stock: true });
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, null, { copies: 1 });
  });

  it('tercih yok → adet gitmez, rozet sistem adedi ×2', async () => {
    mockBlob = {};
    const { hook, startPrint } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(2));
    hook.result.current.printAsIs(ROLL);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, null, { copies: undefined });
  });

  it('yeni doğan topun ilk müşterisiz basımı tercih olsa da adetsiz', async () => {
    mockBlob = { tambur: { reprintCopies: 1 } };
    const { hook, startPrint } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.printStock(ROLL);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, null, { copies: undefined });
  });
});
