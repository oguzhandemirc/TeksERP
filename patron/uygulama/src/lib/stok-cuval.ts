// Stok kalem/top (`stok-kalem`), çuval deposu (`cuval-deposu`) ve sevkiyat dökümü (`sevkiyat-icerigi`) — SAF görünüm
// okuyucuları. Bütün sayılar fabrikanın (toplam, çuval başına top/metre, BRÜT sevk); burada yalnız metin kurulur.
import { formatDate } from "./format";
import { UNIT } from "./labels/uretim";
import { arr, num, obj, qty, str } from "../ui/pano/read";

export const STOK_BOLUMLERI = [
  { key: "bitmis", label: "Bitmiş" },
  { key: "ham", label: "Ham" },
] as const;
export type StokBolum = (typeof STOK_BOLUMLERI)[number]["key"];

export const isStokBolum = (v: unknown): v is StokBolum => v === "ham" || v === "bitmis";

const m = (v: unknown): string => `${qty(v)} ${UNIT.metre}`;
const t = (v: unknown): string => `${qty(v)} ${UNIT.top}`;
const gun = (v: unknown): string | null => (num(v) === null ? null : `${qty(v)} ${UNIT.gun}`);
const join = (parts: readonly (string | null | undefined)[]): string => parts.filter((p): p is string => !!p).join(" · ");

export interface Row {
  readonly key: string;
  readonly title: string;
  readonly value: string;
  readonly lines: readonly string[];
}

/** Bitmiş kalemin adı: kumaş + en + renk + kat (ham kalemde yalnız kumaş). */
function kalemTitle(k: Record<string, unknown>): string {
  const en = num(k.en);
  return join([str(k.urun) ?? "—", en === null ? null : `${qty(en)} cm`, str(k.renk), str(k.kat)]);
}

export interface StockKalemView {
  readonly totalText: string;
  readonly rows: readonly Row[];
  readonly sinirli: boolean;
  readonly emanetText: string | null;
}

/** `stok-kalem` bölümü → kalem satırları (sıra fabrikanın). Veri yoksa `null` (eski fabrika). */
export function stockKalemView(veri: unknown, bolum: StokBolum): StockKalemView | null {
  const d = obj(veri);
  if (d.ham === undefined || d.bitmis === undefined) return null;
  const s = obj(d[bolum]);
  const e = d.emanet === undefined ? null : obj(d.emanet);
  return {
    totalText: `${m(s.toplamMetre)} · ${t(s.toplamTop)}`,
    rows: arr(s.kalemler).map((k) => ({
      key: String(k.anahtar),
      title: kalemTitle(k),
      value: m(k.metre),
      lines: [join([t(k.top), gun(k.enEskiGun) ? `en eski ${gun(k.enEskiGun)}` : null])],
    })),
    sinirli: s.toplarKirpildi === true,
    emanetText: e ? `Müşteri malı (emanet) ayrı: ${m(bolum === "ham" ? e.hamMetre : e.bitmisMetre)} · ${t(bolum === "ham" ? e.hamTop : e.bitmisTop)}` : null,
  };
}

export interface KalemRollsView {
  readonly title: string;
  readonly summary: string;
  readonly rows: readonly Row[];
  /** Fabrika top dizisini kırptı ve bu kalemin topları eksik olabilir. */
  readonly eksik: boolean;
}

/** Kalemin raf topları (en yaşlı önce, fabrika sırası). Kalem bulunmazsa `null`. */
export function kalemRollsView(veri: unknown, bolum: StokBolum, anahtar: string): KalemRollsView | null {
  const s = obj(obj(veri)[bolum]);
  const k = arr(s.kalemler).find((x) => String(x.anahtar) === anahtar);
  if (!k) return null;
  const rows = arr(s.toplar).filter((r) => String(r.kalem) === anahtar).map((r) => ({
    key: String(r.id),
    title: str(r.topNo) ?? "Barkodsuz top",
    value: m(r.metre),
    lines: [join([str(r.depo), str(r.parti) ? `parti ${str(r.parti)}` : null, num(r.kg) === null ? null : `${qty(r.kg)} kg`, gun(r.gun) ? `${gun(r.gun)}dür rafta` : null]) || "—"],
  }));
  return { title: kalemTitle(k), summary: `${m(k.metre)} · ${t(k.top)}`, rows, eksik: s.toplarKirpildi === true && rows.length < (num(k.top) ?? 0) };
}

export const UNIT_KIND_LABEL: Readonly<Record<string, string>> = { SACK: "Çuval", CART: "Araba", BULK: "Dökme" };

function unitTitle(c: Record<string, unknown>): string {
  const kind = str(c.tur) ?? "SACK";
  if (kind === "SACK") return str(c.cuvalNo) ?? "—";
  return join([UNIT_KIND_LABEL[kind] ?? kind, str(c.etiket) ?? str(c.cuvalNo)]);
}

