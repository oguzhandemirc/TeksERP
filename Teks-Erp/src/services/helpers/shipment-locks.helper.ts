// =============================================================================
// Çuval / sevkiyat satır kilitleri — içerik mutasyonunu atama ile serileştir
// =============================================================================
// ÇUVAL DEPO MODELİ. İki serileştirme noktası:
//   • touchWarehouseSackTx — DEPODAKİ çuvala (shipmentId NULL) içerik ekleme/çıkarma;
//     sevkiyat atama (createShipment) claim'iyle serileşir (sevk edilmekte olan çuvala
//     top eklenemez / eklenmekte olan çuval sevk edilemez). Mühür YOK — depodaki her
//     çuval her an düzenlenebilir; tek kilit sevkiyata atanma anıdır.
//   • touchShipmentPlannedTx — PLANNED sevkiyata çuval ekleme/çıkarma; dispatch/cancel
//     claim'leriyle serileşir (sevk edilmekte olan sevkiyattan çuval çıkarılamaz).
// =============================================================================

import { Prisma } from "@prisma/client";
import { ShipmentStatus } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import { LIVE_SACK_WHERE } from "./sack-retire.helper";

/**
 * Sevkiyat-kapsamlı advisory lock namespace'i (2026-08-09, denetim F-SEV-ESZ-001).
 * Uzay envanteri TEK KAYNAK: `period-guard.helper.ts` başlığı — kopya liste
 * tutulmaz. Bu uzay **8023 sevkiyat kapsamı**dır.
 * ⚠️ 2 ARGÜMANLI form kullanılır; 1-argümanlı `pg_advisory_xact_lock(bigint)`
 * AYRI bir uzaydır ve bu kod tabanında hiç kullanılmaz.
 */
// `: number` BİLEREK — literal tipe daralırsa bekçideki "namespace'ler farklı"
// karşılaştırması TS2367 ("bu iki literal hiç örtüşmez") ile derlenmez.
// `BATCH_NUMBER_LOCK_NS` de aynı sebeple açıkça tiplenmiş.
export const SHIPMENT_LOCK_NS: number = 8023;

/**
 * Bir SEVKİYATI tx ömrü boyunca kilitle — o sevkiyata dokunan diğer akışlarla
 * serileşmek için. Satır kilidi DEĞİL: korunan şey henüz OLMAYAN satırlardır
 * (phantom), ve satır kilidi phantom'u kapatmaz.
 *
 * NEDEN VAR (üretilmiş vaka): `undoDispatch` (storno) tx'i şu sırayla koşuyordu —
 * iade sayımı → bloklama kararı → sevkiyat claim'i → commit. `rollReturn.count`
 * kendi anlık görüntüsünü alır ve READ COMMITTED altında o andan commit'e kadar
 * açılan pencerede YENİ bir `RollReturn` doğabilir. İade tarafında topun atomik
 * claim'i var (`updateMany where {id, status: SHIPPED}` + `count===0 → throw`), bu
 * yüzden "storno önce commit ederse" iade reddedilir; ama TERS sıralama korunmasızdı:
 * iade önce commit ederse storno sayımı 0 okumuş olduğu için bloklamayı geçer ve
 * sevkiyatı PLANNED'a çeker.
 *
 * ÜRETİLDİ (2026-08-09): sayımdan sonra 1200 ms gecikme konulup o pencerede gerçek
 * `createReturn` koşturuldu → `undo-OK | iade-OK`, sonuç: sevkiyat PLANNED **ve**
 * aktif iade kaydı 1. Bu, `resolveUndoBlockReason`ın var olma sebebi olan YASAK
 * durumdur: iade irsaliyesi geçerli dururken ait olduğu çıkış belgesi VOIDED olur.
 *
 * ⚠️ SIRA LOAD-BEARING: kilit, koruduğu OKUMADAN önce alınmalı. `rollReturn.count`
 * sonrasına konursa hiçbir şey kazanılmaz (KK1 tuzağında birebir yaşandı).
 */
export async function lockShipmentScopeTx(
  tx: Prisma.TransactionClient,
  shipmentId: string,
): Promise<void> {
  // void dönüşü alt sorguda gizlenir — pg driver adapter void kolonu deserialize
  // edemiyor (UnsupportedNativeDataType); dışarı yalnız int çıkar.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHIPMENT_LOCK_NS}::int, hashtext(${shipmentId}))`;
}

