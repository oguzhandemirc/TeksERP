// =============================================================================
// Bekçi: Tambur baskı adedi kaynakları ayrık kalır
// =============================================================================
// Kesim/üretim (auto) baskısı yalnız STATION seçicisini (`labelCopies.take()`)
// kullanır, kişisel tekrar basma adedini ALMAZ; yeniden basma yolları adedi tek
// kaynak `useTamburReprintActions`/`useTamburReprintCopies`ten alır. TamburScreen
// render edilemeyecek kadar büyük → kaynak düzeyinde ölçülür.
// Körlük zemini: auto çağrı sayısı ≥ 2 (kesim + manuel üretim); regex kayarsa 0 bulup geçmesin.
// Negatif sondalar (elle ölçüldü): kesim yolundaki `{ auto: true }` → `{ auto: true, copies: 1 }`
// yapılınca ilk test; ekranda yerel `const printAsIs =` yeniden tanımlanınca üçüncü test kırmızı.
// =============================================================================
import { readFileSync } from 'fs';
import { join } from 'path';

const src = readFileSync(join(__dirname, 'TamburScreen.tsx'), 'utf8');

/** `startPrint(` çağrılarının argüman metni (parantez dengeli). */
function startPrintCalls(text: string): string[] {
  const out: string[] = [];
  const re = /startPrint\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
    }
    out.push(text.slice(m.index, i));
  }
  return out;
}

function between(start: string, end: string): string {
  const a = src.indexOf(start);
  expect(a).toBeGreaterThanOrEqual(0);
  const b = src.indexOf(end, a);
  expect(b).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe('Tambur baskı adedi', () => {
  it('otomatik (kesim/üretim) çağrılar kişisel adet taşımaz', () => {
    const auto = startPrintCalls(src).filter((c) => c.includes('auto: true'));
    expect(auto.length).toBeGreaterThanOrEqual(2);
    for (const c of auto) expect(c).not.toMatch(/copies/);
  });

  it('ekranda adet taşıyan startPrint yalnız iki "çıkanlar" paneli', () => {
    const withCopies = startPrintCalls(src).filter((c) => /copies/.test(c));
    expect(withCopies).toEqual(['startPrint(r, null, { copies })', 'startPrint(r, null, { copies })']);
  });

  it('yeniden basma eylemleri tek kaynaktan; yerel kopya yok', () => {
    expect(src).toMatch(/useTamburReprintActions\(\{/);
    expect(src).not.toMatch(/const printAsIs = /);
    expect(src).not.toMatch(/const reprintLabelStock = /);
  });

  it('Çıkanlar penceresi tekrar basmaya, yeni doğan liste ilk basıma bağlı', () => {
    const recent = between('<RecentOutputModal', 'onUndone={');
    expect(recent).toMatch(/reprintCopies=\{shownCopies\}/);
    expect(recent).toMatch(/onPrint=\{\(roll\) => \{[\s\S]*?reprintLabel\(roll\);/);
    expect(recent).toMatch(/onPrintStock=\{\(roll\) => \{[\s\S]*?reprintLabelStock\(roll\);/);
    const fresh = between('rolls={pendingPrintRolls}', 'printingRollId=');
    expect(fresh).toMatch(/printStock\(roll\);/);
    expect(fresh).not.toMatch(/reprintLabel/);
  });
});
