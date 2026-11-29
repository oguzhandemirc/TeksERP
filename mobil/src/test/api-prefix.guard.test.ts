/**
 * BEKÇİ — `apiClient` yolu `/api/` ile BAŞLAMAZ.
 *
 * `apiClient`in taban adresi (`store/baseUrlStore.ts`, Ayarlar'dan girilen adres dahil) ZATEN `/api` ile
 * biter; `'/api/scan/series'` yazılırsa istek `GET /api/api/scan/series` olur ve 404 döner. Saha vakası
 * (Adnan, 2026-11-15): okutma seri tablosu 404 aldı, tablet sessizce gömülü YEDEK tabloya düştü; resolve
 * hatayı yutup UNKNOWN döndü. Bizde aynı hata + `errorReport.ts` sabitinde ikinci örnek bulundu.
 *
 * Tarama TS AST ile: `apiClient.<yöntem>(yol, …)` ilk argümanı ve `apiClient.request({ url })`; düz metin,
 * şablonun baş parçası ve src altındaki `const AD = '...'` sabitine çözülen tanımlayıcı okunur.
 * Test dosyaları taranmaz (sahte yol kurarlar).
 *
 * NEGATİF SONDA (2026-11-29): `scanSeries.service.ts` yolu `'/api/scan/series'`e geri çevrilince ❌; geri
 * alındı. "sonda" vakası aynı tespiti her koşuda sentetik kaynakla kanıtlar (dedektör körleşirse kırmızı).
 */
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const SRC = path.resolve(__dirname, '..');
const YONTEMLER = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'request']);
const YASAK = /^\/?api(\/|$)/;

function kaynakDosyalari(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...kaynakDosyalari(p));
    else if (/\.(ts|tsx)$/.test(ent.name) && !/\.test\.(ts|tsx)$/.test(ent.name)) out.push(p);
  }
  return out;
}

/** Düz metin / şablon metnin SABİT baş parçası; çözülemiyorsa null. */
function basMetin(node: ts.Node, sabitler: Map<string, string>): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text;
  if (ts.isIdentifier(node)) return sabitler.get(node.text) ?? null;
  return null;
}

function urlAlani(obj: ts.Expression): ts.Expression | null {
  if (!ts.isObjectLiteralExpression(obj)) return null;
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && p.name.getText() === 'url') return p.initializer;
  }
  return null;
}

/** `const AD = '...'` sabitlerini toplar (tanımlayıcıyla verilen yol çözülebilsin diye). */
export function sabitleriTopla(dosyaAdi: string, kaynak: string, hedef: Map<string, string>): void {
  const sf = ts.createSourceFile(dosyaAdi, kaynak, ts.ScriptTarget.Latest, true);
  const ziyaret = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)) &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      hedef.set(node.name.text, node.initializer.text);
    }
    ts.forEachChild(node, ziyaret);
  };
  ziyaret(sf);
}

/** Körlük zemini: kaç `apiClient` yolu OKUNDU (çözülebilen sabit metin). */
let okunanYol = 0;

/** Kaynak metinde `/api/` önekli `apiClient` yollarını bulur (satır numarasıyla). */
export function cifteApiBul(dosyaAdi: string, kaynak: string, sabitler = new Map<string, string>()): string[] {
  const sf = ts.createSourceFile(dosyaAdi, kaynak, ts.ScriptTarget.Latest, true);
  const bulgular: string[] = [];
  const ziyaret = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'apiClient' &&
      YONTEMLER.has(node.expression.name.text) &&
      node.arguments.length > 0
    ) {
      const ilk = node.arguments[0]!;
      const yolDugumu = node.expression.name.text === 'request' ? urlAlani(ilk) : ilk;
      const metin = yolDugumu ? basMetin(yolDugumu, sabitler) : null;
      if (metin !== null) okunanYol += 1;
      if (metin !== null && YASAK.test(metin)) {
        const satir = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        bulgular.push(`${dosyaAdi}:${satir} → '${metin}'`);
      }
    }
    ts.forEachChild(node, ziyaret);
  };
  ziyaret(sf);
  return bulgular;
}

describe('apiClient yolu /api/ ile başlamaz (taban adres zaten /api ile biter)', () => {
  it('src altında hiçbir apiClient çağrısı /api/ önekli yol kullanmaz', () => {
    okunanYol = 0;
    const dosyalar = kaynakDosyalari(SRC).map((f) => ({ ad: path.relative(SRC, f), kaynak: fs.readFileSync(f, 'utf8') }));
    const sabitler = new Map<string, string>();
    for (const d of dosyalar) sabitleriTopla(d.ad, d.kaynak, sabitler);
    const bulgular = dosyalar.flatMap((d) => cifteApiBul(d.ad, d.kaynak, sabitler));
    expect(bulgular).toEqual([]);
    // Körlük zemini: "0 bulgu" ile "hiç bakılmadı" ayrımı; dedektör apiClient'i tanımaz hâle gelirse sayı çöker.
    expect(okunanYol).toBeGreaterThan(100);
  });

  it('sonda: dedektör bilinen hatalı biçimlerin hepsini yakalar', () => {
    const kaynak = [
      "const UC = '/api/hata-raporlari/istemci';",
      "apiClient.get<{ a: 1 }>('/api/scan/series');",
      'apiClient.post(`/api/destek/talepler/${id}/kapat`);',
      "apiClient.request({ method: 'GET', url: 'api/x' });",
      'apiClient.post(UC, {});',
      "apiClient.get('/scan/series');",
      'apiClient.get(`/destek/talepler/${id}`);',
      "apiClient.get(YOL.replace(/^\\/api/, ''));",
      "other.get('/api/discovery/identity');",
    ].join('\n');
    const sabitler = new Map<string, string>();
    sabitleriTopla('sonda.ts', kaynak, sabitler);
    expect(cifteApiBul('sonda.ts', kaynak, sabitler)).toHaveLength(4);
  });
});
