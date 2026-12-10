// =============================================================================
// BEKÇİ — TOPUN ÇIKIŞ ANI KALİTE + ENİ DONAR (Roll.exitQualityGrade / exitWidth, 2026-12-07)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_roll_exit_freeze
// =============================================================================
// KORUNAN: top üretimden çıktığı an (son adım finalize · Tambur kesim çocuğu · son adım
// fason doğuşu) kalite kodu + en TEK yazardan (`helpers/roll-exit-freeze.helper.ts`)
// kopyalanır; sonraki kalite/en düzeltmesi bu kolonlara dokunmaz. Eski toplar için
// geri doldurma çekirdeği (`scripts/lib/roll-exit-backfill.ts`) dry-run yazmaz,
// --apply yalnız boşları doldurur, ikinci koşu 0.
//   §1 son adım finalize (`finalizeRollsAtLastStep`) gerçek yoldan yazar
//   §2 statik: doğuş yolları `frozenExitData` yayar; `src/`de çıkış kolonuna başka yazar yok
//      (kalite/en düzeltmesi dokunmaz)
//   §3 fason kabulü: son adımsa doğan top donar, ara adımsa donmaz
//   §4 geri doldurma: dry-run yazmaz · apply künye/top kaynağından doldurur · ikinci koşu 0
//
// NEGATİF SONDALAR (2026-12-07, her biri md5 ile geri alındı):
//   1) roll-finalize `frozenExitData` yayılımı kaldırıldı → §2a + §1 kırmızı (❌ 3)
//   2) `writeExitBatch` koşulsuz yazdı (IS NULL koşulu yok) → §4 dolu kolon ezildi (❌ 1)
//   3) receive.ts son adım koşulu kaldırıldı (her doğuş donar) → §3 ara adım kırmızı (❌ 1)
// =============================================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import prisma, { pool } from "../src/lib/prisma";
import { finalizeRollsAtLastStep } from "../src/services/helpers/roll-finalize.helper";
import { SubcontractorService } from "../src/services/subcontractor.service";
import { TravelerCardService } from "../src/services/traveler-card.service";
import { runExitBackfill, writeExitBatch } from "./lib/roll-exit-backfill";
import { walkTs } from "./lib/ts-tarama";
import { roleGrade } from "./fixture-quality-grade";
import { ensureTestDyeHouse } from "./fixture-subcontractor";
import { fixtureWarehouseId } from "./fixture-warehouse";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const ROOT = join(__dirname, "..");
const exitOf = (id: string) =>
  prisma.roll.findUniqueOrThrow({ where: { id }, select: { status: true, exitQualityGrade: true, exitWidth: true, qualityGrade: true, width: true } });

