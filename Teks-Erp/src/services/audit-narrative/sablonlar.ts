// =============================================================================
// AUDIT ANLATI ŞABLONLARI — satır → Türkçe cümle parçaları (izlenebilirlik B2)
// -----------------------------------------------------------------------------
// Anahtar önceliği "<tableName>:<event>" > "<tableName>:<action>" > yedek (`yedek.ts`).
// Şablon SAF işlevdir: `(satir, baglam) → Parca[]`; DB'ye gitmez, anlatı hiçbir yere yazılmaz.
// Kapsama `test_audit_anlati` cırcırıyla ölçülür (kodda yazılan çift ↔ şablon).
// =============================================================================

import type { TermCases } from "../../constants/terim";
import { kayitCekimi } from "../../constants/audit-isimler";
import { TERIM } from "../../constants/terim";
import type { AuditDetail } from "./ayrinti";
import { DETAIL_TEMPLATES } from "./ayrinti-sablonlar";

export type ParcaTuru = "kisi" | "kayit" | "deger" | "metin";
export interface Parca {
  t: ParcaTuru;
  text: string;
  ref?: { table: string; id: string };
}
export interface Anlati {
  parcalar: Parca[];
  metin: string;
}

/** Anlatıcının okuduğu satır alanları (liste/ayrıntı/işlem aynı biçim). */
export interface NarrativeRow {
  id: string;
  tableName: string;
  action: string;
  recordId: string;
  user?: { fullName?: string | null; username?: string | null } | null;
  changes?: unknown;
  /** `newData.event` — olay işareti (yoksa null). */
  event?: string | null;
  /** `newData`ın sabit anahtarlı alt kümesi (`ayrinti.ts`); `kind` şablon anahtarıdır. */
  ayrinti?: AuditDetail | null;
}

export interface Degisim {
  alan: string;
  eski: string;
  yeni: string;
  /** Sır alanı: değer ANLATIYA GİRMEZ. */
  gizli: boolean;
}

export interface Baglam {
  kisi: Parca;
  kayit: Parca;
  isim: TermCases;
  modul: string;
  degisimler: Degisim[];
  /** Şablonsuz olayın Türkçe etiketi (şablon olayı kendisi söylüyorsa null). */
  olay: string | null;
  /** UUID → ad (çözülmüş; ayrıntıdaki çuval kimlikleri dahil). */
  degerler: ReadonlyMap<string, string>;
}

export type Sablon = (s: NarrativeRow, b: Baglam) => Parca[];

export const m = (text: string): Parca => ({ t: "metin", text });
export const d = (text: string): Parca => ({ t: "deger", text });

/** "Ahmet Y., SP-1 siparişini" gövdesi. */
function subjectParts(b: Baglam, cekim: keyof TermCases): Parca[] {
  return b.kayit.text ? [b.kisi, m(", "), b.kayit, m(` ${b.isim[cekim]} `)] : [b.kisi, m(`, ${kayitCekimi(b.modul)[cekim]} `)];
}

function olayEki(b: Baglam): Parca[] {
  return b.olay ? [m(` (olay: ${b.olay})`)] : [];
}

/** Tek alan farkı cümlesi: "… siparişinin Termin tarihi alanını 18.10.2026 → 25.10.2026 yaptı". */
export function degisimCumlesi(b: Baglam): Parca[] {
  const ds = b.degisimler;
  if (ds.length === 1) {
    const c = ds[0]!;
    if (c.gizli) return [...subjectParts(b, "ilgi"), m(`${c.alan} alanını değiştirdi`)];
    return [...subjectParts(b, "ilgi"), m(`${c.alan} alanını `), d(c.eski), m(" → "), d(c.yeni), m(" yaptı")];
  }
  if (ds.length > 1) {
    const adlar = ds.slice(0, 3).map((c) => c.alan).join(", ");
    return [...subjectParts(b, "bulunma"), m(`${ds.length} alanı değiştirdi: ${adlar}${ds.length > 3 ? " …" : ""}`)];
  }
  return [...subjectParts(b, "belirtme"), m("düzenledi")];
}

export const olusturdu: Sablon = (_s, b) => [...subjectParts(b, "belirtme"), m("oluşturdu"), ...olayEki(b)];
export const duzenledi: Sablon = (_s, b) => [...degisimCumlesi(b), ...olayEki(b)];
export const sildi: Sablon = (_s, b) => [...subjectParts(b, "belirtme"), m("sildi"), ...olayEki(b)];

