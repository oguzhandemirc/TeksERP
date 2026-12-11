// Operasyon Merkezi adları ve renk eşlemeleri — kod değil ad gösterilir (risk çipi, aşama, belge durumu).
import type { BadgeProps } from "@/components/ui/badge";
import type { OpsAsama, OpsRisk } from "./types";

export const RISK_LABEL: Record<OpsRisk, string> = {
  ZAMANINDA: "Zamanında",
  RISKLI: "Riskli",
  GECIKTI: "Gecikti",
  BEKLIYOR: "Bekliyor",
};

export const RISK_VARIANT: Record<OpsRisk, NonNullable<BadgeProps["variant"]>> = {
  ZAMANINDA: "success",
  RISKLI: "warning",
  GECIKTI: "danger",
  BEKLIYOR: "muted",
};

export const RISK_HINT: Record<OpsRisk, string> = {
  ZAMANINDA: "Üretim sürüyor, termine yetişiyor.",
  RISKLI: "Termin yaklaştı ya da bağlı işin planlanan bitişi terminden sonra.",
  GECIKTI: "Termin geçti, kalan miktar var.",
  BEKLIYOR: "Kaleme bağlı iş açılmadı.",
};

export const ASAMA_LABEL: Record<OpsAsama, string> = {
  BEKLIYOR: "İş açılmadı",
  DEVERE: "Devere",
  DOKUMA: "Dokuma",
  TERBIYE: "Terbiye",
  HAZIR: "Sevke hazır",
  KISMI_SEVK: "Kısmi sevk",
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Taslak",
  PLANNED: "Planlandı",
  OPEN: "Açık",
  IN_PROGRESS: "Devam ediyor",
  COMPLETED: "Tamamlandı",
  CANCELLED: "İptal",
  SUPERSEDED: "Devredildi",
  SHIPPED: "Sevk edildi",
  DISPATCHED: "Sevk edildi",
};

/** Belge durumu adı; tanınmayan değer "—" (ham kod gösterilmez). */
export function statusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return STATUS_LABEL[status] ?? "—";
}