async function main(): Promise<void> {
  const ts = Date.now();
  const woIds: string[] = [];
  const rollIds: string[] = [];
  let itemId = "";
  let seq = 0;
  try {
    // ── §2 STATİK (DB'siz) ────────────────────────────────────────────────────
    {
      const SVC = "src/services/";
      const writers = [
        "helpers/roll-finalize.helper.ts",
        "tambur/finalize.ts",
        "tambur/open-fabric-cut.ts",
        "tambur/open-fabric-finalize.ts",
        "tambur/warehouse-cut-finalize.ts",
        "tambur/warehouse-cut.ts",
        "subcontractor/receive.ts",
      ];
      const missing = writers.filter((f) => !/\.\.\.\(?[^\n]*frozenExitData\(/.test(readFileSync(join(ROOT, SVC + f), "utf8")));
      check("§2a her çıkış yolu `frozenExitData` yayar (finalize · 5 Tambur doğuşu · fason son adım)", missing.length === 0, missing.join(", ") || `${writers.length} dosya`);
      // Çıkış kolonuna DEĞER atayan (select `: true` dışı) tek yer dondurma helper'ı olmalı.
      const offenders: string[] = [];
      for (const abs of walkTs(join(ROOT, "src"))) {
        const rel = abs.slice(ROOT.length + 1);
        if (rel === `${SVC}helpers/roll-exit-freeze.helper.ts`) continue;
        const text = readFileSync(abs, "utf8");
        for (const m of text.matchAll(/\b(exitQualityGrade|exitWidth)\s*:\s*([^,}\n]+)/g)) {
          if (m[2].trim() !== "true") offenders.push(`${rel}: ${m[0].trim()}`);
        }
      }
      check("§2b `src/`de çıkış kolonlarına başka yazar yok (kalite/en düzeltmesi dokunmaz)", offenders.length === 0, offenders.slice(0, 5).join(" | ") || "temiz");
    }

    const admin = await ensureTestAdmin();
    const ic = await prisma.station.findFirst({ where: { code: "TAMBUR_1" }, select: { id: true } });
    const boya = await prisma.station.findFirst({ where: { code: "BOYA_FASON" }, select: { id: true } });
    const dyeHouse = await ensureTestDyeHouse();
    const whId = await fixtureWarehouseId();
    // Kalite kodu kurulumun kataloğundan, rolden çözülür (literal yok — test_quality_code_literal).
    const g1 = (await roleGrade("FIRST")).code;
    const g2 = (await roleGrade("SECOND")).code;
    check("fixture hazır (TEST-ADMIN + TAMBUR_1 + BOYA_FASON + fason firma)", Boolean(admin && ic && boya && dyeHouse));
    if (!admin || !ic || !boya) return;
    const userId = admin.id;
    const item = await prisma.item.create({
      data: { code: `TEST-EXIT-${ts}`, name: `TEST ROLL EXIT ${ts}`, itemType: "FABRIC", unit: "MT" },
      select: { id: true },
    });
    itemId = item.id;

    async function makeWo(tag: string, stations: string[]) {
      const wo = await prisma.workOrder.create({
        data: {
          workOrderNumber: `TEST-EXIT-${tag}-${ts}`,
          status: "IN_PROGRESS",
          type: "STOCK_PRODUCTION",
          targetItemId: item.id,
          steps: { create: stations.map((sid, i) => ({ stationId: sid, stepSequence: i + 1, status: "PENDING" as const })) },
        },
        select: { id: true, steps: { select: { id: true }, orderBy: { stepSequence: "asc" } } },
      });
      woIds.push(wo.id);
      await prisma.$transaction((tx) => new TravelerCardService().createForWorkOrder(tx, wo.id, userId));
      return { id: wo.id, steps: wo.steps.map((s) => s.id) };
    }

    // ── §1 SON ADIM FINALIZE ──────────────────────────────────────────────────
    {
      const wo = await makeWo("F", [ic.id]);
      const r = await prisma.roll.create({
        data: {
          barcode: `TST-EXIT-${ts}-${++seq}`, itemId: item.id, initialQty: 100, currentQty: 100, status: "IN_PRODUCTION",
          currentStepId: wo.steps[0], producedInStepId: wo.steps[0], warehouseId: whId, width: 245, qualityGrade: null,
        },
        select: { id: true },
      });
      rollIds.push(r.id);
      const before = await exitOf(r.id);
      check("§1 kurulum: çıkış kolonu boş (donmamış)", before.exitQualityGrade === null && before.exitWidth === null);
      await prisma.$transaction((tx) => finalizeRollsAtLastStep(tx, [r.id], { workOrderStepId: wo.steps[0] }));
      const after = await exitOf(r.id);
      check("§1 finalize: kalitesiz çıktı '' ile dondu, en 245", after.exitQualityGrade === "" && Number(after.exitWidth) === 245, `${JSON.stringify(after.exitQualityGrade)} ${String(after.exitWidth)} ${after.status}`);
      // Kalite/en düzeltmesi canlı kolonları değiştirir; donmuş kolonlar AYNI kalır (yazar yok — §2b).
      await prisma.roll.update({ where: { id: r.id }, data: { qualityGrade: g1, width: 230 } });
      const fixed = await exitOf(r.id);
      check("§1 düzeltme sonrası çıkış kolonu değişmedi", fixed.exitQualityGrade === "" && Number(fixed.exitWidth) === 245 && fixed.qualityGrade === g1);
    }

    // ── §3 FASON KABULÜ ───────────────────────────────────────────────────────
    const sub = new SubcontractorService();
    for (const variant of ["SON", "ARA"] as const) {
      const wo = await makeWo(`S-${variant}`, variant === "SON" ? [boya.id] : [boya.id, ic.id]);
      const r = await prisma.roll.create({
        data: { barcode: `TST-EXIT-${ts}-${++seq}`, itemId: item.id, initialQty: 100, currentQty: 100, status: "STOCK", warehouseId: whId, width: 250, createdById: userId },
        select: { id: true },
      });
      rollIds.push(r.id);
      await sub.dispatch({ workOrderId: wo.id, stepId: wo.steps[0], subcontractorId: dyeHouse.id, rollIds: [r.id] }, userId);
      await sub.receive(
        { workOrderId: wo.id, stepId: wo.steps[0], subcontractorId: dyeHouse.id, returns: [{ rollId: r.id, receivedQty: 100 }], newRolls: [{ qty: 100 }] },
        userId,
      );
      const born = await prisma.roll.findMany({ where: { parentReceipt: { workOrderId: wo.id } }, select: { id: true, status: true, exitQualityGrade: true, exitWidth: true, width: true } });
      rollIds.push(...born.map((b) => b.id));
      const b = born[0];
      if (variant === "SON") {
        check("§3 son adım fason: doğan top WAREHOUSE ve dondu ('' + doğuş eni)", born.length === 1 && b.status === "WAREHOUSE" && b.exitQualityGrade === "" && String(b.exitWidth) === String(b.width), JSON.stringify(born));
      } else {
        check("§3 ara adım fason: doğan top işlemde, çıkış kolonu BOŞ", born.length === 1 && b.status === "IN_PRODUCTION" && b.exitQualityGrade === null && b.exitWidth === null, JSON.stringify(born));
      }
    }

    // ── §4 GERİ DOLDURMA ÇEKİRDEĞİ ────────────────────────────────────────────
    {
      const wo = await makeWo("B", [ic.id]);
      const mk = async (qualityGrade: string | null, width: number) => {
        const x = await prisma.roll.create({
          data: { barcode: `TST-EXIT-${ts}-${++seq}`, itemId: item.id, initialQty: 50, currentQty: 50, status: "WAREHOUSE", warehouseId: whId, producedInStepId: wo.steps[0], qualityGrade, width },
          select: { id: true },
        });
        rollIds.push(x.id);
        return x.id;
      };
      const ids = [await mk(g1, 300), await mk(null, 280)];
      const dry = await runExitBackfill(prisma, { apply: false, scopeIds: ids, sampleSize: 10 });
      const stillEmpty = await prisma.roll.count({ where: { id: { in: ids }, exitQualityGrade: null } });
      check("§4 dry-run: 2 aday planlandı, hiçbir şey yazılmadı", dry.planned === 2 && dry.written === 0 && stillEmpty === 2, `${dry.planned}/${dry.written}/${stillEmpty}`);
      const applied = await runExitBackfill(prisma, { apply: true, scopeIds: ids });
      const a = await exitOf(ids[0]);
      const n = await exitOf(ids[1]);
      check("§4 apply: topun bugünkü değerinden doldu (1. kalite/300 · ''/280)", applied.written === 2 && a.exitQualityGrade === g1 && Number(a.exitWidth) === 300 && n.exitQualityGrade === "" && Number(n.exitWidth) === 280, `${applied.written} ${a.exitQualityGrade}/${String(a.exitWidth)} ${JSON.stringify(n.exitQualityGrade)}/${String(n.exitWidth)}`);
      await prisma.roll.update({ where: { id: ids[0] }, data: { qualityGrade: g2 } });
      const again = await runExitBackfill(prisma, { apply: true, scopeIds: ids });
      const a2 = await exitOf(ids[0]);
      check("§4 ikinci koşu: aday 0, dolu kolon ezilmedi (idempotent)", again.planned === 0 && again.written === 0 && a2.exitQualityGrade === g1, `${again.planned}/${again.written} ${a2.exitQualityGrade}`);
      // Yarış penceresi: plan alındıktan sonra canlı yazım doldurursa yazım onu EZMEZ (IS NULL koşulu).
      const overwrite = await writeExitBatch(prisma, [{ id: ids[0], barcode: null, exitQualityGrade: g2, exitWidth: "1", source: "TOP" }]);
      check("§4 dolu kolona yazım 0 satır (IS NULL koşulu)", overwrite === 0 && (await exitOf(ids[0])).exitQualityGrade === g1, String(overwrite));
    }
  } finally {
    const recIds = (await prisma.subcontractorReceipt.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((r) => r.id);
    const dispIds = (await prisma.subcontractorDispatch.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((d) => d.id);
    const born = await prisma.roll.findMany({ where: { OR: [{ parentReceipt: { workOrderId: { in: woIds } } }, { id: { in: rollIds } }] }, select: { id: true } });
    const ids = [...new Set([...rollIds, ...born.map((b) => b.id)])];
    await prisma.subcontractorReceiptItem.deleteMany({ where: { receiptId: { in: recIds } } }).catch(() => {});
    await prisma.subcontractorReceiptProperty.deleteMany({ where: { receiptId: { in: recIds } } }).catch(() => {});
    await prisma.subcontractorDispatchItem.deleteMany({ where: { dispatchId: { in: dispIds } } }).catch(() => {});
    await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: ids }, reversesMovementId: { not: null } } }).catch(() => {});
    await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: ids } } }).catch(() => {});
    await prisma.rollVariance.deleteMany({ where: { rollId: { in: ids } } }).catch(() => {});
    await prisma.subcontractorReceipt.deleteMany({ where: { id: { in: recIds } } }).catch(() => {});
    await prisma.subcontractorDispatch.deleteMany({ where: { id: { in: dispIds } } }).catch(() => {});
    await prisma.rollMovement.deleteMany({ where: { rollId: { in: ids } } }).catch(() => {});
    await prisma.rollOperation.deleteMany({ where: { rollId: { in: ids } } }).catch(() => {});
    await prisma.roll.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
    await prisma.travelerCard.deleteMany({ where: { workOrderId: { in: woIds } } }).catch(() => {});
    await prisma.batch.deleteMany({ where: { workOrderId: { in: woIds } } }).catch(() => {});
    await prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: woIds } } }).catch(() => {});
    await prisma.workOrder.deleteMany({ where: { id: { in: woIds } } }).catch(() => {});
    if (itemId) await prisma.item.deleteMany({ where: { id: itemId } }).catch(() => {});
  }

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  await pool.end();
  process.exitCode = fail > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error("Beklenmeyen hata:", err);
  process.exitCode = 1;
});