/** Olay şablonu: "<kişi>, <no> <isim çekimi> <fiil>". */
function olay(cekim: keyof TermCases, fiil: string): Sablon {
  return (_s, b) => [...subjectParts(b, cekim), m(fiil)];
}

/** Olay + (varsa) tek alan farkı. */
function olayFarkli(cekim: keyof TermCases, fiil: string): Sablon {
  return (s, b) => {
    const c = b.degisimler.length === 1 ? b.degisimler[0]! : null;
    const ek = c && !c.gizli ? [m(": "), d(c.eski), m(" → "), d(c.yeni)] : [];
    return [...olay(cekim, fiil)(s, b), ...ek];
  };
}

/** Oluştur/düzenle/sil üçlüsü şablonlu tablolar (isimleri `audit-isimler.ts`te). */
export const CUD_TABLOLARI = [
  "ORDER", "PURCHASE_ORDER", "ROLL", "WORK_ORDER", "WEAVING_ORDER", "PRODUCTION_PLAN", "SHIPMENT", "SACK", "BATCH",
  "CHEQUE", "INVOICE", "PAYMENT", "SUBCONTRACTOR_DISPATCH", "SUBCONTRACTOR_RECEIPT", "DIRECT_SHIPMENT", "CONSIGNMENT_DISPATCH", "WARPING_ORDER",
  "SWATCH", "MANIFEST", "TRAVELER_CARD", "STOCK_COUNT", "WARP_BEAM", "CUSTOMER", "SUBCONTRACTOR",
  "users", "devices", "system_settings",
  "WORK_ORDER_STEP", "MACHINE_STOP_EVENT", "MACHINE_COLLECTOR", "MACHINE_SPEC", "WORK_SESSION", "DOCUMENT_TEMPLATE",
  "TRAVELER_CARD_TEMPLATE", "NumberSeries", "packing_groups", "CHEQUE_DELIVERY_NOTE", "CREDENTIAL_RESET_REQUEST",
  "CUSTOMER_BRANCH", "CUSTOMER_COLOR_ALIAS", "DEFECT_TYPE", "FACTORY_TIMEZONE_PERIOD", "USER_QUICK_PIN", "USER_WEB_TOTP",
  "TRUSTED_DEVICE",
  "ITEM_PRICE", "WORK_ORDER_TARGET_VALUE",
  "LAB_TEST", "LAB_TEST_TYPE", "CUSTOMER_LAB_SPEC", "CERTIFICATE", "CERTIFICATE_FILE", "REPORT_CATEGORY",
  "REPORT_DEFINITION", "REPORT_DEFINITION_VERSION", "REPORT_PRESET", "REPORT_SHARE", "COST_PARAMETER_SET",
  "FINISHING_RATE", "WEFT_SPEC", "WEAVE_DESIGN", "WEAVE_DESIGN_IMAGE", "DRAWING_IN_PLAN", "ITEM", "PRODUCT_RECIPE", "YARN_COST_PRICE", "COST_FORMULA", "ROLL_INSPECTION", "FOUR_POINT_RULE_SET",
  "STANDARD_COST_VERSION", "NOTIFICATION_PROFILE", "NOTIFICATION_FACTORY_DEFAULT", "NOTIFICATION_PREFERENCE_PROFILE", "NOTIFICATION_PREFERENCE",
  "SALES_QUOTE", "PRICE_LIST",
  "CUSTOMER_DELIVERY_NOTE", "CUSTOMER_DELIVERY_NOTE_LINE", "DOCUMENT_SCAN", "ROLL_METER_READING", "DELIVERY_NOTE_ALIAS",
  "SENDER_TEMPLATE", "DELIVERY_NOTE_CUSTOMER_DEFAULT", "SUPPLIER_ITEM_CODE",
  "ROLL_METER_ACK", "ROLL_METER_STOCK_APPLY", "ROLL_CUSTOMER_CODE", "CUSTOMER_BARCODE_SERIES", "CARI_HOLD",
  "MACHINE", "MACHINE_COST_RATE", "SERVICE_CONSUMABLE_NORM", "EXPENSE_ALLOCATION", "SERVICE_ITEM",
  "CUSTOMER_CONSIGNEE", "BEAM_BODY_RETURN", "WARPING_BEAM_REJECTION", "WARPING_RECEIVE_DOC",
] as const;

