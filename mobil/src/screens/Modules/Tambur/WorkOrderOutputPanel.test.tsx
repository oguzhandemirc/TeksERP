// =============================================================================
// Bekçi: Tambur "Bu işten çıkanlar" satırı 1. kalite DIŞINDAKİ kaliteyi rozetle
// gösterir ve yazıcı tuşu kullanıcının tekrar basma adedini taşır.
// =============================================================================
// Rozet (Adnan da35932f portu): 2. kalite ve fire rozetli, 1. kalite rozetsiz,
// etiketi HİÇ basılmamış topta da rozet var; katalog boşken rozet yok. Kararı rol
// verir (kod literali değil): katalogdaki kodlar kurguya özel uydurma adlardır.
// Adet (Adnan 09f0dc6b portu): tercih yoksa kısa dokunuş adet GÖNDERMEZ, rozet
// sistem adedini gösterir; tercih varsa o adedi gönderir; basılı tut → panel →
// "Kaydet ve bas" taze blob'u okuyup diğer alanları koruyarak yazar ve basar.
// Negatif sondalar (elle ölçüldü): rozet bloğu kaldırılınca rozet beklentileri;
// onPrint'e `reprint.copies` yerine undefined verilince "tercih 2 → 2" kırmızı.
// =============================================================================
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithPaper } from '../../../test/render';
import WorkOrderOutputPanel from './WorkOrderOutputPanel';
import { nonFirstGradeBadge } from '../../../utils/qualityRole';
import type { QualityGrade, Roll } from '../../../types/models';
import { palette } from '../../../theme/tokens';

const mockRecent = jest.fn();
jest.mock('../../../services/tambur.service', () => ({
  tamburService: { recentOutputRolls: (...a: unknown[]) => mockRecent(...a) },
}));
jest.mock('../../../store/deviceSettingsStore', () => ({
  useDeviceSettingsStore: (sel: (s: unknown) => unknown) =>
    sel({ tamburOutputCollapsed: false, setTamburOutputCollapsed: () => undefined }),
}));
jest.mock('../../../store/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { userId: 'u-1' }, token: 't' }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ data: { labelCopiesSource: 'GLOBAL', labelCopies: 3 } }),
}));
let mockBlob: Record<string, unknown> = {};
const mockSave = jest.fn(async (b: Record<string, unknown>) => b);
jest.mock('../../../services/preferences.service', () => ({
  preferencesService: {
    get: jest.fn(async () => mockBlob),
    save: (b: Record<string, unknown>) => mockSave(b),
  },
}));

// Kurgu katalog: kod adları bilerek uydurma — rozet kararı ROLDEN gelmeli.
const grades = [
  { id: 'g1', code: 'K-BIR', name: 'Birinci', color: palette.emerald[500], role: 'FIRST', isActive: true },
  { id: 'g2', code: 'K-IKI', name: 'Alt kalite', color: palette.amber[500], role: 'SECOND', isActive: true },
  { id: 'g3', code: 'K-FR', name: 'Fire', color: palette.red[500], role: 'SCRAP', isActive: true },
] as unknown as QualityGrade[];

const roll = (id: string, barcode: string, qualityGrade: string, printed: boolean) =>
  ({
    id,
    barcode,
    qualityGrade,
    status: 'WAREHOUSE',
    initialQty: 50,
    createdAt: '2026-12-07T10:00:00.000Z',
    labelPrintedAt: printed ? '2026-12-07T10:00:05.000Z' : null,
  }) as unknown as Roll;

beforeEach(() => {
  mockBlob = {};
  mockSave.mockClear();
  mockRecent.mockReset();
  mockRecent.mockResolvedValue({
    success: true,
    data: [
      roll('r-first', 'F0001', 'K-BIR', false),
      roll('r-second-raw', 'F0002', 'K-IKI', false),
      roll('r-scrap-raw', 'F0003', 'K-FR', false),
      roll('r-second-printed', 'F0004', 'K-IKI', true),
    ],
  });
});

