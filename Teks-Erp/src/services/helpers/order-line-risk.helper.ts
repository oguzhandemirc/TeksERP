// =============================================================================
// SİPARİŞ KALEMİ TERMİN RİSKİ — TEK KAYNAK (Operasyon Merkezi, 2026-12-11)
// =============================================================================
// Risk RENGİN üstüne kurulur, ikinci bir gecikme tanımı YAZILMAZ (`order-line-production-state`):
//   KIRMIZI → GECIKTI · BEYAZ → BEKLIYOR · YEŞİL → ZAMANINDA
//   SARI → RISKLI eğer termin `siparis.termin-yaklasti` bildiriminin `gun` penceresinde (mutlak an,
//          bildirimle aynı yüklem `isDeadlineApproaching`) YA DA bağlı işin plan bitişi terminden sonra;
//          değilse ZAMANINDA.
// Eşik bildirim kataloğundan okunur (`readDeadlineApproachDays`) — ayrı ayar yok, fabrika değiştirirse ikisi birlikte.
// =============================================================================
import type { Prisma } from "@prisma/client";
import { isDeadlineApproaching } from "./order-deadline.helper";
import { readNotificationParamsTx } from "./notification-params.helper";
import type { OrderLineProductionState } from "./order-line-production-state.helper";

export const ORDER_LINE_RISKS = ["ZAMANINDA", "RISKLI", "GECIKTI", "BEKLIYOR"] as const;
export type OrderLineRisk = (typeof ORDER_LINE_RISKS)[number];

const APPROACH_KIND = "siparis.termin-yaklasti";

/** "Termin yaklaştı" penceresi (gün) — bildirim eşiğinin fabrika değeri ya da katalog varsayılanı (tek sorgu). */
export async function readDeadlineApproachDays(db: Pick<Prisma.TransactionClient, "notificationFactoryDefault">): Promise<number> {
  const gun = Number((await readNotificationParamsTx(db, APPROACH_KIND)).gun);
  return Number.isFinite(gun) && gun >= 0 ? gun : 0;
}

export interface LineRiskInput {
  state: OrderLineProductionState;
  deadline: Date | null;
  /** Bağlı işin planlanan bitişi (yoksa null). */
  planEnd: Date | null;
}

/** Kalemin riski — `nowMs` ve `approachDays` çağırandan (bir istekte tek değer). */
export function orderLineRisk(input: LineRiskInput, nowMs: number, approachDays: number): OrderLineRisk {
  if (input.state === "RED") return "GECIKTI";
  if (input.state === "WHITE") return "BEKLIYOR";
  if (input.state === "GREEN") return "ZAMANINDA";
  const approaching = isDeadlineApproaching(input.deadline, nowMs, approachDays);
  const planLate = input.deadline !== null && input.planEnd !== null && input.planEnd.getTime() > input.deadline.getTime();
  return approaching || planLate ? "RISKLI" : "ZAMANINDA";
}
