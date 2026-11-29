// Çuval deposu ve sevkiyat dökümü tablo sütunları (ortak VeriTablosu). Hücre metni görünüm katmanında
// (`lib/stok-cuval`) fabrikanın sayısından biçimlenir; burada yalnız sütun beyanı var.
import type { TableRow } from "../../lib/stok-cuval";
import type { TabloSutunu } from "./model";

const sutun = (anahtar: string, etiket: string, tur: TabloSutunu<TableRow>["tur"], extra: Partial<TabloSutunu<TableRow>> = {}): TabloSutunu<TableRow> => ({
  anahtar, etiket, tur, deger: (r) => r.hucre[anahtar] ?? "", ...extra,
});

export const CUVAL_DEPOSU_SUTUNLARI: readonly TabloSutunu<TableRow>[] = [
  sutun("cuvalNo", "Çuval", "metin", { sabit: true }),
  sutun("cari", "Müşteri", "metin", { genislik: 2 }),
  sutun("kumas", "Kumaş", "metin", { genislik: 2 }),
  sutun("top", "Top", "sayi"),
  sutun("metre", "Metre", "sayi"),
  sutun("kg", "Kg", "sayi"),
  sutun("yasGun", "Yaş (gün)", "sayi"),
  sutun("durum", "Durum", "metin", { genislik: 1.5 }),
  sutun("parti", "Sevk partisi", "metin", { genislik: 1.5 }),
  sutun("karisik", "Etiket", "metin", { genislik: 1.5 }),
];

export const CUVAL_TOP_SUTUNLARI: readonly TabloSutunu<TableRow>[] = [
  sutun("topNo", "Top no", "metin", { sabit: true }),
  sutun("urun", "Kumaş", "metin", { genislik: 2 }),
  sutun("renk", "Renk", "metin"),
  sutun("en", "En (cm)", "sayi"),
  sutun("kalite", "Kalite", "metin"),
  sutun("metre", "Metre", "sayi"),
  sutun("etiket", "Etiket müşterisi", "metin", { genislik: 1.5 }),
];

/** Sevkiyat dökümünde top: aynı sütunlar + iade/çuvalda değil durumu (BRÜT içerikte kalır). */
export const SEVK_TOP_SUTUNLARI: readonly TabloSutunu<TableRow>[] = [...CUVAL_TOP_SUTUNLARI, sutun("durum", "Durum", "metin", { genislik: 1.5 })];

export const SEVK_CUVAL_SUTUNLARI: readonly TabloSutunu<TableRow>[] = [
  sutun("cuvalNo", "Çuval", "metin", { sabit: true }),
  sutun("sira", "Sıra", "sayi"),
  sutun("top", "Top", "sayi"),
  sutun("metre", "Metre", "sayi"),
  sutun("kg", "Kg", "sayi"),
  sutun("iade", "İade (dahil)", "metin", { genislik: 1.5 }),
];
