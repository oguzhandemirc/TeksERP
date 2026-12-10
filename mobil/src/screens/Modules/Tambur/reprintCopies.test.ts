// Tekrar basma adedi saf mantığı: tercih okuma/yazma (blob korunur), sistem adedi
// (sunucunun GLOBAL/STATION çözüm sırası), giriş doğrulama ve adım.
import {
  checkCopiesInput,
  effectiveReprintCopies,
  readReprintCopiesPref,
  sanitizeCopiesText,
  stepCopies,
  systemReprintCopies,
  withReprintCopiesPref,
} from './reprintCopies';

describe('readReprintCopiesPref', () => {
  it('geçerli tercih okunur; yok/bozuk/aralık dışı → null', () => {
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 2 } })).toBe(2);
    expect(readReprintCopiesPref({})).toBeNull();
    expect(readReprintCopiesPref(null)).toBeNull();
    expect(readReprintCopiesPref({ tambur: [] })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 0 } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 6 } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 1.5 } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: '2' } })).toBeNull();
  });
});

describe('withReprintCopiesPref', () => {
  it('diğer alanlar korunur; null tercihi kaldırır', () => {
    const blob = { theme: 'dark', moduleOrder: ['a'], tambur: { other: 1, reprintCopies: 4 } };
    expect(withReprintCopiesPref(blob, 2)).toEqual({ theme: 'dark', moduleOrder: ['a'], tambur: { other: 1, reprintCopies: 2 } });
    expect(withReprintCopiesPref(blob, null)).toEqual({ theme: 'dark', moduleOrder: ['a'], tambur: { other: 1 } });
    expect(blob.tambur.reprintCopies).toBe(4); // girdi değişmez
    expect(withReprintCopiesPref(undefined, 1)).toEqual({ tambur: { reprintCopies: 1 } });
  });
});

describe('systemReprintCopies', () => {
  it('GLOBAL → genel adet (istasyon varsayılanı yok sayılır)', () => {
    expect(systemReprintCopies('GLOBAL', 4, 3)).toBe(3);
    expect(systemReprintCopies(undefined, 4, 3)).toBe(3);
  });
  it('STATION → istasyon varsayılanı > genel', () => {
    expect(systemReprintCopies('STATION', 4, 3)).toBe(4);
    expect(systemReprintCopies('STATION', null, 3)).toBe(3);
  });
  it('bayrak gelmediyse sunucu kod varsayılanı 2', () => {
    expect(systemReprintCopies(undefined, null, undefined)).toBe(2);
  });
});

describe('effectiveReprintCopies', () => {
  it('tercih varsa o adet gönderilir; yoksa adet gitmez, rozet sistem adedi', () => {
    expect(effectiveReprintCopies(1, 3)).toEqual({ shown: 1, copies: 1, source: 'user' });
    expect(effectiveReprintCopies(null, 3)).toEqual({ shown: 3, copies: undefined, source: 'system' });
  });
});

describe('giriş', () => {
  it('sanitize yalnız rakam, en çok 2 hane', () => {
    expect(sanitizeCopiesText('a1b2c3')).toBe('12');
  });
  it('doğrulama Türkçe neden döner', () => {
    expect(checkCopiesInput('')).toEqual({ ok: false, reason: 'Adet yazın' });
    expect(checkCopiesInput('0')).toEqual({ ok: false, reason: 'En az 1 adet' });
    expect(checkCopiesInput('6')).toEqual({ ok: false, reason: 'En çok 5 adet' });
    expect(checkCopiesInput('3')).toEqual({ ok: true, copies: 3 });
  });
  it('adım tavanlara kıstırılır, geçersiz metinde yedekten başlar', () => {
    expect(stepCopies('5', 1, 2)).toBe('5');
    expect(stepCopies('1', -1, 2)).toBe('1');
    expect(stepCopies('', 1, 2)).toBe('3');
  });
});
