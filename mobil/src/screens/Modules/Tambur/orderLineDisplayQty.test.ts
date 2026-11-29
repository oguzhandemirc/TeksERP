// Tambur sipariş modalı "planlanan pay" — tek kaynak yardımcı. Alan yok (eski backend) ya da
// 0/negatif/NaN → pay yok (bugünkü görünüm). Negatif sonda: yüklemden `> 0` düşürülünce
// "0 / negatif" vakası kırmızıya düşer.
import { PLANNED_QTY_LABEL, plannedQtyOf, totalPlannedQty } from './orderLineDisplayQty';

describe('plannedQtyOf', () => {
  it('pay > 0 → metre', () => {
    expect(plannedQtyOf({ plannedQty: 250 })).toBe(250);
    expect(plannedQtyOf({ plannedQty: 120.5 })).toBe(120.5);
  });

  it('null / alan yok (eski backend) → null', () => {
    expect(plannedQtyOf({ plannedQty: null })).toBeNull();
    expect(plannedQtyOf({})).toBeNull();
  });

  it('NEGATİF: 0 / negatif / NaN / Infinity pay sayılmaz', () => {
    for (const p of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(plannedQtyOf({ plannedQty: p })).toBeNull();
    }
  });
});

describe('totalPlannedQty', () => {
  it('karışık satırlar: yalnız paylı satırlar toplanır', () => {
    const orders = [
      { lines: [{ plannedQty: 400 }, { plannedQty: null }] },
      { lines: [{}, { plannedQty: 120.5 }, { plannedQty: 0 }] },
    ];
    expect(totalPlannedQty(orders)).toBe(520.5);
  });

  it('hiç pay yok → null (başlıkta toplam yazılmaz)', () => {
    expect(totalPlannedQty([{ lines: [{ plannedQty: null }, {}] }])).toBeNull();
    expect(totalPlannedQty([])).toBeNull();
  });

  it('etiket "Planlanan pay" — "karşılandı" denmez', () => {
    expect(PLANNED_QTY_LABEL).toBe('Planlanan pay');
    expect(PLANNED_QTY_LABEL).not.toMatch(/karşıla/i);
  });
});
