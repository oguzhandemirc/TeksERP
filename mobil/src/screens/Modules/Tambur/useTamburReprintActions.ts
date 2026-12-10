// =============================================================================
// Tambur TEKRAR BASMA eylemleri — çıkmış topun etiketini yeniden basan her yol
// adedi buradan alır (kullanıcı tercihi; yoksa sistem adedi).
//
// Envanter (Tambur ekranı):
//   • "Bu işten çıkanlar" / "Çıkan etiketler" yazıcı tuşu → WorkOrderOutputPanel (aynı tek kaynak hook)
//   • "Çıkanlar" penceresi → önizleme "Bas" (şablon seçici dahil) → `printAsIs`
//   • "Çıkanlar" penceresi → "Müşterisiz (Stok)"               → `reprintLabelStock`
//   • etiket bilgisi düzeltildikten sonra "yeniden basılsın mı" → `printAsIs`
// Kapsam DIŞI (sistem adedi, bugünkü davranış):
//   • kesim/üretim anı baskısı (`startPrint(..., { auto: true })`, STATION seçicisi)
//   • yeni doğan toplar listesi (ilk basım) → `printStock`; "Yeni Etiket"/"Etiket kime?"
// =============================================================================
import type { Roll } from '../../../types/models';
import { useTamburReprintCopies } from './useTamburReprintCopies';

type PrintKind = 'ROLL_RAW' | 'ROLL_FINISHED' | null;

export interface TamburReprintDeps {
  startPrint: (roll: Roll, kind?: PrintKind, opts?: { auto?: boolean; copies?: number }) => void;
  setLabelContext: (ctx: { stock: true } | undefined) => void;
}

export function useTamburReprintActions({ startPrint, setLabelContext }: TamburReprintDeps) {
  const reprint = useTamburReprintCopies();

  /** Müşterisiz (stok) bas — `copies` verilmezse sistem adedi. */
  const printStock = (roll: Roll, copies?: number) => {
    setLabelContext({ stock: true });
    startPrint(roll, null, { copies });
  };

  return {
    /** Rozette gösterilecek adet (tercih ya da sistem adedi). */
    shownCopies: reprint.shown,
    /** Varolan etiketi AYNEN bas, "kime?" sorma — labelContext=undefined. */
    printAsIs: (roll: Roll) => {
      setLabelContext(undefined);
      startPrint(roll, null, { copies: reprint.copies });
    },
    /** Çıkmış topu müşterisiz yeniden bas — kişisel adet. */
    reprintLabelStock: (roll: Roll) => printStock(roll, reprint.copies),
    /** Yeni doğan topun İLK müşterisiz basımı — sistem adedi. */
    printStock: (roll: Roll) => printStock(roll),
  };
}
