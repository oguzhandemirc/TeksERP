// =============================================================================
// İŞ EMRİNİ BİTİR — iptal/kapatma tx'inin `finish` adımları (2026-12-07)
// =============================================================================
// Fason ön adımı (`workorder-finish.service`) bittikten sonra TEK iptal (`cancelWorkOrderTx`)
// ya da kapatma (`completeWorkOrder`) tx'i bu adımları claim'den SONRA koşar. Verilmezse iki
// motor bugünkü gibi çalışır. Her yazım ATOMİK CLAIM; uyuşmazlık 409 `FINISH_SCOPE_CHANGED`
// ve bütün bitirme geri sarılır (yarım iş yok).
// =============================================================================
import { Prisma, RollStatus, RollVarianceKind } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import { TERIM } from "../../constants/terim";
import { recordVarianceTx } from "../helpers/roll-variance.helper";
import { VARIANCE_SOURCES } from "../../constants/variance-reasons";
import { applyRollDispositionsTx, type AppliedRollDisposition } from "../helpers/roll-disposition.helper";
import type { FinishMeasuredQty } from "../helpers/workorder-finish-meters.helper";
import { CLOSE_IN_FLIGHT_STATUSES } from "./shared";

type Tx = Prisma.TransactionClient;

export interface FinishEngineOptions {
  /** Tx İÇİNDE claim'li `IN_PRODUCTION`@adım'a çekilecek toplar (sevk iptaliyle STOCK'a dönmüş, açık sevksiz AT_SUBCONTRACTOR, eski model dönüş). */
  flipBack: Array<{ rollId: string; stepId: string; from: RollStatus }>;
  /** Tx sonunda işlemde (IN_PRODUCTION@adım) olması beklenen toplar — birebir; aksi 409. */
  expectedRollIds: string[];
  /** İptalde ham stoğa MOTORLA dönecek toplar (boyalı top · içeri alınmış fason kalanı): giriş satırı + barkod. */
  motorStockRollIds: string[];
  /** Fire kararının ROLL_SCRAP kodu (tx dışında doğrulandı). */
  scrapReasonCode: string | null;
  /** Ön adımda fason kalanı kapatıldı mı (tek adımlı İE kendiliğinden COMPLETED olabilir). */
  remainderClosed: boolean;
  /** Ölçülmemiş top ham stoğa dönerken girilen metre (tx dışında doğrulandı — `resolveFinishMeters`). */
  meters: FinishMeasuredQty[];
}

const scopeChanged = (msg: string) => AppError.conflict(msg, { code: "FINISH_SCOPE_CHANGED" });

/** Fasondan içeri alınan topları işlemdeki kümeye geri koyar — grup başına claim (statü + adım + serbest). */
export async function applyFinishFlipBackTx(tx: Tx, finish: FinishEngineOptions): Promise<void> {
  const groups = new Map<string, { from: RollStatus; stepId: string; ids: string[] }>();
  for (const f of finish.flipBack) {
    const key = `${f.from}|${f.stepId}`;
    const g = groups.get(key) ?? { from: f.from, stepId: f.stepId, ids: [] };
    g.ids.push(f.rollId);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    const claim = await tx.roll.updateMany({
      where: {
        id: { in: g.ids },
        status: g.from,
        currentStepId: g.from === RollStatus.STOCK ? null : g.stepId,
        sackId: null,
        shipmentId: null,
      },
      data: { status: RollStatus.IN_PRODUCTION, currentStepId: g.stepId },
    });
    if (claim.count !== g.ids.length) {
      throw scopeChanged("Toplardan biri bu sırada başka bir işleme girdi — yenileyip tekrar deneyin.");
    }
  }
}

