// Bildirim gelen kutusu tel tipleri — backend `services/notification-inbox.service.ts` (`toItem`, `inboxSummary`,
// `visibleCatalog`) ile birebir. Alan adları Türkçe çünkü uç sözleşmesi öyle (plan §5.6 F1).

export type NotificationClass = "ALARM" | "BILDIRIM";
export type NotificationSubtype = "OLAY" | "KOSUL" | null;
export type NotificationGroup =
  | "Sipariş" | "Üretim" | "Kalite" | "Sevkiyat" | "Fason" | "Stok" | "Finans" | "Dokuma" | "Sistem"
  | "Satış" | "Planlama" | "Depo" | "Satınalma" | "Mal Kabul" | "Bakım" | "Personel" | "Ana Veri" | "Yetki";
export type NotificationReason = "IZIN" | "TAKIPCI" | "OLUSTURAN" | "NOBET" | "LISTE" | "ALARM_ALICISI";
/** Sunucunun kabul ettiği sekmeler; `alarmlar` F2 (N2-ALARM) ile açılır. */
export type NotificationTab = "tumu" | "okunmamis" | "alarmlar" | "ertelenen";
export type SnoozeDuration = "1s" | "yarin-sabah" | "shift-sonu";

export interface NotificationItem {
  id: string;
  tur: string;
  sinif: NotificationClass;
  altTur: NotificationSubtype;
  grup: NotificationGroup;
  baslik: string;
  govde: string;
  /** Derin bağlantı (katalog `panelYol`u, yer tutucular doldurulmuş). */
  yol: string;
  konu: { tip: string; id: string };
  sayac: number;
  ilkAn: string;
  sonAn: string;
  neden: NotificationReason | string;
  okunduAn: string | null;
  erteleBitis: string | null;
  cozulduAn: string | null;
  /** Panel sesi: satırın masaüstü kanalı (sessiz saat dahil) ∧ kişinin ses ayarı — sunucu kararı; eski sunucu vermez → sessiz. */
  sesliMasaustu?: boolean;
}

export interface NotificationListResult {
  items: NotificationItem[];
  nextCursor: string | null;
  /** Liste ile AYNI where'den sayı (özet şeridi). */
  sayi: number;
  epoch: number;
  rev: number;
  alarmRev: number;
}

export type NotificationSummary =
  | { enabled: false }
  | {
      enabled: true; okunmamis: number; alarmAcik: number; epoch: number; rev: number; alarmRev: number;
      /** Süren vardiyanın bitişi (ISO) ya da null; eski backend göndermez → undefined. */
      vardiyaBitis?: string | null;
    };

export interface NotificationWaitResult {
  epoch: number;
  rev: number;
  alarmRev: number;
  degisti: boolean;
}

export interface NotificationCatalogKind {
  kod: string;
  ad: string;
  sinif: NotificationClass;
  altTur: NotificationSubtype;
  grup: NotificationGroup;
  kilit: "YOK" | "HER_ZAMAN" | "NOBETTE";
  kilitGerekcesi: string | null;
  /** Türün gönderildiği kanallar (F1+ sunucu); yoksa yalnız UYGULAMA varsayılır. */
  kanallar?: NotificationChannel[];
  /** Katalogda beyanlı kapsam süzgeçleri (N4-PANEL sunucusu); yoksa/null → süzgeç yok. */
  kapsam?: NotificationScopeDecl | null;
  /** "Yalnız önemliler" kümesi (S1, 2026-11-14); eski sunucu göndermez → false. */
  onemli?: boolean;
  /** Özet türü sıklığı; olay türünde null. */
  ozet?: "SAATLIK" | "VARDIYA" | "GUN_SONU" | "HAFTALIK" | null;
}

/** Katalog kapsam beyanı (`notification-catalog.ts` `kapsam`). */
export interface NotificationScopeDecl {
  yalnizTakip?: boolean;
  istasyonlar?: boolean;
  esik?: Record<string, { alan: string; yon: "ALT" | "UST" }>;
}