/** Ortak veri tablosu satırı: `id` + sütun anahtarı → biçimli hücre metni (hesap yok). */
export interface TableRow {
  readonly id: string;
  readonly hucre: Readonly<Record<string, string>>;
}

/** Sevk partisi yaftası (rezervasyon değil): "ad (kod) · ambalaj N"; partisizde `null`. */
function partiText(c: Record<string, unknown>): string | null {
  const ad = str(c.partiAdi);
  if (!ad) return null;
  const kod = str(c.partiKodu);
  const amb = num(c.ambalajNo);
  return join([kod && kod !== ad ? `${ad} (${kod})` : ad, c.partiDurumu === "CLOSED" ? "kapalı" : null, amb === null ? null : `ambalaj ${qty(amb)}`]);
}

const kumasText = (c: Record<string, unknown>): string | null => {
  const k = Array.isArray(c.kumaslar) ? c.kumaslar.filter((x): x is string => typeof x === "string") : [];
  if (k.length === 0) return null;
  return k.length <= 2 ? k.join(", ") : `${k.slice(0, 2).join(", ")} +${k.length - 2}`;
};

const durumText = (c: Record<string, unknown>): string => (c.durum === "SEVKE_ATANDI" ? `Sevkiyatta ${str(c.sevkiyatNo) ?? ""}`.trim() : "Depoda");
const kgText = (v: unknown): string => (num(v) === null ? "" : `${qty(v)} kg`);
/** Etiketi çuval carisinden farklı top sayısı (fabrika saydı); yoksa `null`. */
const karisikText = (c: Record<string, unknown>): string | null => (num(c.etiketFarkliTop) ? `${qty(c.etiketFarkliTop)} top başka etiketli` : null);

export interface SackDepotRow extends Row, TableRow {
  readonly assigned: boolean;
  readonly karisik: boolean;
}

export interface SackDepotView {
  readonly summary: string;
  readonly detail: string;
  readonly customers: readonly Row[];
  readonly sacks: readonly SackDepotRow[];
  readonly sinirli: boolean;
}

/** `cuval-deposu` → özet + cari kovaları + birimler. Veri yoksa `null`. */
export function sackDepotView(veri: unknown, cariKartId?: string | null): SackDepotView | null {
  const d = obj(veri);
  if (d.ozet === undefined) return null;
  const o = obj(d.ozet);
  const all = arr(d.cuvallar);
  const sacks = cariKartId === undefined ? all : all.filter((c) => (c.cariKartId ?? null) === cariKartId);
  return {
    summary: `${qty(o.cuval)} çuval · ${t(o.top)} · ${m(o.metre)}`,
    detail: join([num(o.kg) === null ? null : `${qty(o.kg)} kg (${qty(o.tartiliCuval)}/${qty(o.cuval)} tartılı)`, num(o.sevkeAtanan) ? `${qty(o.sevkeAtanan)} çuval sevkiyata atandı` : null]) || "Tartılı çuval yok",
    customers: arr(d.cariler).map((c) => ({
      key: String(c.cariKartId ?? "none"),
      title: str(c.ad) ?? "—",
      value: `${qty(c.cuval)} çuval`,
      lines: [join([t(c.top), m(c.metre)])],
    })),
    sacks: sacks.map((c) => ({
      key: String(c.id),
      id: String(c.id),
      title: unitTitle(c),
      value: m(c.metre),
      lines: [
        join([str(c.cari) ?? "Müşterisiz", t(c.top), num(c.kg) === null ? null : `${qty(c.kg)} kg`, c.durum === "SEVKE_ATANDI" ? `sevkiyat ${str(c.sevkiyatNo) ?? ""}`.trim() : formatDate(c.olusturulma)]),
        join([kumasText(c), gun(c.yasGun) ? `${gun(c.yasGun)}lük` : null, partiText(c), karisikText(c)]),
      ].filter((l) => l !== ""),
      assigned: c.durum === "SEVKE_ATANDI",
      karisik: (num(c.etiketFarkliTop) ?? 0) > 0,
      hucre: {
        cuvalNo: unitTitle(c), cari: str(c.cari) ?? "Müşterisiz", kumas: kumasText(c) ?? "", top: qty(c.top), metre: qty(c.metre), kg: kgText(c.kg),
        yasGun: num(c.yasGun) === null ? "" : qty(c.yasGun), durum: durumText(c), parti: partiText(c) ?? "", olusturulma: formatDate(c.olusturulma),
        karisik: karisikText(c) ?? "",
      },
    })),
    sinirli: d.kirpildi === true,
  };
}

export interface RollRow extends Row, TableRow {
  /** Etiketi çuval carisinden farklı (fabrika işareti). */
  readonly farkli: boolean;
}

export interface SackDetailView {
  readonly title: string;
  readonly summary: string;
  readonly info: string;
  /** Kumaş · yaş · sevk partisi · karışık etiket (boşsa `null`). */
  readonly extra: string | null;
  readonly rolls: readonly RollRow[];
}