/** İşlemdeki küme beklenenle BİREBİR mi (fazla/eksik → 409). */
export async function assertFinishScopeTx(tx: Tx, stepIds: string[], finish: FinishEngineOptions): Promise<void> {
  const now = stepIds.length
    ? await tx.roll.findMany({
        where: { currentStepId: { in: stepIds }, status: { in: CLOSE_IN_FLIGHT_STATUSES } },
        select: { id: true, status: true },
      })
    : [];
  const expected = new Set(finish.expectedRollIds);
  const same =
    now.length === expected.size && now.every((r) => r.status === RollStatus.IN_PRODUCTION && expected.has(r.id));
  if (!same) {
    throw scopeChanged(
      `${TERIM.terbiyeIsEmri.cumleBasi.bulunma}ki toplar bu sırada değişti (yeni sevk/okutma olabilir). Pencereyi kapatıp yeniden açın.`,
    );
  }
}

/**
 * Ölçülmemiş topun metresini yazar (dispozisyondan ÖNCE — giriş satırı yeni metreyle doğsun).
 * `initialQty` aşımı sapma defterine `initialQtyRaise` ile girer (defter.md; Kurşun ölçüm emsali).
 */
export async function applyFinishMetersTx(
  tx: Tx,
  a: { stepIds: string[]; meters: FinishMeasuredQty[]; userId?: string },
): Promise<void> {
  for (const m of a.meters) {
    const qty = new Prisma.Decimal(m.qty);
    const roll = await tx.roll.findFirst({
      where: { id: m.rollId, status: RollStatus.IN_PRODUCTION, currentStepId: { in: a.stepIds }, currentQty: { lte: 0 } },
      select: { currentQty: true, initialQty: true, currentStepId: true },
    });
    if (!roll) throw scopeChanged("Ölçülmemiş top bu sırada değişti — pencereyi kapatıp yeniden açın.");
    const raise = qty.greaterThan(roll.initialQty) ? qty.minus(roll.initialQty) : null;
    const claim = await tx.roll.updateMany({
      where: { id: m.rollId, status: RollStatus.IN_PRODUCTION, currentQty: roll.currentQty, initialQty: roll.initialQty },
      data: { currentQty: qty, ...(raise ? { initialQty: qty } : {}) },
    });
    if (claim.count !== 1) throw scopeChanged("Ölçülmemiş top bu sırada değişti — pencereyi kapatıp yeniden açın.");
    await recordVarianceTx(tx, {
      rollId: m.rollId,
      workOrderStepId: roll.currentStepId,
      kind: RollVarianceKind.OVERAGE,
      qty: qty.minus(roll.currentQty),
      reasonCode: null,
      reasonText: `${TERIM.terbiyeIsEmri.cumleBasi.yalin} bitirilirken ölçülmemiş topun metresi girildi`,
      source: VARIANCE_SOURCES.WO_FINISH_MEASURE,
      initialQtyRaise: raise,
      userId: a.userId ?? null,
    });
  }
}

/**
 * Boyalı top / içeri alınmış fason kalanı İPTALDE ham stoğa: toplu geri çekme onları dışlar
 * (üretime alma satırı yok), motorun STOCK dalı depo damgası + giriş satırı + barkod yazar.
 */
export async function applyFinishMotorStockTx(
  tx: Tx,
  a: { finish: FinishEngineOptions; stepIds: string[]; reason: string; reasonCode: string | null; userId?: string },
): Promise<AppliedRollDisposition[]> {
  const ids = a.finish.motorStockRollIds;
  if (ids.length === 0) return [];
  const rolls = await tx.roll.findMany({
    where: { id: { in: ids }, currentStepId: { in: a.stepIds }, status: RollStatus.IN_PRODUCTION },
    select: { id: true, barcode: true, status: true, currentQty: true, weightKg: true },
  });
  if (rolls.length !== ids.length) throw scopeChanged("Boyalı toplardan biri bu sırada değişti — yenileyip tekrar deneyin.");
  return applyRollDispositionsTx(tx, {
    origin: "WO_CANCEL",
    reason: a.reason,
    reasonCode: a.reasonCode,
    userId: a.userId,
    rolls,
    dispositions: rolls.map((r) => ({ rollId: r.id, action: "STOCK" as const })),
    stepIds: a.stepIds,
    clearBatchId: () => false,
    generateBarcodes: true,
    barcodeTargets: [RollStatus.STOCK],
  });
}
