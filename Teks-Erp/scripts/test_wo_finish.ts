// =============================================================================
// BEKÇİ — İŞ EMRİNİ BİTİR (iptal | kapatma), toplar NEREDE OLURSA OLSUN (2026-12-07; Adnan kurulumundaki bekçinin uyarlaması)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_wo_finish
// =============================================================================
// Kullanıcı kararı: iş emri her durumda sonlandırılabilir; fason/boyahane/kurşun/
// tambur fark etmez. Karar top grubu başına: Ham stoğa (varsayılan) / Fire /
// Hatalı kayıt; fasondaki fire iki türlü (Fasoncu: sevk gerçek, karneye girer ·
// Fabrika: sevk iptal, iç fire). Önizleme ile uygulama TEK sınıflayıcıdan doğar.
//
// Ölçülenler (servis düzeyi, gerçek fason sevki/kabulü ile):
//   §A ham top istasyonda → ham stok + üretime alma satırının BAĞLI tersi;
//      sebepsiz 400 · bayat kapsam 409 (yazmaz) · çift gönderim 409 (yazmaz)
//   §B gerçek sevk: B1 ham stok (sevk iptali + ters satır) · B2 Fire-Fasoncu
//      (sevk gerçek, kalan kapandı) · B3 Fire-Fabrika (sevk iptal + iç fire) ·
//      B4 üretime alınmış topun sevki → içeri alma (flipBack) + bağlı ters
//   §C kısmi kabul kalanı: ham stoğa ve fabrika firesi
//   §D boyalı (fason dönüşü) top: ham stok renkli + barkod · fire · hatalı kayıt;
//      kapatmada boyalı top ham stoğa ÇEKİLEMEZ (400)
//   §E depodaki çıktı dokunulmaz (önizlemede sayılır, iptal engellemez)
//   §F kapatma yolunda fasondaki topun seçimi uygulanır
//   §G yarış: iki eşzamanlı bitirme → biri 409, defter tek kez yazılır
//   §H ölçülmemiş (0 m) top ham stoğa: metresiz/0 m → 400 WO_FINISH_METERS_REQUIRED
//      (yazmaz) · metreli → topa yazıldı, `initialQty` aşımı sapma defterinde
//      (OVERAGE · WO_FINISH_MEASURE · `initialQtyRaise`) + giriş satırı o metreyle ·
//      metresi olan top etkilenmez · fire metre istemez · kapatma yolu da sorar
//   §F9 bitirme yeniden işlem sınıfına (`reworkBillable`) dokunmaz
//   §S statik: uçlar alt router'da yalnız workorder:write · roll:manual-adjust aranmaz ·
//      önizleme ve uygulama aynı sınıflayıcıyı çağırır · eski uçlar duruyor
//
// NEGATİF SONDALAR (2026-12-07, her biri geri alındı — sonuçlar `docs/bekci-harita/is-emri.md`):
//   1) applyFinishFlipBackTx döngüsü boşaltıldı → B4 + F kırmızı (❌ 7)
//   2) cancel.ts scrapTrail geçişi kaldırıldı → D fire izi kırmızı (❌ 2)
//   3) motorStockRollIds boş verildi → C-STOCK + D + H1 ham stok kırmızı (❌ 8)
//   4) `resolveDecisions` kapsam karşılaştırması kapatıldı → A bayat kapsam + G2 kırmızı (❌ 5)
//      (tx içi `assertFinishScopeTx` ikinci kat: servis okuması ile tx arasındaki pencere — sondası yok, enjeksiyonsuz ulaşılamaz)
//   5) applyFinishMetersTx sapma satırı yazmadı → H1 defter kırmızı (❌ 1)
// =============================================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import prisma, { pool } from "../src/lib/prisma";
import { WorkOrderFinishService } from "../src/services/workorder-finish.service";
import type { FinishInput } from "../src/services/helpers/workorder-finish-decisions.helper";
import { VARIANCE_SOURCES } from "../src/constants/variance-reasons";
import { SubcontractorService } from "../src/services/subcontractor.service";
import { TravelerCardService } from "../src/services/traveler-card.service";
import { postProductionIssuesTx } from "../src/services/helpers/production-issue-ledger.helper";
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

type Err = { code?: string; status?: number; message: string };
async function errorOf(fn: () => Promise<unknown>): Promise<Err | null> {
  try {
    await fn();
    return null;
  } catch (err) {
    const e = err as { message: string; statusCode?: number; details?: { code?: string } };
    return { code: e.details?.code, status: e.statusCode, message: e.message };
  }
}

const SCRAP_CODE = "BOYA_HATASI";
const svc = new WorkOrderFinishService();
const sub = new SubcontractorService();