const OLAY_SABLONLARI: Record<string, Sablon> = {
  // Terbiye iş emri
  "WORK_ORDER:SPLIT_SOURCE": olay("belirtme", "böldü"),
  "WORK_ORDER:SPLIT_TARGET": olay("belirtme", "bölmeyle oluşturdu"),
  "WORK_ORDER:TARGET_COLOR_CHANGED": olayFarkli("ilgi", "hedef rengini değiştirdi"),
  "WORK_ORDER:TARGET_WIDTH_CHANGED": olayFarkli("ilgi", "hedef enini değiştirdi"),
  "WORK_ORDER:TARGET_FOLD_CHANGED": olayFarkli("ilgi", "hedef kat tipini değiştirdi"),
  "WORK_ORDER:WORK_ORDER_LABEL_OVERRIDE": olay("ilgi", "etiket bilgisini değiştirdi"), // Gülkesim S5
  "WORK_ORDER:ORDER_LINK_ADDED": olay("yonelme", "sipariş bağladı"),
  "WORK_ORDER:ORDER_LINK_REMOVED": olay("ayrilma", "sipariş bağını kaldırdı"),
  "WORK_ORDER:ORDER_ALLOCATION_SET": olay("ilgi", "metresini siparişlere paylaştırdı"),
  "WORK_ORDER:PLANNING_NOTE_SET": olay("ilgi", "planlama notunu güncelledi"),
  "WORK_ORDER:PLANNING_NOTE_CLEARED": olay("ilgi", "planlama notunu temizledi"),
  "WORK_ORDER:ARCHIVED": olay("belirtme", "arşivledi"),
  // Top
  "ROLL:ARCHIVED": olay("belirtme", "arşivledi"),
  "ROLL:MANUAL_MOVE": olay("belirtme", "elle taşıdı"),
  get "ROLL:ROLL_DETACHED_FROM_WO"() { return olay("belirtme", `${TERIM.terbiyeIsEmri.cekimKucuk.ayrilma} ayırdı`); },
  "ROLL:CANCEL_RESTORED": olay("belirtme", "iptalden geri getirdi"),
  "ROLL:SUBCONTRACTOR_REMAINDER_RETURNED": olay("ilgi", "fason kalanını içeri aldı"),
  "ROLL:LABEL_TEXT_FIX": olay("ilgi", "etiket adını/rengini/parti nosunu düzeltti"),
  "ROLL:SHADE_SET": olay("ilgi", "ton grubunu değiştirdi"),
  "ROLL:ROLL_LABEL_EDIT": olay("ilgi", "etiketini elle düzenledi"),
  "ROLL:TAMBUR_UNDO_SINGLE": olay("ilgi", "tambur kaydını geri aldı"),
  "ROLL:ROLL_LABEL_TEMPLATE": olay("ilgi", "etiket şablonunu değiştirdi"),
  // Etiket seti (kayıt kimliği: genelde etiket türü, müşteride müşteri)
  "LABEL_TEMPLATE:SET_CONTEXT_DEFAULT": olay("belirtme", "bağlam varsayılanı yaptı"),
  "LABEL_TEMPLATE_GLOBAL_OPTION:SET_GLOBAL_LABEL_OPTIONS": olay("ilgi", "genel etiket setini düzenledi"),
  "CUSTOMER_LABEL_TEMPLATE_OPTION:SET_CUSTOMER_LABEL_OPTIONS": olay("ilgi", "etiket setini düzenledi"),
  // Etiket alıcısı (tambur emanet, 2026-11-10)
  "CUSTOMER_CONSIGNEE:CONSIGNEE_ENSURE": olay("belirtme", "ekledi"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_REACTIVATE_BY_ENSURE": olay("belirtme", "yeniden etkinleştirdi"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_RENAME": olay("belirtme", "yeniden adlandırdı"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_DEACTIVATE": olay("belirtme", "pasife aldı"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_ACTIVATE": olay("belirtme", "aktifleştirdi"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_TEMPLATE": olay("ilgi", "etiket şablonunu değiştirdi"),
  "CUSTOMER_CONSIGNEE:CONSIGNEE_MERGE": olay("belirtme", "başka bir alıcıyla birleştirdi"),
  // Sipariş
  "ORDER:ORDER_LINE_COLOR_CHANGED": olayFarkli("ilgi", "satır rengini değiştirdi"),
  // Sayım
  "STOCK_COUNT:STOCK_COUNT_COMPLETED": olay("belirtme", "tamamladı"),
  "STOCK_COUNT:STOCK_COUNT_CANCELLED": olay("belirtme", "iptal etti"),
  "STOCK_COUNT:STOCK_COUNT_REVERSED": olay("belirtme", "geri aldı"),
  // Çek/senet
  "CHEQUE:COLLECT": olay("belirtme", "tahsil etti"),
  "CHEQUE:DEPOSIT": olay("belirtme", "bankaya verdi"),
  "CHEQUE:ENDORSE": olay("belirtme", "ciro etti"),
  "CHEQUE:BOUNCE": olay("belirtme", "karşılıksız olarak işaretledi"),
  "CHEQUE:RETURN": olay("belirtme", "iade etti"),
  "CHEQUE:CANCEL": olay("belirtme", "iptal etti"),
  "CHEQUE:PAY": olay("belirtme", "ödedi"),
  // Cihaz
  "devices:REVOKED": olay("ilgi", "erişimini kaldırdı"),
  "devices:MERGED": olay("belirtme", "ana cihaz kaydıyla birleştirdi"),
  "devices:UNMERGED": olay("ilgi", "birleştirmesini geri aldı"),
  "devices:PROOF_RESET": olay("ilgi", "kanıtını sıfırladı (aynı donanımla yeniden bağlanacak)"),
  // Fatura kapama
  "PAYMENT_ALLOCATION:ALLOCATIONS_RELEASED": olay("belirtme", "çözdü"),
  // Cari hesap birleştirme (D4-K3d)
  "CARI_ACCOUNT:CARI_MERGE": olay("belirtme", "virmanla asıl hesaba birleştirdi"),
  "CARI_ACCOUNT:CARI_MERGE_REVERT": olay("ilgi", "birleştirmesini geri aldı"),
  // Etiket basımı: top/çuval etiketi içerikli şablonu `ayrinti-sablonlar.ts`te
  "LABEL_PRINT_EVENT:CREATE": (_s, b) => [b.kisi, m(", etiket basımını kaydetti")],
  // Basılı belge (kayıt şablonsuz basıldı: sistem şablonu)
  "PRINTED_DOCUMENT:SYSTEM_TEMPLATE_PRINT": olay("belirtme", "sistem şablonuyla bastı"),
  // Gövde mutabakatı (devere S6): ilk basım v1'i dondurur
  "PRINTED_DOCUMENT:FREEZE": olay("belirtme", "ilk sürümünü dondurdu"),
  // Sarf stok defteri: yalnız mal kabul girişi audit'lenir (defter satırı düzenlenmez/silinmez)
  "CONSUMABLE_MOVEMENT:CREATE": olusturdu,
  // Kurşun istasyonu gramaj düğmeleri + gram fiyatı (OIE 2026-11): kayıt istasyondur
  "STATION_KURSUN:UPDATE": duzenledi,
  // Fason devere D3: çözgü kartının iplik satır kümesi değişti (yük {yarns eski/yeni})
  "WARP_SPEC:UPDATE": duzenledi,
  // K16 "Yine de al": iş atandığı makineden başka kurşun makinesinde alındı (iz; atama değişmez)
  "WORK_ORDER_STEP:KURSUN_FOREIGN_MACHINE_TAKE": olay("belirtme", "atandığı kurşun makinesi dışında aldı"),
};

function katalogKur(): Readonly<Record<string, Sablon>> {
  const out: Record<string, Sablon> = {};
  for (const t of CUD_TABLOLARI) {
    out[`${t}:CREATE`] = olusturdu;
    out[`${t}:UPDATE`] = duzenledi;
    out[`${t}:DELETE`] = sildi;
  }
  return { ...out, ...OLAY_SABLONLARI, ...DETAIL_TEMPLATES };
}

export const SABLONLAR: Readonly<Record<string, Sablon>> = katalogKur();

/** Anahtar önceliği: tablo:olay > tablo:tür (`newData.kind`) > tablo:işlem; yoksa null (yedek). */
export function sablonBul(s: NarrativeRow): { anahtar: string; sablon: Sablon; olayKarsilandi: boolean } | null {
  if (s.event) {
    const k = `${s.tableName}:${s.event}`;
    if (SABLONLAR[k]) return { anahtar: k, sablon: SABLONLAR[k]!, olayKarsilandi: true };
  }
  const kind = s.ayrinti?.kind;
  if (typeof kind === "string" && SABLONLAR[`${s.tableName}:${kind}`]) {
    const k = `${s.tableName}:${kind}`;
    return { anahtar: k, sablon: SABLONLAR[k]!, olayKarsilandi: false };
  }
  const k = `${s.tableName}:${s.action}`;
  return SABLONLAR[k] ? { anahtar: k, sablon: SABLONLAR[k]!, olayKarsilandi: false } : null;
}
