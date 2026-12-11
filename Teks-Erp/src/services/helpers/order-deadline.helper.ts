// =============================================================================
// SİPARİŞ TERMİN GECİKMESİ — TEK KAYNAK
// =============================================================================
// "Termini geçti mi, kaç gün" sorusu iki AN arasındaki farktır (takvim günü sorusu
// değil; fabrika saat diliminden bağımsız). Açık sipariş karşılama raporu ile patron
// bulutu projeksiyonu (`cloud-sync` · `gecikmis`) ve bildirim koşulları (`siparis.termin-*`)
// aynı cevabı vermek zorunda: açık durum kümesi ve iki yüklem YALNIZ burada yazılır.
// İKİ ANLAM, bilerek ayrı: bildirim/bulut "mutlak an" (`daysPastDeadline`), üretim rengi ve
// plan gecikmesi "fabrika takvim günü" (`deadlineDayPassed`, `lateDaysByFactoryDay`) — termin günü
// bitmeden kırmızı yanmaz. Takvim günü tanımı da YALNIZ burada (Operasyon Merkezi, 2026-12-11).
// =============================================================================
import { OrderStatus } from "@prisma/client";
import { factoryDayStart, factoryYmd } from "../../constants/time";

const DAY_MS = 86_400_000;

/** Termin sorusunun anlamlı olduğu durumlar: hâlâ karşılanmayı bekleyen sipariş. */
export const DEADLINE_OPEN_ORDER_STATUSES: readonly OrderStatus[] = [OrderStatus.PENDING, OrderStatus.APPROVED, OrderStatus.PARTIAL_SHIPPED];
const OPEN_SET: ReadonlySet<string> = new Set<string>(DEADLINE_OPEN_ORDER_STATUSES);

export function isDeadlineOpenStatus(status: string): boolean {
  return OPEN_SET.has(status);
}

/** Termin geçmişse geçen TAM gün sayısı (0 = bugün geçti), geçmemişse ya da termin yoksa `null`. */
export function daysPastDeadline(deadline: Date | null | undefined, nowMs: number): number | null {
  // tz-ok: mutlak an farkı.
  if (!deadline || deadline.getTime() >= nowMs) return null;
  return Math.floor((nowMs - deadline.getTime()) / DAY_MS);
}

/**
 * "Gecikmiş sipariş" Prisma parçası — `isDeadlineOpenStatus(status) ∧ daysPastDeadline(deadline, nowMs) !== null`
 * yükleminin BOĞAZ-İKİZİ (patron okuma ucu `gecikmis` süzgeci; eşitliği `test_patron_okuma_ucu` ölçer).
 */
export function overdueOrderWhere(nowMs: number): { status: { in: OrderStatus[] }; deadline: { lt: Date } } {
  return { status: { in: [...DEADLINE_OPEN_ORDER_STATUSES] }, deadline: { lt: new Date(nowMs) } };
}

/** Termin henüz geçmedi ve en geç `days` gün sonra (mutlak pencere; `daysPastDeadline` ile ayrık). */
export function isDeadlineApproaching(deadline: Date | null | undefined, nowMs: number, days: number): boolean {
  // tz-ok: mutlak an farkı.
  if (!deadline || daysPastDeadline(deadline, nowMs) !== null) return false;
  return deadline.getTime() - nowMs <= days * DAY_MS;
}

/** Planlanan bitiş terminden SONRA mı (mutlak an; ikisinden biri yoksa false) — Operasyon Merkezi riski. */
export function planEndsAfterDeadline(planEnd: Date | null | undefined, deadline: Date | null | undefined): boolean {
  // tz-ok: mutlak an farkı.
  return !!planEnd && !!deadline && planEnd.getTime() > deadline.getTime();
}

/**
 * Termin TAKVİM GÜNÜ geçti mi (termin günü bitmeden geçmiş sayılmaz). Panel termini "YYYY-MM-DD" →
 * tam UTC gece yarısı saklar: o gün UTC parçalarıdır (`fmtCalendarDate` kuralı); başka an fabrika günündedir.
 */
export function deadlineDayPassed(deadline: Date | null | undefined, now: Date): boolean {
  if (!deadline) return false;
  // tz-ok: UTC gece yarısı = panelin takvim günü; diğer anlar fabrika gününe çevrilir.
  const day = deadline.getTime() % DAY_MS === 0 ? deadline.toISOString().slice(0, 10) : factoryYmd(deadline);
  return day < factoryYmd(now);
}

/** Plan gecikmesi: bitiş bugünün fabrika gününden ÖNCEYSE aradaki gün; değilse null (yalnız pozitif). */
export function lateDaysByFactoryDay(planEnd: Date | null | undefined, today: Date = factoryDayStart()): number | null {
  if (!planEnd) return null;
  const gun = Math.floor((today.getTime() - factoryDayStart(planEnd).getTime()) / DAY_MS);
  return gun > 0 ? gun : null;
}

/** Termine kalan saat (geçmişse negatif), termin yoksa `null` — üretim önerisi süre kıyası. */
export function hoursUntilDeadline(deadline: Date | null | undefined, nowMs: number): number | null {
  // tz-ok: mutlak an farkı.
  return deadline ? (deadline.getTime() - nowMs) / 3_600_000 : null;
}
