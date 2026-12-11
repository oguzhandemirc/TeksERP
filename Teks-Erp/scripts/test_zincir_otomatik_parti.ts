// =============================================================================
// ZİNCİR OTOMATİK PARTİ (Y3, ana iş emri D6) — dokumadan doğan top → bağlı terbiye iş emri
// Çalıştır: npx tsx scripts/test_zincir_otomatik_parti.ts
// =============================================================================
// Terbiye iş emri `weavingOrderId` ile dokuma işinin ham kumaşını bekler. KK1 doğuşunda (A yolu, tek tezgah):
//   §1 bağsız dokuma: yanıtta `suggestedWorkOrder`/`autoBatch` anahtarı YOK (bayt-eşit bugünkü)
//   §2 ayar KAPALI: top STOCK, yanıt `suggestedWorkOrder` = bağlı iş emri; detay `chainWaiting.count` = 1
//   §3 ayar AÇIK: top Parti Ekle boğazından eklendi — IN_PRODUCTION, ilk adımda, partisi bu iş emrinde,
//      BATCH_ADDED olayı; `autoBatch` yanıtta; bekleyen sayı yalnız ayar kapalıyken doğan topu sayar
//   §4 ekleme REDDİ doğuşu düşürmez: farklı kumaşlı iş emri → top STOCK, `warnings` "otomatik eklenemedi"
//   §5 bağlı iş emri CANCELLED / COMPLETED → öneri yok, eklenmez; detay `chainWaiting` null
//   §6 ⭐ iki eşzamanlı doğuş → iki ayrı parti, her top TAM BİR partide
//   §7 ⭐ aynı top için iki eşzamanlı halka çağrısı → tek parti (claim), öteki uyarı
//   §8 replay (aynı clientToken) yeni parti açmaz
// NEGATİF SONDA (2026-12-12, içerik eşitliğiyle geri alındı): `linkBornRollToChain` ayar okumasını `true`ya sabitle →
// ❌6 (§2a-c, §3c-d, §7); `findChainedWorkOrder` statü süzgecini kaldır → ❌2 (§5 CANCELLED/COMPLETED).
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım; ayarlar FOTOĞRAFINA döner; fikstür `TST-ZP-` önekli.
// =============================================================================
import { Prisma, RollEntrySource, RollStatus, StationType, WeavingExecutionKind, WeavingOrderStatus, WorkOrderStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { InventoryService } from "../src/services/inventory.service";
import { WorkOrderService } from "../src/services/workorder.service";
import { linkBornRollToChain } from "../src/services/workorder-chain-batch.service";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}
const TAG = `TST-ZP-${Date.now().toString(36).toUpperCase()}`;
const FLAGS = [SETTING_KEYS.PRODUCTION_ENABLED, SETTING_KEYS.DOKUMA_ENABLED, SETTING_KEYS.DEVERE_ENABLED, SETTING_KEYS.DOKUMA_ROLL_BIRTH, SETTING_KEYS.WORK_ORDER_CHAIN_AUTO_BATCH];
const setFlag = (key: string, v: boolean | string) => prisma.systemSetting.upsert({ where: { key }, create: { key, value: String(v) }, update: { value: String(v) } });
type Sonuc = {
  data: { id: string; barcode: string; status: string };
  warnings?: string[];
  idempotent?: boolean;
  suggestedWorkOrder?: { id: string; workOrderNumber: string };
  autoBatch?: { workOrderId: string; batchId: string; batchNumber: string };
};

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) { console.log(`⛔ ${engel}`); process.exitCode = 2; return; }
  console.log("=== ZİNCİR OTOMATİK PARTİ BEKÇİSİ (Y3, D6) ===\n");
  const foto = await prisma.systemSetting.findMany({ where: { key: { in: FLAGS } }, select: { key: true, value: true } });
  const admin = (await ensureTestAdmin()).id;
  const stKursun = await prisma.station.findFirst({ where: { code: "KURSUN_KK2" }, select: { id: true } });
  const stTambur = await prisma.station.findFirst({ where: { code: "TAMBUR_1" }, select: { id: true } });
  if (!stKursun || !stTambur) throw new Error("Fikstür eksik: KURSUN_KK2/TAMBUR_1 (npm run seed:fixtures)");

  const stLoom = await prisma.station.create({ data: { name: `${TAG}-DOKUMA`, code: `${TAG}-DK`.slice(0, 32), type: StationType.INTERNAL, kind: "WEAVING" }, select: { id: true } });
  const fabric = await prisma.item.create({ data: { code: `${TAG}-KM`, name: `${TAG} kumaş`, itemType: "FABRIC" }, select: { id: true } });
  const fabric2 = await prisma.item.create({ data: { code: `${TAG}-KM2`, name: `${TAG} kumaş 2`, itemType: "FABRIC" }, select: { id: true } });
  const loomIds: string[] = [];
  const weavingIds: string[] = [];
  const woIds: string[] = [];
  const rollIds: string[] = [];
  const inventory = new InventoryService();
  const svc = new WorkOrderService();

  /** Dokuma işi + tek tezgahta açık koşum (A yolu doff doğurur). */
  const dokuma = async (n: string) => {
    const loom = await prisma.machine.create({ data: { stationId: stLoom.id, name: `${TAG}-L${n}`, code: `${TAG}-L${n}`.slice(0, 32), isActive: true }, select: { id: true } });
    loomIds.push(loom.id);
    const w = await prisma.weavingOrder.create({ data: { weavingOrderNumber: `${TAG}-D${n}`, itemId: fabric.id, executionKind: WeavingExecutionKind.IN_HOUSE, status: WeavingOrderStatus.IN_PROGRESS }, select: { id: true } });
    weavingIds.push(w.id);
    await prisma.machineRun.create({ data: { machineId: loom.id, productionLineNo: 1, startedAt: new Date(), weavingOrderId: w.id, itemId: fabric.id } });
    return w.id;
  };
  /** Bağlı terbiye iş emri (gerçek create yolu; `weavingOrderId` gövdede). */
  const terbiye = async (weavingOrderId: string, targetItemId = fabric.id) => {
    const res = await svc.create({ type: "STOCK_PRODUCTION", targetItemId, width: 180, weavingOrderId, steps: [{ stationId: stKursun.id }, { stationId: stTambur.id }] }, admin);
    const d = res.data as { id: string; workOrderNumber: string };
    woIds.push(d.id);
    return d;
  };
  const dogur = async (weavingOrderId: string, clientToken?: string): Promise<Sonuc> => {
    const r = (await inventory.createInitialEntry({ itemId: fabric.id, initialQty: 100, clientToken }, admin, null, false, { forcedEntrySource: RollEntrySource.WEAVING, kk1Birth: { weavingOrderId } })) as unknown as Sonuc;
    if (!rollIds.includes(r.data.id)) rollIds.push(r.data.id);
    return r;
  };
  const rollOf = (id: string) => prisma.roll.findUniqueOrThrow({ where: { id }, select: { status: true, currentStepId: true, batchId: true, batch: { select: { workOrderId: true } } } });
  const waiting = async (woId: string) => ((await svc.findById(woId)).data as { chainWaiting: { count: number } | null } | null)?.chainWaiting ?? null;

  try {
    await setFlag(SETTING_KEYS.PRODUCTION_ENABLED, true);
    await setFlag(SETTING_KEYS.DOKUMA_ENABLED, true);
    await setFlag(SETTING_KEYS.DEVERE_ENABLED, false);
    await setFlag(SETTING_KEYS.DOKUMA_ROLL_BIRTH, "KK1_LABEL_OR_ORDER");
    await prisma.systemSetting.deleteMany({ where: { key: SETTING_KEYS.WORK_ORDER_CHAIN_AUTO_BATCH } });

    console.log("── §1 Bağsız dokuma ──");
    const d0 = await dokuma("0");
    const r0 = await dogur(d0);
    check("§1 bağlı terbiye yok → yanıtta suggestedWorkOrder/autoBatch anahtarı yok, top STOCK", !("suggestedWorkOrder" in r0) && !("autoBatch" in r0) && r0.data.status === RollStatus.STOCK);

    console.log("\n── §2 Ayar KAPALI (varsayılan) ──");
    const d1 = await dokuma("1");
    const wo1 = await terbiye(d1);
    const r1 = await dogur(d1);
    const row1 = await rollOf(r1.data.id);
    check("§2a top STOCK, partisiz (bugünkü davranış)", row1.status === RollStatus.STOCK && row1.batchId === null, row1.status);
    check("§2b yanıt suggestedWorkOrder = bağlı iş emri, autoBatch yok", r1.suggestedWorkOrder?.id === wo1.id && r1.suggestedWorkOrder.workOrderNumber === wo1.workOrderNumber && !("autoBatch" in r1));
    const w1 = await waiting(wo1.id);
    check("§2c detay chainWaiting.count = 1", w1?.count === 1, JSON.stringify(w1));

    console.log("\n── §3 Ayar AÇIK ──");
    await setFlag(SETTING_KEYS.WORK_ORDER_CHAIN_AUTO_BATCH, true);
    const r3 = await dogur(d1);
    const row3 = await rollOf(r3.data.id);
    const firstStep = await prisma.workOrderStep.findFirstOrThrow({ where: { workOrderId: wo1.id }, orderBy: { stepSequence: "asc" }, select: { id: true } });
    check("§3a top IN_PRODUCTION, ilk adımda, partisi bu iş emrinde", row3.status === RollStatus.IN_PRODUCTION && row3.currentStepId === firstStep.id && row3.batch?.workOrderId === wo1.id, JSON.stringify(row3));
    check("§3b yanıt autoBatch (iş emri + parti) + suggestedWorkOrder", r3.autoBatch?.workOrderId === wo1.id && r3.autoBatch.batchId === row3.batchId && r3.suggestedWorkOrder?.id === wo1.id);
    const ev = await prisma.workOrderEvent.count({ where: { workOrderId: wo1.id, type: "BATCH_ADDED" } });
    const woSt = await prisma.workOrder.findUniqueOrThrow({ where: { id: wo1.id }, select: { status: true } });
    check("§3c BATCH_ADDED olayı yazıldı, iş emri IN_PROGRESS", ev === 1 && woSt.status === WorkOrderStatus.IN_PROGRESS, `${ev} · ${woSt.status}`);
    check("§3d bekleyen sayı = 1 (ayar kapalıyken doğan top; eklenen sayılmaz)", (await waiting(wo1.id))?.count === 1);

    console.log("\n── §4 Ekleme reddi doğuşu düşürmez ──");
    const d4 = await dokuma("4");
    const wo4 = await terbiye(d4, fabric2.id);
    const r4 = await dogur(d4);
    const row4 = await rollOf(r4.data.id);
    check("§4 farklı kumaş → top STOCK kaldı, uyarı 'otomatik eklenemedi', autoBatch yok", row4.status === RollStatus.STOCK && row4.batchId === null && (r4.warnings ?? []).some((w) => w.includes("otomatik eklenemedi")) && !r4.autoBatch && r4.suggestedWorkOrder?.id === wo4.id, JSON.stringify(r4.warnings));

    console.log("\n── §5 Kapalı bağlı iş emri ──");
    for (const st of [WorkOrderStatus.CANCELLED, WorkOrderStatus.COMPLETED]) {
      const d5 = await dokuma(`5${st.slice(0, 3)}`);
      const wo5 = await terbiye(d5);
      await prisma.workOrder.update({ where: { id: wo5.id }, data: { status: st } });
      const r5 = await dogur(d5);
      const row5 = await rollOf(r5.data.id);
      check(`§5 ${st} → öneri yok, eklenmedi, chainWaiting null`, !("suggestedWorkOrder" in r5) && row5.status === RollStatus.STOCK && row5.batchId === null && (await waiting(wo5.id)) === null);
    }

    console.log("\n── §6 İki eşzamanlı doğuş ──");
    const d6 = await dokuma("6");
    const wo6 = await terbiye(d6);
    const [a, b] = await Promise.all([dogur(d6), dogur(d6)]);
    const rows6 = await prisma.roll.findMany({ where: { id: { in: [a.data.id, b.data.id] } }, select: { batchId: true, batch: { select: { workOrderId: true } } } });
    const batches6 = await prisma.batch.findMany({ where: { workOrderId: wo6.id }, select: { id: true, _count: { select: { rolls: true } } } });
    check("§6 iki top da wo6'da, iki ayrı parti, her partide tek top", rows6.every((r) => r.batch?.workOrderId === wo6.id) && new Set(rows6.map((r) => r.batchId)).size === 2 && batches6.length === 2 && batches6.every((x) => x._count.rolls === 1), JSON.stringify(batches6));

    console.log("\n── §7 Aynı top için iki eşzamanlı halka çağrısı ──");
    await setFlag(SETTING_KEYS.WORK_ORDER_CHAIN_AUTO_BATCH, false);
    const d7 = await dokuma("7");
    const wo7 = await terbiye(d7);
    const r7 = await dogur(d7);
    await setFlag(SETTING_KEYS.WORK_ORDER_CHAIN_AUTO_BATCH, true);
    const [x, y] = await Promise.all([linkBornRollToChain({ id: r7.data.id, barcode: r7.data.barcode }, admin), linkBornRollToChain({ id: r7.data.id, barcode: r7.data.barcode }, admin)]);
    const batches7 = await prisma.batch.count({ where: { workOrderId: wo7.id } });
    const okCount = [x, y].filter((o) => o?.autoBatch).length;
    const warnCount = [x, y].filter((o) => (o?.warnings ?? []).some((w) => w.includes("otomatik eklenemedi"))).length;
    check("§7 tek parti, bir çağrı ekledi, öteki uyarı döndü", batches7 === 1 && okCount === 1 && warnCount === 1, `${batches7} · ${okCount} · ${warnCount}`);

    console.log("\n── §8 Replay ──");
    const tok = crypto.randomUUID();
    const d8 = await dokuma("8");
    const wo8 = await terbiye(d8);
    const r8a = await dogur(d8, tok);
    const r8b = await dogur(d8, tok);
    check("§8 replay idempotent, tek parti", r8b.idempotent === true && r8a.data.id === r8b.data.id && (await prisma.batch.count({ where: { workOrderId: wo8.id } })) === 1);
  } finally {
    const batchIds = (await prisma.batch.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((b) => b.id);
    const stepIds = (await prisma.workOrderStep.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((s) => s.id);
    const cardIds = (await prisma.travelerCard.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((c) => c.id);
    await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.rollMovement.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...rollIds, ...woIds, ...batchIds, ...stepIds] } } });
    await prisma.roll.deleteMany({ where: { OR: [{ id: { in: rollIds } }, { itemId: { in: [fabric.id, fabric2.id] } }] } });
    await prisma.travelerCardScan.deleteMany({ where: { cardId: { in: cardIds } } });
    await prisma.travelerCard.deleteMany({ where: { id: { in: cardIds } } });
    await prisma.batch.deleteMany({ where: { workOrderId: { in: woIds } } });
    await prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: woIds } } });
    await prisma.workOrder.deleteMany({ where: { id: { in: woIds } } });
    await prisma.doffEvent.deleteMany({ where: { machineId: { in: loomIds } } });
    await prisma.machineRun.deleteMany({ where: { machineId: { in: loomIds } } });
    await prisma.weavingOrder.deleteMany({ where: { id: { in: weavingIds } } });
    await prisma.machine.deleteMany({ where: { id: { in: loomIds } } });
    await prisma.item.deleteMany({ where: { id: { in: [fabric.id, fabric2.id] } } });
    await prisma.station.deleteMany({ where: { id: stLoom.id } });
    for (const key of FLAGS) {
      const eski = foto.find((f) => f.key === key);
      if (eski) await prisma.systemSetting.upsert({ where: { key }, create: { key, value: eski.value as Prisma.InputJsonValue }, update: { value: eski.value as Prisma.InputJsonValue } });
      else await prisma.systemSetting.deleteMany({ where: { key } });
    }
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await pool.end();
  process.exitCode = fail > 0 ? 1 : 0;
}

main().catch(async (e) => {
  console.error("HATA", e);
  await pool.end().catch(() => undefined);
  process.exitCode = 1;
});