/**
 * DEPODAKİ çuval satırını kilitle (shipmentId NULL). Sevkiyata atanmış veya bulunmayan
 * çuvalda 409. İçerik ekleme/çıkarma tx'leri bununla sevkiyat-atama claim'ine serileşir.
 */
export async function touchWarehouseSackTx(
  tx: Prisma.TransactionClient,
  sackId: string
): Promise<void> {
  const touched = await tx.sack.updateMany({
    // Emekli (silinmiş) çuvala içerik yazılmaz — `LIVE_SACK_WHERE` (sack-retire.helper).
    where: { id: sackId, shipmentId: null, ...LIVE_SACK_WHERE },
    data: { updatedAt: new Date() },
  });
  if (touched.count === 0) {
    throw AppError.conflict(
      "Çuval bu sırada bir sevkiyata atandı ya da silindi — içerik artık değiştirilemez. Sayfayı yenileyin."
    );
  }
}

/**
 * "Sevkiyatı siparişe bağla" (`setShipmentOrders`) tx'inin kilit önsözü — tx'in İLK İFADESİ.
 * SIRA: 8023 sevkiyat kapsamı → sevkiyat SATIRI claim'i (dispatch/cancel claim'iyle serileşir)
 * → taze durum/müşteri/şube + ESKİ KÜME kilit altında. Eski küme kilitten önce okunursa iki
 * eşzamanlı bağlama aynı bayat kümeyi görür ve aynı çuval iki siparişin sevkine sayılır.
 */
export async function lockShipmentForOrderLinkTx(
  tx: Prisma.TransactionClient,
  shipmentId: string,
  seen: { customerId: string; branchId: string | null; expectedOrderIds?: readonly string[] },
): Promise<{ dispatched: boolean; oldOrderIds: string[] }> {
  await lockShipmentScopeTx(tx, shipmentId);
  const touched = await tx.shipment.updateMany({
    where: { id: shipmentId, status: { in: [ShipmentStatus.PLANNED, ShipmentStatus.DISPATCHED] } },
    data: { updatedAt: new Date() },
  });
  if (touched.count === 0) {
    throw AppError.conflict("Sevkiyat bu sırada iptal edildi — siparişe bağlanamaz. Sayfayı yenileyin.", {
      code: "SHIPMENT_CANCELLED",
    });
  }
  const fresh = await tx.shipment.findUniqueOrThrow({
    where: { id: shipmentId },
    select: { status: true, customerId: true, branchId: true },
  });
  const changed = () =>
    AppError.conflict("Sevkiyat bu arada değişti — sayfayı yenileyip yeniden deneyin.", { code: "SHIPMENT_ORDERS_CHANGED" });
  if (fresh.customerId !== seen.customerId || (fresh.branchId ?? null) !== seen.branchId) throw changed();
  const rows = await tx.shipmentOrder.findMany({ where: { shipmentId }, select: { orderId: true } });
  const oldOrderIds = [...new Set(rows.map((o) => o.orderId))];
  if (seen.expectedOrderIds !== undefined) {
    const seenKey = [...new Set(seen.expectedOrderIds)].sort().join();
    if (seenKey !== [...oldOrderIds].sort().join()) throw changed();
  }
  return { dispatched: fresh.status === ShipmentStatus.DISPATCHED, oldOrderIds };
}

/**
 * PLANNED sevkiyat satırını kilitle. Sevkiyat sevk/iptal edilmişse 409.
 * Çuval ekleme/çıkarma tx'leri bununla dispatch/cancel claim'lerine serileşir.
 */
export async function touchShipmentPlannedTx(
  tx: Prisma.TransactionClient,
  shipmentId: string
): Promise<void> {
  const touched = await tx.shipment.updateMany({
    where: { id: shipmentId, status: ShipmentStatus.PLANNED },
    data: { updatedAt: new Date() },
  });
  if (touched.count === 0) {
    throw AppError.conflict(
      "Sevkiyat bu sırada sevk / iptal edildi — çuval kümesi artık değiştirilemez. Sayfayı yenileyin.",
      { code: "SHIPMENT_NOT_PLANNED" },
    );
  }
}