async function main(): Promise<void> {
  const ts = Date.now();
  const woIds: string[] = [];
  const rollIds: string[] = [];
  let itemId = "";
  let seq = 0;

  try {
    const admin = await ensureTestAdmin();
    const boya = await prisma.station.findFirst({ where: { code: "BOYA_FASON" }, select: { id: true } });
    const ic = await prisma.station.findFirst({ where: { code: "TAMBUR_1" }, select: { id: true } });
    const dyeHouse = await ensureTestDyeHouse();
    const color = await prisma.color.findFirst({ where: { code: "MAVI" }, select: { id: true } });
    const whId = await fixtureWarehouseId();
    check("fixture hazır (TEST-ADMIN + BOYA_FASON + TAMBUR_1 + fason firma + MAVI)", Boolean(admin && boya && ic && dyeHouse && color));
    if (!admin || !boya || !ic || !color) return;
    const userId = admin.id;
    const item = await prisma.item.create({
      data: { code: `TEST-FIN-${ts}`, name: `TEST WO FINISH ${ts}`, itemType: "FABRIC", unit: "MT" },
      select: { id: true },
    });
    itemId = item.id;

    async function makeWo(tag: string, stations: string[], reworkBillable: boolean | null = null) {
      const wo = await prisma.workOrder.create({
        data: {
          workOrderNumber: `TEST-FIN-${tag}-${ts}`,
          status: "IN_PROGRESS",
          reworkBillable,
          type: "STOCK_PRODUCTION",
          targetItemId: item.id,
          steps: { create: stations.map((sid, i) => ({ stationId: sid, stepSequence: i + 1, status: "PENDING" as const })) },
        },
        select: { id: true, steps: { select: { id: true, stepSequence: true }, orderBy: { stepSequence: "asc" } } },
      });
      woIds.push(wo.id);
      await prisma.$transaction((tx) => new TravelerCardService().createForWorkOrder(tx, wo.id, userId));
      return { id: wo.id, steps: wo.steps.map((s) => s.id) };
    }
    async function stockRoll(qty = 100) {
      const r = await prisma.roll.create({
        data: {
          barcode: `TST-FIN-${ts}-${++seq}`, itemId: item.id, initialQty: qty, currentQty: qty,
          status: "STOCK", warehouseId: whId, width: 250, createdById: userId,
        },
        select: { id: true },
      });
      rollIds.push(r.id);
      return r.id;
    }
    /** Raftaki topu adıma üretime alır — PRODUCTION_ISSUE satırıyla (üretime alma yolunun defter izi). */
    async function issueTo(rollId: string, stepId: string) {
      await prisma.$transaction(async (tx) => {
        const r = await tx.roll.findUniqueOrThrow({ where: { id: rollId }, select: { id: true, status: true, warehouseId: true, currentQty: true } });
        await postProductionIssuesTx(tx, [r], { workOrderStepId: stepId, userId });
        await tx.roll.update({ where: { id: rollId }, data: { status: "IN_PRODUCTION", currentStepId: stepId } });
      });
      const issue = await prisma.warehouseMovement.findFirst({ where: { rollId, reasonCode: "PRODUCTION_ISSUE" }, select: { id: true } });
      return issue!.id;
    }
    async function dispatch(woId: string, stepId: string, ids: string[]) {
      await sub.dispatch({ workOrderId: woId, stepId, subcontractorId: dyeHouse.id, rollIds: ids }, userId);
      const d = await prisma.subcontractorDispatch.findFirst({ where: { workOrderId: woId, stepId }, orderBy: { createdAt: "desc" }, select: { id: true } });
      return d!.id;
    }
    /** Önizlemeyi okur ve her grubu aynı kararla geri gönderen girdi kurar. */
    async function inputFrom(woId: string, mode: "CANCEL" | "CLOSE", decide: (g: { key: string; place: string }) => Partial<FinishInput["groups"][number]>, extra: Partial<FinishInput> = {}): Promise<FinishInput> {
      const p = (await svc.getFinishPreview(woId)).data;
      return {
        mode,
        reason: "bekçi bitirme",
        groups: p.groups.map((g) => ({ key: g.key, rollIds: g.rollIds, action: "STOCK" as const, ...decide(g) })),
        ...extra,
      };
    }
    const rollOf = (id: string) => prisma.roll.findUniqueOrThrow({ where: { id }, select: { status: true, currentStepId: true, barcode: true, colorId: true, cancelReason: true, cancelReasonCode: true, preCancelStatus: true, warehouseId: true } });
    const woStatus = async (id: string) => (await prisma.workOrder.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
    const reversalOf = (movementId: string) => prisma.warehouseMovement.count({ where: { reversesMovementId: movementId } });

    // ── §A HAM TOP İSTASYONDA ──────────────────────────────────────────────────
    {
      const wo = await makeWo("A", [ic.id], false);
      const r = await stockRoll();
      const issueId = await issueTo(r, wo.steps[0]);
      const p = (await svc.getFinishPreview(wo.id)).data;
      check("A önizleme: tek İSTASYON grubu, top içinde", p.groups.length === 1 && p.groups[0].place === "STATION" && p.groups[0].rollIds[0] === r, JSON.stringify(p.groups.map((g) => g.key)));
      const base = await inputFrom(wo.id, "CANCEL", () => ({}));
      const noReason = await errorOf(() => svc.finish(wo.id, { ...base, reason: " " }, userId));
      check("A sebepsiz → 400 REASON_REQUIRED", noReason?.status === 400 && noReason.code === "REASON_REQUIRED", `${noReason?.status} ${noReason?.code}`);
      const stale = await errorOf(() => svc.finish(wo.id, { ...base, groups: base.groups.map((g) => ({ ...g, rollIds: [] })) }, userId));
      check("A bayat kapsam → 409 FINISH_SCOPE_CHANGED", stale?.status === 409 && stale.code === "FINISH_SCOPE_CHANGED", `${stale?.status} ${stale?.code}`);
      check("A bayat kapsam hiçbir şey yazmadı", (await woStatus(wo.id)) === "IN_PROGRESS" && (await rollOf(r)).status === "IN_PRODUCTION");
      const ok = await errorOf(() => svc.finish(wo.id, base, userId));
      check("A bitirme geçti", ok === null, ok?.message ?? "");
      const rr = await rollOf(r);
      check("A iş emri İPTAL", (await woStatus(wo.id)) === "CANCELLED");
      const rb = await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id }, select: { reworkBillable: true } });
      check("§F9 bitirme yeniden işlem sınıfına dokunmadı (reworkBillable=false kaldı)", rb.reworkBillable === false, String(rb.reworkBillable));
      check("A top ham stokta, adımsız, depolu", rr.status === "STOCK" && rr.currentStepId === null && rr.warehouseId === whId, rr.status);
      check("A üretime alma satırının BAĞLI tersi tek", (await reversalOf(issueId)) === 1);
      check("A önizleme kümesi = değişen küme", p.groups.flatMap((g) => g.rollIds).join() === r);
      const again = await errorOf(() => svc.finish(wo.id, base, userId));
      check("A çift gönderim → 409", again?.status === 409, `${again?.status} ${again?.code}`);
      check("A çift gönderim ikinci kez YAZMADI", (await reversalOf(issueId)) === 1);
    }

    // ── §B GERÇEK FASON SEVKİ ──────────────────────────────────────────────────
    {
      // B1 ham stok — depodan sevk edilmiş top: sevk iptali + FASON_DISPATCH tersi.
      const wo = await makeWo("B1", [boya.id]);
      const r = await stockRoll();
      const dId = await dispatch(wo.id, wo.steps[0], [r]);
      const fwd = await prisma.warehouseMovement.findFirst({ where: { rollId: r, reasonCode: "FASON_DISPATCH" }, select: { id: true } });
      const p = (await svc.getFinishPreview(wo.id)).data;
      check("B1 önizleme: FASON grubu", p.groups.length === 1 && p.groups[0].place === "FASON", p.groups.map((g) => g.key).join());
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "STOCK" })), userId));
      check("B1 bitirme geçti", err === null, err?.message ?? "");
      const d = await prisma.subcontractorDispatch.findUniqueOrThrow({ where: { id: dId }, select: { cancelledAt: true } });
      check("B1 sevk İPTAL edildi", d.cancelledAt !== null);
      check("B1 top ham stokta", (await rollOf(r)).status === "STOCK");
      check("B1 FASON_DISPATCH satırının bağlı tersi var", fwd !== null && (await reversalOf(fwd.id)) === 1);
      check("B1 iş emri İPTAL", (await woStatus(wo.id)) === "CANCELLED");
    }
    {
      // B2 Fire-Fasoncu — sevk gerçek kalır, kalan kapanır (karneye girer).
      const wo = await makeWo("B2", [boya.id]);
      const r = await stockRoll();
      const dId = await dispatch(wo.id, wo.steps[0], [r]);
      const noParty = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "SCRAP" }), { scrapReasonCode: SCRAP_CODE }), userId));
      check("B2 fasonda fire, taraf yok → 400 SCRAP_PARTY_REQUIRED", noParty?.status === 400 && noParty.code === "SCRAP_PARTY_REQUIRED", `${noParty?.status} ${noParty?.code}`);
      const noScrap = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "SCRAP", scrapParty: "SUBCONTRACTOR" })), userId));
      check("B2 fire sebebi yok → 400", noScrap?.status === 400 && noScrap.code === "REASON_REQUIRED", `${noScrap?.status} ${noScrap?.code}`);
      check("B2 ret sonrası top fasonda kaldı", (await rollOf(r)).status === "AT_SUBCONTRACTOR");
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "SCRAP", scrapParty: "SUBCONTRACTOR" }), { scrapReasonCode: SCRAP_CODE }), userId));
      check("B2 bitirme geçti", err === null, err?.message ?? "");
      const d = await prisma.subcontractorDispatch.findUniqueOrThrow({ where: { id: dId }, select: { cancelledAt: true } });
      const item2 = await prisma.subcontractorDispatchItem.findFirst({ where: { rollId: r }, select: { remainderClosedAt: true } });
      const v = await prisma.rollVariance.findFirst({ where: { rollId: r, source: "SUBCONTRACTOR_REMAINDER" }, select: { qty: true } });
      check("B2 sevk GERÇEK kaldı (iptal yok)", d.cancelledAt === null);
      check("B2 kalem kapandı + fasoncu kalanı sapma defterinde", item2?.remainderClosedAt != null && Number(v?.qty) === 100, `${Number(v?.qty)}`);
      check("B2 top SUBCONTRACTOR_CONSUMED", (await rollOf(r)).status === "SUBCONTRACTOR_CONSUMED");
      check("B2 iş emri İPTAL (tek adımlı WO'nun kendiliğinden kapanışı engel değil)", (await woStatus(wo.id)) === "CANCELLED");
    }
    {
      // B3 Fire-Fabrika — sevk iptal, iç fire (izli).
      const wo = await makeWo("B3", [boya.id]);
      const r = await stockRoll();
      const dId = await dispatch(wo.id, wo.steps[0], [r]);
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "SCRAP", scrapParty: "FACTORY" }), { scrapReasonCode: SCRAP_CODE }), userId));
      check("B3 bitirme geçti", err === null, err?.message ?? "");
      const d = await prisma.subcontractorDispatch.findUniqueOrThrow({ where: { id: dId }, select: { cancelledAt: true } });
      const rr = await rollOf(r);
      check("B3 sevk İPTAL edildi", d.cancelledAt !== null);
      check("B3 top FİRE, iz kolonunda fire kodu", rr.status === "SCRAP" && rr.cancelReasonCode === SCRAP_CODE, `${rr.status} ${rr.cancelReasonCode}`);
      check("B3 fasoncu sapması YOK (karneye girmez)", (await prisma.rollVariance.count({ where: { rollId: r, source: "SUBCONTRACTOR_REMAINDER" } })) === 0);
    }
    {
      // B4 üretime alınmış (KK1 sonrası) top sevkte → sevk iptali + içeri alma + ham stok.
      const wo = await makeWo("B4", [ic.id, boya.id]);
      const r = await stockRoll();
      const issueId = await issueTo(r, wo.steps[1]);
      const dId = await dispatch(wo.id, wo.steps[1], [r]);
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "STOCK" })), userId));
      check("B4 bitirme geçti (sevk iptali → işlemdeki kümeye içeri alma)", err === null, err?.message ?? "");
      const d = await prisma.subcontractorDispatch.findUniqueOrThrow({ where: { id: dId }, select: { cancelledAt: true } });
      check("B4 sevk İPTAL", d.cancelledAt !== null);
      check("B4 top ham stokta", (await rollOf(r)).status === "STOCK");
      check("B4 üretime alma satırının bağlı tersi tek", (await reversalOf(issueId)) === 1);
      check("B4 iş emri İPTAL", (await woStatus(wo.id)) === "CANCELLED");
    }

    // ── §C KISMİ KABUL KALANI ──────────────────────────────────────────────────
    for (const variant of ["STOCK", "SCRAP"] as const) {
      const wo = await makeWo(`C-${variant}`, [boya.id, ic.id]);
      const r = await stockRoll();
      await dispatch(wo.id, wo.steps[0], [r]);
      await sub.receive(
        { workOrderId: wo.id, stepId: wo.steps[0], subcontractorId: dyeHouse.id, returns: [{ rollId: r, receivedQty: 51 }], newRolls: [{ qty: 51 }] },
        userId,
      );
      const born = await prisma.roll.findMany({ where: { parentReceipt: { workOrderId: wo.id } }, select: { id: true } });
      rollIds.push(...born.map((b) => b.id));
      const p = (await svc.getFinishPreview(wo.id)).data;
      const fasonGroup = p.groups.find((g) => g.place === "FASON");
      check(`C-${variant} kurulum: kalan fasonda (FASON grubu)`, fasonGroup?.rollIds.includes(r) === true, p.groups.map((g) => `${g.key}:${g.rollCount}`).join(" "));
      const err = await errorOf(async () =>
        svc.finish(
          wo.id,
          await inputFrom(wo.id, "CANCEL", (g) => (g.place === "FASON" && variant === "SCRAP" ? { action: "SCRAP", scrapParty: "FACTORY" } : { action: variant }), { scrapReasonCode: SCRAP_CODE }),
          userId,
        ),
      );
      check(`C-${variant} bitirme geçti`, err === null, err?.message ?? "");
      const rr = await rollOf(r);
      const item3 = await prisma.subcontractorDispatchItem.findFirst({ where: { rollId: r }, select: { remainderClosedAt: true } });
      check(`C-${variant} kalan kalemi kapandı`, item3?.remainderClosedAt != null);
      check(`C-${variant} kalan topu ${variant === "STOCK" ? "ham stokta" : "fire"}`, rr.status === variant, rr.status);
      const mv = await prisma.warehouseMovement.findMany({ where: { rollId: r }, select: { qty: true, fromWarehouseId: true, toWarehouseId: true, reasonCode: true } });
      const net = mv.reduce((s, m) => s + (m.toWarehouseId ? Number(m.qty) : 0) - (m.fromWarehouseId ? Number(m.qty) : 0), 0);
      // Fixture topunun giriş satırı yok (taban 0); sevk −100 yazdı. Rafa dönen 49 m kalan
      // defterde de rafa girmeli (net + 100 = 49); fire defterden düşmüş kalır (net −100).
      const qty = Number((await prisma.roll.findUniqueOrThrow({ where: { id: r }, select: { currentQty: true } })).currentQty);
      const wantNet = variant === "STOCK" ? qty - 100 : -100;
      check(`C-${variant} kalanın stok defteri statüsüyle tutarlı`, Math.abs(net - wantNet) < 0.001, `${mv.map((m) => `${m.reasonCode}:${m.fromWarehouseId ? "-" : "+"}${Number(m.qty)}`).join(" ")} net=${net} beklenen=${wantNet}`);
      check(`C-${variant} iş emri İPTAL`, (await woStatus(wo.id)) === "CANCELLED");
      const bornStatuses = await prisma.roll.findMany({ where: { id: { in: born.map((b) => b.id) } }, select: { status: true } });
      check(`C-${variant} kabulle doğan boyalı top karar kümesinde işlendi (işlemde kalmadı)`, bornStatuses.every((b) => b.status !== "IN_PRODUCTION"), bornStatuses.map((b) => b.status).join());
    }

    // ── §D BOYALI (FASON DÖNÜŞÜ) TOP KURŞUN/TAMBURDA ───────────────────────────
    {
      const wo = await makeWo("D", [ic.id]);
      const mk = async () => {
        const x = await prisma.roll.create({
          data: { itemId: item.id, initialQty: 80, currentQty: 80, status: "IN_PRODUCTION", currentStepId: wo.steps[0], entrySource: "SUBCONTRACTOR_RETURN", colorId: color.id, width: 250 },
          select: { id: true },
        });
        rollIds.push(x.id);
        return x.id;
      };
      const [dStock, dScrap, dCancel] = [await mk(), await mk(), await mk()];
      const closeErr = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CLOSE", () => ({ action: "STOCK" })), userId));
      check("D kapatmada boyalı top ham stoğa çekilemez → 400", closeErr?.status === 400, `${closeErr?.status} ${closeErr?.message?.slice(0, 60)}`);
      const err = await errorOf(async () =>
        svc.finish(
          wo.id,
          await inputFrom(wo.id, "CANCEL", () => ({ action: "STOCK" }), {
            scrapReasonCode: SCRAP_CODE,
            rolls: [
              { rollId: dScrap, action: "SCRAP" },
              { rollId: dCancel, action: "CANCELLED" },
            ],
          }),
          userId,
        ),
      );
      check("D bitirme geçti (top top ezme ile üç karar)", err === null, err?.message ?? "");
      const s = await rollOf(dStock);
      check("D ham stok: STOCK + renk korundu", s.status === "STOCK" && s.colorId === color.id, `${s.status}`);
      check("D ham stok: barkodsuz top barkod aldı", s.barcode !== null, s.barcode ?? "—");
      check("D ham stok: depo damgası + giriş satırı", s.warehouseId !== null && (await prisma.warehouseMovement.count({ where: { rollId: dStock } })) >= 1);
      const f = await rollOf(dScrap);
      check("D fire: SCRAP + fire kodu iz kolonunda", f.status === "SCRAP" && f.cancelReasonCode === SCRAP_CODE, `${f.status} ${f.cancelReasonCode}`);
      check("D fire: preCancelStatus IN_PRODUCTION", f.preCancelStatus === "IN_PRODUCTION", `${f.preCancelStatus}`);
      const c = await rollOf(dCancel);
      check("D hatalı kayıt: CANCELLED + sebep kolonda", c.status === "CANCELLED" && c.cancelReason === "bekçi bitirme", `${c.status} ${c.cancelReason}`);
      check("D iş emri İPTAL", (await woStatus(wo.id)) === "CANCELLED");
    }

    // ── §E DEPODAKİ ÇIKTI DOKUNULMAZ ───────────────────────────────────────────
    {
      const wo = await makeWo("E", [ic.id]);
      const raw = await stockRoll();
      await issueTo(raw, wo.steps[0]);
      const out = await prisma.roll.create({
        data: { barcode: `TST-FIN-${ts}-W`, itemId: item.id, initialQty: 60, currentQty: 60, status: "WAREHOUSE", warehouseId: whId, producedInStepId: wo.steps[0], entrySource: "TAMBUR_SPLIT" },
        select: { id: true },
      });
      rollIds.push(out.id);
      const p = (await svc.getFinishPreview(wo.id)).data;
      check("E önizleme: depo topu dokunulmaz sayıldı, karar kümesinde yok", p.untouched.count === 1 && !p.groups.some((g) => g.rollIds.includes(out.id)), `${p.untouched.count}`);
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({})), userId));
      check("E bitirme geçti", err === null, err?.message ?? "");
      check("E depo topu WAREHOUSE kaldı", (await rollOf(out.id)).status === "WAREHOUSE");
    }

    // ── §F KAPATMA YOLUNDA FASON SEÇİMİ ────────────────────────────────────────
    {
      const wo = await makeWo("F", [ic.id, boya.id]);
      const st = await stockRoll();
      await issueTo(st, wo.steps[0]);
      const fz = await stockRoll();
      const fzIssue = await issueTo(fz, wo.steps[1]);
      const dId = await dispatch(wo.id, wo.steps[1], [fz]);
      const err = await errorOf(async () =>
        svc.finish(wo.id, await inputFrom(wo.id, "CLOSE", (g) => (g.place === "FASON" ? { action: "SCRAP", scrapParty: "FACTORY" } : { action: "WAREHOUSE" }), { scrapReasonCode: SCRAP_CODE }), userId),
      );
      check("F kapatma geçti (fason engeli yok)", err === null, err?.message ?? "");
      check("F iş emri TAMAMLANDI", (await woStatus(wo.id)) === "COMPLETED");
      const d = await prisma.subcontractorDispatch.findUniqueOrThrow({ where: { id: dId }, select: { cancelledAt: true } });
      check("F Fire-Fabrika seçimi uygulandı: sevk iptal + top FİRE", d.cancelledAt !== null && (await rollOf(fz)).status === "SCRAP", (await rollOf(fz)).status);
      check("F fire topunun üretime alma satırı açık kaldı (fire = defterden düşüş, ters değil)", (await reversalOf(fzIssue)) === 0);
      check("F istasyon topu DEPODA", (await rollOf(st)).status === "WAREHOUSE");
    }

    // ── §G YARIŞ: iki eşzamanlı bitirme ────────────────────────────────────────
    {
      const wo = await makeWo("G", [ic.id]);
      const r = await stockRoll();
      const issueId = await issueTo(r, wo.steps[0]);
      const input = await inputFrom(wo.id, "CANCEL", () => ({}));
      const results = await Promise.allSettled([svc.finish(wo.id, input, userId), svc.finish(wo.id, input, userId)]);
      const ok = results.filter((x) => x.status === "fulfilled").length;
      const rej = results.filter((x) => x.status === "rejected") as PromiseRejectedResult[];
      const rejStatus = rej.map((x) => (x.reason as { statusCode?: number }).statusCode);
      check("G yarış: biri geçti, diğeri 409", ok === 1 && rej.length === 1 && rejStatus[0] === 409, `ok=${ok} rej=${rejStatus.join()} ${rej.map((x) => (x.reason as Error).message.slice(0, 50)).join()}`);
      check("G yarış: defter TEK kez yazıldı", (await reversalOf(issueId)) === 1);
    }
    {
      // G2 önizleme alındıktan SONRA iş emrine yeni top girdi → eski girdi 409, hiçbir şey yazılmaz.
      const wo = await makeWo("G2", [ic.id]);
      const r1 = await stockRoll();
      const issue1 = await issueTo(r1, wo.steps[0]);
      const input = await inputFrom(wo.id, "CANCEL", () => ({}));
      const r2 = await stockRoll();
      await issueTo(r2, wo.steps[0]);
      const late = await errorOf(() => svc.finish(wo.id, input, userId));
      check("G2 önizleme sonrası top değişti → 409 FINISH_SCOPE_CHANGED", late?.status === 409 && late.code === "FINISH_SCOPE_CHANGED", `${late?.status} ${late?.code}`);
      check("G2 ret hiçbir şey yazmadı", (await woStatus(wo.id)) === "IN_PROGRESS" && (await reversalOf(issue1)) === 0 && (await rollOf(r1)).status === "IN_PRODUCTION");
    }

    // ── §H ÖLÇÜLMEMİŞ TOP HAM STOĞA (metre sorulur, 2026-12-04) ────────────────
    {
      // H1 iptal: Tambur'da bekleyen 0 m boyalı açık kumaş + metresi olan boyalı top.
      const wo = await makeWo("H1", [ic.id]);
      const ham = await stockRoll(120);
      const mk = async (qty: number, parentRollId: string | null) => {
        const x = await prisma.roll.create({
          data: { itemId: item.id, initialQty: qty, currentQty: qty, status: "IN_PRODUCTION", currentStepId: wo.steps[0], entrySource: "SUBCONTRACTOR_RETURN", colorId: color.id, width: 250, parentRollId },
          select: { id: true },
        });
        rollIds.push(x.id);
        return x.id;
      };
      const bos = await mk(0, ham);
      const dolu = await mk(80, null);
      const p = (await svc.getFinishPreview(wo.id)).data;
      const pr = new Map(p.groups.flatMap((g) => g.rolls).map((r) => [r.id, r]));
      check("H1 önizleme: 0 m top ölçülmemiş, ham ipucu 120 m", pr.get(bos)?.unmeasured === true && pr.get(bos)?.rawQty === 120, JSON.stringify(pr.get(bos)));
      check("H1 önizleme: metresi olan top ölçülmüş, ipucu yok", pr.get(dolu)?.unmeasured === false && pr.get(dolu)?.rawQty === null, JSON.stringify(pr.get(dolu)));
      const base = await inputFrom(wo.id, "CANCEL", () => ({ action: "STOCK" }));
      const none = await errorOf(() => svc.finish(wo.id, base, userId));
      check("H1 metresiz → 400 WO_FINISH_METERS_REQUIRED", none?.status === 400 && none.code === "WO_FINISH_METERS_REQUIRED", `${none?.status} ${none?.code} ${none?.message}`);
      const zero = await errorOf(() => svc.finish(wo.id, { ...base, meters: [{ rollId: bos, qty: 0 }] }, userId));
      check("H1 0 m → 400 WO_FINISH_METERS_REQUIRED", zero?.status === 400 && zero.code === "WO_FINISH_METERS_REQUIRED", `${zero?.status} ${zero?.code}`);
      const other = await errorOf(() => svc.finish(wo.id, { ...base, meters: [{ rollId: dolu, qty: 50 }] }, userId));
      check("H1 başka topun metresi ölçülmemişi kurtarmaz → 400", other?.status === 400 && other.code === "WO_FINISH_METERS_REQUIRED", `${other?.status} ${other?.code}`);
      const bosNow = await prisma.roll.findUniqueOrThrow({ where: { id: bos }, select: { status: true, currentQty: true } });
      check("H1 ret hiçbir şey yazmadı", (await woStatus(wo.id)) === "IN_PROGRESS" && bosNow.status === "IN_PRODUCTION" && Number(bosNow.currentQty) === 0, `${bosNow.status} ${Number(bosNow.currentQty)}`);
      const ok = await errorOf(() => svc.finish(wo.id, { ...base, meters: [{ rollId: bos, qty: 95.5 }, { rollId: dolu, qty: 999 }] }, userId));
      check("H1 metreli bitirme geçti", ok === null, JSON.stringify(ok));
      const b = await prisma.roll.findUniqueOrThrow({ where: { id: bos }, select: { status: true, currentQty: true, initialQty: true, barcode: true } });
      check("H1 ölçülmemiş top: STOCK + metre yazıldı (current + initial yukarı çekildi) + barkod", b.status === "STOCK" && Number(b.currentQty) === 95.5 && Number(b.initialQty) === 95.5 && b.barcode !== null, `${b.status} ${Number(b.currentQty)}/${Number(b.initialQty)} ${b.barcode}`);
      const sv = await prisma.rollVariance.findMany({ where: { rollId: bos }, select: { kind: true, qty: true, source: true, initialQtyRaise: true, reversedAt: true } });
      check(
        "H1 initialQty aşımı sapma defterinde: tek OVERAGE · WO_FINISH_MEASURE · qty 95.5 · initialQtyRaise 95.5",
        sv.length === 1 && sv[0].kind === "OVERAGE" && sv[0].source === VARIANCE_SOURCES.WO_FINISH_MEASURE && Number(sv[0].qty) === 95.5 && Number(sv[0].initialQtyRaise) === 95.5 && sv[0].reversedAt === null,
        JSON.stringify(sv),
      );
      check("H1 metresi olan topa sapma yazılmadı", (await prisma.rollVariance.count({ where: { rollId: dolu } })) === 0);
      const mv = await prisma.warehouseMovement.findMany({ where: { rollId: bos }, select: { eventType: true, qty: true, toWarehouseId: true, reasonCode: true } });
      check("H1 depo defteri: tek giriş satırı girilen metreyle (PRODUCTION/DISPOSITION)", mv.length === 1 && mv[0].eventType === "PRODUCTION" && Number(mv[0].qty) === 95.5 && mv[0].toWarehouseId !== null && mv[0].reasonCode === "DISPOSITION", JSON.stringify(mv));
      const d = await prisma.roll.findUniqueOrThrow({ where: { id: dolu }, select: { status: true, currentQty: true, initialQty: true } });
      check("H1 metresi olan top etkilenmedi (gönderilen 999 yok sayıldı)", d.status === "STOCK" && Number(d.currentQty) === 80 && Number(d.initialQty) === 80, `${d.status} ${Number(d.currentQty)}`);
      const hamNow = await prisma.roll.findUniqueOrThrow({ where: { id: ham }, select: { currentQty: true } });
      check("H1 ham (ebeveyn) topa dokunulmadı", Number(hamNow.currentQty) === 120);
    }
    {
      // H2 iptal: ölçülmemiş topa Fire → metre istenmez.
      const wo = await makeWo("H2", [ic.id]);
      const x = await prisma.roll.create({
        data: { itemId: item.id, initialQty: 0, currentQty: 0, status: "IN_PRODUCTION", currentStepId: wo.steps[0], entrySource: "SUBCONTRACTOR_RETURN", colorId: color.id, width: 250 },
        select: { id: true },
      });
      rollIds.push(x.id);
      const err = await errorOf(async () => svc.finish(wo.id, await inputFrom(wo.id, "CANCEL", () => ({ action: "SCRAP" }), { scrapReasonCode: SCRAP_CODE }), userId));
      check("H2 ölçülmemiş topa fire: metresiz geçti", err === null, err?.message ?? "");
      const r = await prisma.roll.findUniqueOrThrow({ where: { id: x.id }, select: { status: true, currentQty: true } });
      check("H2 top FİRE, metre yazılmadı", r.status === "SCRAP" && Number(r.currentQty) === 0, `${r.status} ${Number(r.currentQty)}`);
    }
    {
      // H3 kapatma: ölçülmemiş ham top "Stoğa geri" → metre sorulur, motor yolu yazar.
      const wo = await makeWo("H3", [ic.id]);
      const x = await prisma.roll.create({
        data: { itemId: item.id, initialQty: 0, currentQty: 0, status: "IN_PRODUCTION", currentStepId: wo.steps[0], width: 250, warehouseId: whId },
        select: { id: true },
      });
      rollIds.push(x.id);
      const base = await inputFrom(wo.id, "CLOSE", () => ({ action: "STOCK" }));
      const none = await errorOf(() => svc.finish(wo.id, base, userId));
      check("H3 kapatmada metresiz → 400 WO_FINISH_METERS_REQUIRED", none?.status === 400 && none.code === "WO_FINISH_METERS_REQUIRED", `${none?.status} ${none?.code}`);
      const ok = await errorOf(() => svc.finish(wo.id, { ...base, meters: [{ rollId: x.id, qty: 40 }] }, userId));
      check("H3 kapatma metreyle geçti", ok === null, ok?.message ?? "");
      const r = await prisma.roll.findUniqueOrThrow({ where: { id: x.id }, select: { status: true, currentQty: true } });
      const mv = await prisma.warehouseMovement.findFirst({ where: { rollId: x.id, eventType: "PRODUCTION" }, select: { qty: true } });
      check("H3 top stokta 40 m + giriş satırı 40 m", r.status === "STOCK" && Number(r.currentQty) === 40 && Number(mv?.qty) === 40, `${r.status} ${Number(r.currentQty)} ${Number(mv?.qty)}`);
      check("H3 iş emri TAMAMLANDI", (await woStatus(wo.id)) === "COMPLETED");
    }

    // ── §S STATİK SÖZLEŞME ─────────────────────────────────────────────────────
    {
      const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
      const routes = src("src/routes/workorder.routes.ts").split("\n");
      const line = (path: string) => routes.find((l) => l.includes(`"/:id/${path}"`)) ?? "";
      const sub = src("src/routes/workorder-finish.routes.ts");
      for (const [path, verb] of [["finish-preview", "get"], ["finish", "post"]] as const) {
        // Uç bloğu: `workOrderFinishRouter.<verb>(` ile başlayıp ilk `async (req` satırına kadar (kapı zinciri).
        const at = sub.indexOf(`workOrderFinishRouter.${verb}(\n  "/${path}",`);
        const chain = at >= 0 ? sub.slice(at, sub.indexOf("async (req", at)) : "";
        check(`S ${verb.toUpperCase()} /:id/${path} yalnız workorder:write`, chain.includes('requirePermission("workorder:write")') && !chain.includes("manual-adjust"), chain.replace(/\s+/g, " ").trim());
      }
      check("S alt router kimlik + üretim kapısından SONRA bağlı", (() => {
        const gate = routes.findIndex((l) => l.startsWith("router.use(verifyToken, requireProductionEnabled)"));
        const mount = routes.findIndex((l) => l.includes('router.use("/:id", workOrderFinishRouter)'));
        return gate >= 0 && mount > gate;
      })());
      check("S finish uçları roll:manual-adjust ARAMAZ", !sub.includes('"roll:manual-adjust"'));
      const fin = src("src/services/workorder-finish.service.ts");
      const scopeCalls = fin.match(/await scopeOf\(wo\)/g)?.length ?? 0;
      check("S önizleme ve uygulama AYNI sınıflayıcı (scopeOf → classifyFinishRolls)", scopeCalls === 2 && fin.includes("classifyFinishRolls(tx"), `${scopeCalls}`);
      check("S eski uçlar duruyor (/cancel, /complete, DELETE /:id)", Boolean(line("cancel") && line("complete")) && routes.some((l) => l.startsWith('router.delete("/:id"')));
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
