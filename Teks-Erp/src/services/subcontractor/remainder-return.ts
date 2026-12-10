// =============================================================================
// TeksERP - Subcontractor (Fason) Service / remainder-return
// =============================================================================
// KALAN İÇERİ ALINIR (İş emrini bitir, 2026-12-07). Kısmi kabul edilmiş (ya da DSK yüzünden
// iptal edilemeyen) sevkin fasonda kalan topu: sevk İPTAL EDİLEMEZ (kabul gerçek) ama kalan mal
// işlenmeden döndü. Top `AT_SUBCONTRACTOR` → `IN_PRODUCTION` (aynı adım); sonrasını (ham stok /
// fire / hatalı kayıt) iş emri bitirme tx'i TEK motordan uygular. `closeRemainder`dan farkı:
// SAPMA (fire) YAZILMAZ, top tüketilmez. Kalem `remainderClosedAt` DURUM kolonuyla kapanır.
// ⚠️ Fason karnesi kapanmış kalemin dönmeyen metresini fire sayar; "geri geldi" ayrımı yok (açık risk, arşiv notu).
// =============================================================================
import { RollStatus, ScanType } from "@prisma/client";
import prisma from "../../lib/prisma";
import { AuditService } from "../audit.service";
import { AppError } from "../../utils/app-error";
import { recomputeStepStatus } from "../helpers/roll-step.helper";
import { touchWorkOrderTx } from "../helpers/workorder-locks.helper";
import { logTravelerScan } from "./receive";

export async function returnRemainderInside(
  data: { stepId: string; rollId: string; reasonText: string },
  userId?: string,
): Promise<{ rollId: string; qty: number }> {
  const step = await prisma.workOrderStep.findUnique({
    where: { id: data.stepId },
    select: { id: true, workOrderId: true, stationId: true },
  });
  if (!step) throw AppError.notFound("Adım bulunamadı");
  let qty = 0;
  let barcode: string | null = null;
  await prisma.$transaction(async (tx) => {
    // WO kilidi İLK ifade — receive/dispatch/cancel/closeRemainder ile aynı uzay.
    await touchWorkOrderTx(tx, step.workOrderId);
    const claimed = await tx.roll.updateMany({
      where: { id: data.rollId, status: RollStatus.AT_SUBCONTRACTOR, currentStepId: data.stepId },
      data: { status: RollStatus.IN_PRODUCTION },
    });
    if (claimed.count !== 1) {
      throw AppError.conflict("Top bu sırada başka bir işlemle değişmiş. Listeyi yenileyip tekrar deneyin.");
    }
    const fresh = await tx.roll.findUniqueOrThrow({ where: { id: data.rollId }, select: { currentQty: true, barcode: true } });
    qty = Number(fresh.currentQty);
    barcode = fresh.barcode;
    await tx.subcontractorDispatchItem.updateMany({
      where: {
        rollId: data.rollId,
        remainderClosedAt: null,
        dispatch: { stepId: data.stepId, cancelledAt: null, directShippedAt: null },
      },
      data: { remainderClosedAt: new Date() },
    });
    // İç içe şablon SQL metnine girmez: ham UPDATE ölçümü SET'i ilk ters tırnakta keser.
    const movementNote = `REMAINDER_RETURNED: ${data.reasonText}`.slice(0, 400);
    await tx.$executeRaw`
      UPDATE "roll_movements" rm
      SET "qtyOut"    = COALESCE(rm."qtyIn", r."currentQty"),
          "weightOut" = COALESCE(rm."weightIn", r."weightKg"),
          -- tz-ok: "exitedAt" timestamptz — düz now() doğru anı yazar.
          "exitedAt"  = now(),
          "notes"     = ${movementNote},
          -- tz-ok: "updatedAt" timestamptz — patron bulutu filigranı bu kolondan okur.
          "updatedAt" = now()
      FROM "rolls" r
      WHERE rm."rollId" = r."id"
        AND rm."workOrderStepId" = ${data.stepId}::uuid
        AND rm."exitedAt" IS NULL
        AND rm."revokedAt" IS NULL
        AND rm."rollId" = ${data.rollId}::uuid
    `;
    await recomputeStepStatus(tx, data.stepId);
    await logTravelerScan(
      tx,
      step.workOrderId,
      step.stationId,
      data.stepId,
      ScanType.INFO,
      userId,
      `Fason kalanı içeri alındı: ${fresh.barcode ?? "barkodsuz top"} · ${qty} m · ${data.reasonText}`.slice(0, 500),
    );
  });
  await AuditService.log({
    userId,
    action: "UPDATE",
    tableName: "ROLL",
    recordId: data.rollId,
    newData: { event: "SUBCONTRACTOR_REMAINDER_RETURNED", stepId: data.stepId, qty, barcode, reason: data.reasonText },
  });
  return { rollId: data.rollId, qty };
}