describe('nonFirstGradeBadge', () => {
  it('1. kalitede rozet yok, diğerleri rozetli, renk katalogdan', () => {
    expect(nonFirstGradeBadge(grades, 'K-BIR')).toBeNull();
    expect(nonFirstGradeBadge(grades, 'K-IKI')).toEqual({ code: 'K-IKI', color: palette.amber[500] });
    expect(nonFirstGradeBadge(grades, 'K-FR')).toEqual({ code: 'K-FR', color: palette.red[500] });
  });
  it('kalitesiz topta ve katalog boşken rozet yok', () => {
    expect(nonFirstGradeBadge(grades, null)).toBeNull();
    expect(nonFirstGradeBadge([], 'K-IKI')).toBeNull();
  });
});

describe('WorkOrderOutputPanel kalite rozeti', () => {
  it('2. kalite ve fire rozetli (etiketsiz dahil), 1. kalite rozetsiz', async () => {
    renderWithPaper(<WorkOrderOutputPanel workOrderId="wo-1" grades={grades} onPrint={jest.fn()} onUndo={jest.fn()} />);
    await screen.findByText('F0001');
    expect(screen.queryByTestId('wo-output-grade-r-first')).toBeNull();
    expect(screen.getByTestId('wo-output-grade-r-second-raw')).toBeTruthy();
    expect(screen.getByTestId('wo-output-grade-r-scrap-raw')).toBeTruthy();
    expect(screen.getByTestId('wo-output-grade-r-second-printed')).toBeTruthy();
    expect(screen.getAllByText('K-IKI')).toHaveLength(2);
  });

  it('katalog verilmezse hiçbir satır rozet almaz', async () => {
    renderWithPaper(<WorkOrderOutputPanel workOrderId="wo-1" onPrint={jest.fn()} onUndo={jest.fn()} />);
    await screen.findByText('F0002');
    expect(screen.queryByTestId('wo-output-grade-r-second-raw')).toBeNull();
  });
});

describe('WorkOrderOutputPanel tekrar basma adedi', () => {
  it('tercih yok → kısa dokunuş adet göndermez, rozet sistem adedi ×3, ipucu görünür', async () => {
    const onPrint = jest.fn();
    renderWithPaper(<WorkOrderOutputPanel workOrderId="wo-1" grades={grades} onPrint={onPrint} onUndo={jest.fn()} />);
    await screen.findByText('F0001');
    expect(screen.getByTestId('wo-output-copies-r-first')).toHaveTextContent('×3');
    expect(screen.getByTestId('reprint-copies-hint')).toBeTruthy();
    fireEvent.press(screen.getByTestId('wo-output-print-r-first'));
    expect(onPrint).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r-first' }), undefined);
  });

  it('tercih 2 → kısa dokunuş 2 adet, ipucu yok', async () => {
    mockBlob = { tambur: { reprintCopies: 2 } };
    const onPrint = jest.fn();
    renderWithPaper(<WorkOrderOutputPanel workOrderId="wo-1" grades={grades} onPrint={onPrint} onUndo={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r-first')).toHaveTextContent('×2'));
    expect(screen.queryByTestId('reprint-copies-hint')).toBeNull();
    fireEvent.press(screen.getByTestId('wo-output-print-r-first'));
    expect(onPrint).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r-first' }), 2);
  });

  it('basılı tut → panel; "Kaydet ve bas" diğer alanları koruyarak yazar ve o adetle basar', async () => {
    mockBlob = { theme: 'dark', tambur: { other: true } };
    const onPrint = jest.fn();
    renderWithPaper(<WorkOrderOutputPanel workOrderId="wo-1" grades={grades} onPrint={onPrint} onUndo={jest.fn()} />);
    await screen.findByText('F0002');
    fireEvent(screen.getByTestId('wo-output-print-r-second-raw'), 'longPress');
    expect(await screen.findByTestId('reprint-copies-panel')).toBeTruthy();
    fireEvent.press(screen.getByTestId('reprint-copies-minus'));
    fireEvent.press(screen.getByTestId('reprint-copies-minus'));
    fireEvent.press(screen.getByTestId('reprint-copies-save-print'));
    await waitFor(() => expect(onPrint).toHaveBeenCalledWith(expect.objectContaining({ id: 'r-second-raw' }), 1));
    expect(mockSave).toHaveBeenCalledWith({ theme: 'dark', tambur: { other: true, reprintCopies: 1 } });
  });
});
