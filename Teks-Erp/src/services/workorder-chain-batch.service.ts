// =============================================================================
// ZİNCİR HALKASI (Y3, ana iş emri D6) — dokumadan doğan top → bağlı terbiye iş emri
// =============================================================================
// Terbiye iş emri `weavingOrderId` ile "beklenen girdi = bu dokumanın ham kumaşı" der. KK1'de o
// dokumadan top doğunca: ayar KAPALI (varsayılan) → top STOCK kalır, yanıt `suggestedWorkOrder`
// taşır, terbiye detayı bekleyen top sayısını gösterir; ayar AÇIK → top Parti Ekle boğazından
// (`addBatchToWorkOrderTx`, kopya yüklem yok) o iş emrine girer.
// AYRI TX: doğuş tx'i 8021 kilidi + doff satırıyla çoktan commit eder; eklemeyi oraya koymak WO satır
// kilidini doğuşa bağlar ve başarısızlığı doğuşu düşürmeye zorlardı (Prisma'da savepoint yok). Ayrı
// tx'te Parti Ekle'nin kendi kilit sırası (WO satır kilidi İLK ifade) aynen geçerli; hata → `warnings`.
// =============================================================================
import { Prisma, WorkOrderStatus } from "@prisma/client";
import prisma from "../lib/prisma";
import { hata } from "../lib/logger";
import { AppError } from "../utils/app-error";
import { withBarcodeRetry } from "../utils/barcode-retry";
import { TERIM } from "../constants/terim";
import { readWorkOrderChainAutoBatchEnabled } from "./system-setting.service";
import { ATTACHABLE_ROLL_STATUSES, OPEN_FOR_ADD_STATUSES, addBatchToWorkOrderTx, auditBatchAdd } from "./workorder-batch-add.service";
import { rollsOfWeavingOrderWhere, weavingOrderOfRoll } from "./helpers/weaving-order-of-roll.helper";

type Db = Prisma.TransactionClient | typeof prisma;

export interface ChainedWorkOrderRef {
  id: string;
  workOrderNumber: string;
}

export interface ChainBirthOutcome {
  suggestedWorkOrder: ChainedWorkOrderRef;
  /** Yalnız ayar açık ve ekleme başarılıysa dolu. */
  autoBatch: { workOrderId: string; batchId: string; batchNumber: string } | null;
  warnings: string[];
}

/** Bekleyen ham top: bu dokumadan doğmuş, bağlanabilir stokta, çuval/sevkiyatta değil (Parti Ekle kapısının statü kümesi). */
function chainWaitingRollWhere(weavingOrderId: string): Prisma.RollWhereInput {
  return { AND: [rollsOfWeavingOrderWhere(weavingOrderId), { status: { in: [...ATTACHABLE_ROLL_STATUSES] }, sackId: null, shipmentId: null }] };
}

/** Dokuma işine bağlı AÇIK terbiye iş emri — birden çoksa en eskisi (belirlenimli: createdAt, id). */
export async function findChainedWorkOrder(db: Db, weavingOrderId: string): Promise<ChainedWorkOrderRef | null> {
  return db.workOrder.findFirst({
    where: { weavingOrderId, status: { in: [...OPEN_FOR_ADD_STATUSES] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, workOrderNumber: true },
  });
}

/** Terbiye detayı önerisi: "Bu dokumadan N top bekliyor". Bağsız ya da kapalı iş emrinde null. */
export async function chainWaitingSummary(
  db: Db,
  wo: { status: WorkOrderStatus; weavingOrderId: string | null },
): Promise<{ weavingOrderId: string; weavingOrderNumber: string; count: number } | null> {
  if (!wo.weavingOrderId || !OPEN_FOR_ADD_STATUSES.includes(wo.status)) return null;
  const weaving = await db.weavingOrder.findUnique({ where: { id: wo.weavingOrderId }, select: { weavingOrderNumber: true } });
  if (!weaving) return null;
  const count = await db.roll.count({ where: chainWaitingRollWhere(wo.weavingOrderId) });
  return { weavingOrderId: wo.weavingOrderId, weavingOrderNumber: weaving.weavingOrderNumber, count };
}

/**
 * Doğuş SONRASI (doğuş tx'i commit etti) — top dokuma işine bağlı değilse ya da bağlı açık terbiye iş emri
 * yoksa null (yanıt bayt-eşit bugünkü). Asla fırlatmaz: ekleme hatası doğuşu düşürmez, uyarıya döner.
 */
export async function linkBornRollToChain(roll: { id: string; barcode: string }, userId?: string): Promise<ChainBirthOutcome | null> {
  const origin = await weavingOrderOfRoll(prisma, roll.id);
  if (!origin) return null;
  const target = await findChainedWorkOrder(prisma, origin.weavingOrderId);
  if (!target) return null;
  if (!(await readWorkOrderChainAutoBatchEnabled())) return { suggestedWorkOrder: target, autoBatch: null, warnings: [] };
  const fail = (why: string) => `Top ${target.workOrderNumber} ${TERIM.terbiyeIsEmri.cekimKucuk.yonelme} otomatik eklenemedi (${why}) — stokta bekliyor, “Parti Ekle” ile ekleyin.`;
  try {
    const res = await withBarcodeRetry(() =>
      prisma.$transaction((tx) =>
        addBatchToWorkOrderTx(tx, { workOrderId: target.id, barcodes: [roll.barcode], userId, mode: "LENIENT", recordEvent: true, reason: "Dokumadan otomatik (zincir)" }),
      ),
    );
    if (!res.batch) return { suggestedWorkOrder: target, autoBatch: null, warnings: [fail(res.errors.join("; ") || "top bağlanamadı")] };
    await auditBatchAdd(target.id, res, userId);
    return { suggestedWorkOrder: target, autoBatch: { workOrderId: target.id, batchId: res.batch.id, batchNumber: res.batch.batchNumber }, warnings: res.warnings };
  } catch (e) {
    if (!(e instanceof AppError)) hata("zincir-otomatik-parti", "Otomatik parti eklenemedi", e);
    return { suggestedWorkOrder: target, autoBatch: null, warnings: [fail(e instanceof AppError ? e.message : "beklenmeyen hata")] };
  }
}
