// Bitirme sihirbazının kullanıcıya görünen metinleri (saf). İş emri adı `TERIM`den OKUMA ANINDA çözülür —
// modül düzeyinde sabite gömülürse dokuma rejimi değişince donar.
import { TERIM } from "@/lib/terim";
import { decisionOfRoll, type FinishAction, type FinishDecisions, type FinishGroup, type FinishMode } from "./finish-wizard";

const LABEL: Record<FinishMode, Record<Exclude<FinishAction, "TRANSFER">, string>> = {
  CANCEL: { STOCK: "Ham stok", SCRAP: "Fire", CANCELLED: "Hatalı kayıt", WAREHOUSE: "Bitmiş depo", A1_STOCK: "2. kalite" },
  // Kapatmada "Stoğa geri": yarı mamul top da buraya döner (bugünkü kapatma etiketi).
  CLOSE: { STOCK: "Stoğa geri", SCRAP: "Fire", CANCELLED: "Hatalı kayıt", WAREHOUSE: "Bitmiş depo", A1_STOCK: "2. kalite" },
};

const SUMMARY: Record<FinishMode, Record<Exclude<FinishAction, "TRANSFER">, string>> = {
  CANCEL: { STOCK: "ham stoğa", SCRAP: "fire", CANCELLED: "hatalı kayıt", WAREHOUSE: "bitmiş depoya", A1_STOCK: "2. kaliteye" },
  CLOSE: { STOCK: "stoğa geri", SCRAP: "fire", CANCELLED: "hatalı kayıt", WAREHOUSE: "bitmiş depoya", A1_STOCK: "2. kaliteye" },
};

/** Devir kararının metni: "yeni terbiye iş emrine" (rejime göre çözülür). */
function transferText(): string {
  return `yeni ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme}`;
}

export function actionLabel(mode: FinishMode, action: FinishAction): string {
  if (action === "TRANSFER") return mode === "CLOSE" ? `Yeni ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme}` : "Devret";
  return LABEL[mode][action];
}

/** Özet satırları: "12 top ham stoğa", "3 top fire (fasoncu)". Sıfırlar yazılmaz. */
export function summaryLines(mode: FinishMode, groups: FinishGroup[], d: FinishDecisions): string[] {
  const counts = new Map<string, number>();
  for (const g of groups) {
    for (const rid of g.rollIds) {
      const c = decisionOfRoll(rid, g, d);
      if (!c.action) continue;
      let text = c.action === "TRANSFER" ? transferText() : SUMMARY[mode][c.action];
      if (c.action === "SCRAP" && g.place === "FASON") {
        text += (c.scrapParty ?? "SUBCONTRACTOR") === "SUBCONTRACTOR" ? " (fasoncu)" : " (fabrika)";
      }
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([text, n]) => `${n} top ${text}`);
}

/**
 * Genel sebep kataloğa bağlı DEĞİL (ROLL_CANCEL top odaklı, WORK_ORDER_PLAN_CHANGE renk/en düzeltmesi,
 * ORDER_CANCEL sipariş iptali). Bu öneriler yalnız metni doldurur, kod taşımaz.
 */
export const FINISH_REASON_SUGGESTIONS = ["Müşteri vazgeçti", "Yanlış açıldı", "Üretim bitti"] as const;

export function finishTitle(): string {
  return `${TERIM.terbiyeIsEmri.cekim.belirtme} Bitir`;
}

export function finishSuccessText(mode: FinishMode): string {
  return `${TERIM.terbiyeIsEmri.tekil} ${mode === "CLOSE" ? "kapatıldı" : "iptal edildi"}.`;
}

/** Hata gövdesinden `details.code` (body.code DEĞİL — zarf sözleşmesi). */
export function finishErrorCode(err: unknown): string | null {
  const code = (err as { response?: { data?: { details?: { code?: unknown } } } }).response?.data?.details?.code;
  return typeof code === "string" ? code : null;
}

export function finishErrorMessage(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: unknown } } }).response?.data?.message;
  return typeof msg === "string" && msg ? msg : `${TERIM.terbiyeIsEmri.tekil} bitirilemedi.`;
}