const rollLine = (r: Record<string, unknown>): string => {
  const en = num(r.en);
  return join([str(r.urun), str(r.renk), en === null ? null : `${qty(en)} cm`, str(r.kat), str(r.kalite) ? `kalite ${str(r.kalite)}` : null]) || "—";
};

/** Top tablo hücreleri (çuval deposu ve sevkiyat dökümü aynı sütunları kullanır). */
const rollCells = (r: Record<string, unknown>): Record<string, string> => ({
  topNo: str(r.topNo) ?? "Barkodsuz top", urun: str(r.urun) ?? "", renk: str(r.renk) ?? "", en: num(r.en) === null ? "" : qty(r.en),
  kalite: str(r.kalite) ?? "", metre: qty(r.metre), etiket: str(r.etiketMusteri) ?? "",
});

/** Tek birim + topları; bulunmazsa `null` (sevk edildi ya da kırpıldı). */
export function sackDetailView(veri: unknown, id: string): SackDetailView | null {
  const c = arr(obj(veri).cuvallar).find((x) => String(x.id) === id);
  if (!c) return null;
  return {
    title: unitTitle(c),
    summary: `${t(c.top)} · ${m(c.metre)}${num(c.kg) === null ? "" : ` · ${qty(c.kg)} kg`}`,
    info: join([str(c.cari) ?? "Müşterisiz", str(c.sube), c.durum === "SEVKE_ATANDI" ? `sevkiyata atandı ${str(c.sevkiyatNo) ?? ""}`.trim() : "depoda", formatDate(c.olusturulma)]),
    extra: join([kumasText(c), gun(c.yasGun) ? `${gun(c.yasGun)}lük` : null, partiText(c) ? `parti ${partiText(c)}` : null, karisikText(c)]) || null,
    rolls: arr(c.toplar).map((r) => ({
      key: String(r.id), id: String(r.id), title: str(r.topNo) ?? "Barkodsuz top", value: m(r.metre),
      lines: [join([rollLine(r), r.etiketFarkli === true && str(r.etiketMusteri) ? `etiket ${str(r.etiketMusteri)}` : null])],
      farkli: r.etiketFarkli === true, hucre: rollCells(r),
    })),
  };
}

export type ContentRoll = Row & TableRow & { readonly iade: boolean; readonly yok: boolean };

export interface ContentSack extends TableRow {
  readonly key: string;
  readonly title: string;
  readonly value: string;
  readonly line: string;
  readonly rolls: readonly ContentRoll[];
}

export interface ShipmentContentView {
  readonly summary: string;
  readonly detail: string | null;
  readonly sacks: readonly ContentSack[];
  readonly loose: readonly ContentRoll[];
}

const contentRoll = (r: Record<string, unknown>): ContentRoll => ({
  key: String(r.id),
  id: String(r.id),
  title: str(r.topNo) ?? "Barkodsuz top",
  value: m(r.metre),
  lines: [join([rollLine(r), r.iade === true ? `iade ${formatDate(r.iadeTarihi)}` : null, r.yok === true ? "çuvalda değil" : null])],
  iade: r.iade === true,
  yok: r.yok === true,
  hucre: { ...rollCells(r), durum: r.iade === true ? `İade ${formatDate(r.iadeTarihi)}` : r.yok === true ? "Çuvalda değil" : "" },
});

/** `sevkiyat-icerigi` kaydı → özet + çuvallar (BRÜT; iade satırı rozetli). Alan yoksa `null`. */
export function shipmentContentView(kayit: unknown): ShipmentContentView | null {
  const k = obj(kayit);
  if (k.ozet === undefined) return null;
  const o = obj(k.ozet);
  return {
    summary: `${qty(o.cuval)} çuval · ${t(o.top)} · ${m(o.metre)}`,
    detail: join([num(o.kg) ? `${qty(o.kg)} kg (${qty(o.tartiliCuval)}/${qty(o.cuval)} tartılı)` : null, num(o.iadeTop) ? `${t(o.iadeTop)} iade (${m(o.iadeMetre)}) dahil — brüt` : null]) || null,
    sacks: arr(k.cuvallar).map((c) => ({
      key: String(c.id),
      id: String(c.id),
      title: join([unitTitle(c), str(c.sira) ? `#${str(c.sira)}` : null]),
      value: m(c.metre),
      line: join([t(c.top), num(c.kg) === null ? null : `${qty(c.kg)} kg`, num(c.iadeTop) ? `${qty(c.iadeTop)} iade` : null]),
      rolls: arr(c.toplar).map(contentRoll),
      hucre: {
        cuvalNo: unitTitle(c), sira: str(c.sira) ?? "", top: qty(c.top), metre: qty(c.metre), kg: kgText(c.kg),
        iade: num(c.iadeTop) ? `${t(c.iadeTop)} · ${m(c.iadeMetre)}` : "",
      },
    })),
    loose: arr(k.cuvalsizToplar).map(contentRoll),
  };
}