/** Kişisel kapsam değeri (sunucu `notificationScopeSchema`; yalnız daraltır). */
export interface NotificationScopeValue {
  yalnizTakip?: boolean;
  istasyonlar?: "BENIM" | string[];
  esik?: Record<string, number>;
}

/** `GET/PUT /ayarlar` — sessiz saat fabrika diliminde "SS:DD". */
export interface NotificationUserSettings {
  sessizBaslangic: string | null;
  sessizBitis: string | null;
  sessizKanallar: Array<"MASAUSTU" | "TABLET_SES" | "PATRON_PUSH">;
  ozetSaati: number | null;
  ses: boolean;
}

/** `POST /tercihler/onizleme` — haftalık tahmin (sunucu hesaplar). */
export interface NotificationPreferencePreview {
  haftalik: number;
  enCok: Array<{ kind: string; sayi: number }>;
  kaynak: "olcum" | "tahmin";
}

/** `POST /tercihler/varsayilana-don/onizleme` satırı. */
export interface NotificationResetRow extends NotificationPreferenceRow {
  ad: string;
  /** Profil tercih kilidi açıkken uygulama-içi satır döndürülemez (eski sunucu göndermez). */
  kilitli?: boolean;
}

/** Takip uçlarının kayıt türü (`/takip/:tur/:id`). */
export type FollowRecordType = "siparis" | "is-emri" | "dokuma-isi";

/** F4 tercih katmanı (N4-MOTOR) — sunucunun çözdüğü hücre (`resolvePreference`). */
export type NotificationChannel = "UYGULAMA" | "OZET" | "MASAUSTU" | "TABLET_SES" | "PATRON_PUSH";

export interface NotificationPreferenceCell {
  kind: string;
  kanallar: Array<{ kanal: NotificationChannel; durum: "ACIK" | "KAPALI" | "GIZLI"; kilit: boolean; kaynak: string; kapsam: unknown }>;
}

/** Profil tercih kilidi (`GET /tercihler`.tercihKilidi): birleşim — profillerden biri kilitliyse kilitli. */
export interface NotificationPrefsLock {
  kilitli: boolean;
  profiller: string[];
  kanallar: NotificationChannel[];
}

/** Kişinin kaydedilmiş sapma satırı (`GET /tercihler`.satirlar). */
export interface NotificationPreferenceRow {
  id: string;
  tur: string;
  kanal: NotificationChannel;
  acik: boolean;
  kapsam: unknown;
}

/** `PUT /tercihler` gövde öğesi (tam gövde; sunucu seyrek yazar). */
export interface NotificationPreferenceInput {
  tur: string;
  kanal: NotificationChannel;
  acik: boolean;
  kapsam?: unknown;
}

/** Tercih profilinin uygulandığı kanal (sunucu `PROFILE_CHANNELS`). */
export type NotificationProfileChannel = "UYGULAMA" | "MASAUSTU" | "PATRON_PUSH";

/** Hazır profil — tür kümesi sunucuda katalogdan türer (kişinin görebildikleriyle kesişik). */
export interface NotificationPresetProfile {
  kod: string;
  ad: string;
  aciklama: string;
  acik: string[];
}

/** Kişisel kayıtlı profil (kanaldan bağımsız tür seçimi). */
export interface NotificationPersonalProfile {
  id: string;
  ad: string;
  acik: string[];
  kapali: string[];
  olusturuldu: string;
  guncellendi: string;
}

/** `GET /tercihler/profiller` — `etkin` kayıtlı seçimle birebir eşleşenler ("hazir:KOD" | "kisisel:<id>"); boş = Özel. */
export interface NotificationProfilesView {
  kanal: NotificationProfileChannel;
  turSayisi: number;
  hazir: NotificationPresetProfile[];
  kisisel: NotificationPersonalProfile[];
  etkin: string[];
}
