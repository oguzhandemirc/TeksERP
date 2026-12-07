// =============================================================================
// İŞ EMRİNİ BİTİR — tek pencere, iki yol (iptal | kapatma)  (Adnan 2026-12-03, bize 2026-12-07)
// =============================================================================
// Kullanıcı kararı: iş emri HER DURUMDA sonlandırılabilir; toplar nerede olursa
// olsun (fason, boyahane, kurşun, KK2, tambur) karar tek pencerede sorulur.
// İKİNCİ İPTAL YOLU DEĞİL: yazımı mevcut `softDelete`/`cancelWorkOrderTx` ve
// `completeWorkOrder` motorları `finish` seçeneğiyle yapar (`workorder/finish-engine`).
//
// Sıra (fason motorları kendi tx'ini açar, tek tx OLAMAZ):
//   1) durum + girdi doğrulaması (yan etkisiz)
//   2) TAZE sınıflama (`classifyFinishRolls` — önizlemeyle AYNI fonksiyon); istemcinin
//      gördüğü grup kümesi değiştiyse 409, hiçbir şey yazılmaz
//   3) FASON ÖN ADIMI — mevcut motorlar: `closeRemainder` (fasoncu firesi), `cancelBulk`
//      (sevk iptali, ters satır), `returnRemainderInside` (kısmi kabul kalanı),
//      `InventoryService.softDelete` (depodan sevk edilmiş topun iç fire/hatalı kaydı).
//      Her biri kendi tx'inde ve tekrar edilebilir: yarıda kalırsa yeniden basmak
//      kalan işi yapar (yapılmış iş sınıflamada artık FASON görünmez).
//   4) TEK iptal/kapatma tx'i — `softDelete` / `completeWorkOrder` motoru `finish`
//      seçeneğiyle (claim İLK, içeri alma claim'li, kapsam birebir, audit tx dışında).
// =============================================================================
import { RollStatus, WorkOrderStatus } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { classifyFinishRolls, type FinishRoll } from "./helpers/workorder-finish-scope.helper";
import {
  resolveDecisions,
  isFasoncuScrap,
  CLOSE_MAX_ROLLS,
  type FinishDecision,
  type FinishInput,
} from "./helpers/workorder-finish-decisions.helper";
import { findOpenProductionIssueTx } from "./helpers/production-issue-ledger.helper";
import { loadRawQtyHints, resolveFinishMeters } from "./helpers/workorder-finish-meters.helper";
import { SubcontractorService } from "./subcontractor.service";
import { InventoryService } from "./inventory.service";
import { TERIM } from "../constants/terim";
import {
  WorkOrderService,
  type CloseDispositionInput,
  type FinishEngineOptions,
  type CancelDisposition,
} from "./workorder.service";

export type { FinishInput, FinishDecision, FinishMode, FinishAction, FinishScrapParty } from "./helpers/workorder-finish-decisions.helper";

const workOrderService = new WorkOrderService();

async function loadWorkOrder(id: string) {
  const wo = await prisma.workOrder.findUnique({
    where: { id },
    select: {
      id: true,
      workOrderNumber: true,
      status: true,
      type: true,
      steps: {
        select: { id: true, stepSequence: true, status: true, station: { select: { name: true } } },
        orderBy: { stepSequence: "asc" },
      },
    },
  });
  if (!wo) throw AppError.notFound(`${TERIM.terbiyeIsEmri.cumleBasi.yalin} bulunamadı`);
  return wo;
}

function cancelBlockOf(status: WorkOrderStatus): string | null {
  const t = TERIM.terbiyeIsEmri;
  if (status === WorkOrderStatus.CANCELLED) return `${t.cumleBasi.yalin} zaten iptal edilmiş.`;
  if (status === WorkOrderStatus.SUPERSEDED) return `Devredilmiş ${t.tekilKucuk} iptal edilemez.`;
  if (status === WorkOrderStatus.COMPLETED) return `Tamamlanmış ${t.tekilKucuk} iptal edilemez.`;
  return null;
}

function closeBlockOf(status: WorkOrderStatus): string | null {
  const t = TERIM.terbiyeIsEmri;
  if (status === WorkOrderStatus.IN_PROGRESS) return null;
  if (status === WorkOrderStatus.PLANNED) return "Üretim başlamadı — yalnız iptal edilebilir.";
  if (status === WorkOrderStatus.COMPLETED) return `${t.cumleBasi.yalin} zaten tamamlanmış.`;
  return `Bu ${t.tekilKucuk} kapatılamaz.`;
}

async function scopeOf(wo: Awaited<ReturnType<typeof loadWorkOrder>>) {
  return prisma.$transaction((tx) =>
    classifyFinishRolls(tx, {
      stepIds: wo.steps.map((s) => s.id),
      stationNameByStep: new Map(wo.steps.map((s) => [s.id, s.station?.name ?? "—"])),
    }),
  );
}

export class WorkOrderFinishService {
  /** Sihirbazın tek önizlemesi — uygulamayla AYNI sınıflayıcı. Yan etkisiz. */
  async getFinishPreview(id: string) {
    const wo = await loadWorkOrder(id);
    const scope = await scopeOf(wo);
    const decidable = scope.rolls.length;
    let closeBlockReason = closeBlockOf(wo.status);
    if (!closeBlockReason && decidable > CLOSE_MAX_ROLLS) {
      closeBlockReason = `${decidable} top işlemde — kapatma en fazla ${CLOSE_MAX_ROLLS} top için yapılabilir.`;
    }
    const cancelBlockReason = cancelBlockOf(wo.status);
    const byId = new Map(scope.rolls.map((r) => [r.id, r]));
    const rawHints = await prisma.$transaction((tx) =>
      loadRawQtyHints(tx, scope.rolls.filter((r) => r.unmeasured).map((r) => r.id)),
    );
    const travelerCardCount = await prisma.travelerCard.count({ where: { workOrderId: id, status: "ACTIVE" } });
    return {
      success: true,
      data: {
        workOrderId: wo.id,
        workOrderNumber: wo.workOrderNumber,
        status: wo.status,
        canCancel: cancelBlockReason === null,
        cancelBlockReason,
        canClose: closeBlockReason === null,
        closeBlockReason,
        /** Planlandı + hiç top yok → sihirbaz "Üretim bitti mi?" adımını atlar. */
        noProduction: wo.status === WorkOrderStatus.PLANNED && decidable === 0 && scope.untouched.count === 0,
        orderLinked: wo.type === "ORDER_PRODUCTION",
        remainingStepCount: wo.steps.filter((s) => s.status === "PENDING" || s.status === "ACTIVE").length,
        travelerCardCount,
        groups: scope.groups.map((g) => ({
          ...g,
          dyedCount: g.rollIds.filter((rid) => byId.get(rid)?.dyed).length,
          rolls: g.rollIds.slice(0, 200).map((rid) => {
            const r = byId.get(rid)!;
            return {
              id: r.id,
              barcode: r.barcode,
              qty: r.currentQty,
              dyed: r.dyed,
              // Ham stoğa dönerse metresi sorulur; ipucu topun ham hâlinin metresi (bilinmiyorsa null).
              unmeasured: r.unmeasured,
              rawQty: r.unmeasured ? (rawHints.get(r.id) ?? null) : null,
            };
          }),
        })),
        untouched: scope.untouched,
      },
    };
  }

  async finish(id: string, input: FinishInput, userId?: string) {
    // ── 1) DURUM + GİRDİ ─────────────────────────────────────────────────────
    const wo = await loadWorkOrder(id);
    const block = input.mode === "CANCEL" ? cancelBlockOf(wo.status) : closeBlockOf(wo.status);
    if (block) throw AppError.conflict(block, { code: "WO_FINISH_BLOCKED" });
    const reason = (input.reason ?? "").trim();
    if (reason.length < 3) {
      throw AppError.badRequest("Sebep zorunlu (en az 3 karakter)", { code: "REASON_REQUIRED" });
    }

    // ── 2) TAZE SINIFLAMA + KARAR EŞLEMESİ ───────────────────────────────────
    const scope = await scopeOf(wo);
    const { decisionOf, scrapReasonCode } = resolveDecisions(scope, input);
    // Ölçülmemiş top ham stoğa dönüyorsa metresi ZORUNLU — ret hiçbir şey yazmadan döner.
    const meters = resolveFinishMeters(scope, decisionOf, input);

    // ── 3) FASON ÖN ADIMI ────────────────────────────────────────────────────
    const pre = await runFasonPreStep({
      scope,
      decisionOf,
      stepIds: wo.steps.map((s) => s.id),
      reason,
      reasonCode: input.reasonCode ?? null,
      scrapReasonCode,
      scrapText: (input.scrapReasonText ?? "").trim() || reason,
      fasonNote: `${TERIM.terbiyeIsEmri.cumleBasi.yalin} ${input.mode === "CANCEL" ? "iptali" : "kapatma"}: ${reason}`.slice(0, 300),
      userId,
    });

    // ── 4) TEK İPTAL / KAPATMA TX'İ ──────────────────────────────────────────
    const inside = scope.rolls.filter((r) => !pre.handledOutside.has(r.id));
    const actionOf = (r: FinishRoll) => decisionOf.get(r.id)!.action;
    const finish: FinishEngineOptions = {
      flipBack: pre.flipBack,
      expectedRollIds: inside.map((r) => r.id),
      motorStockRollIds:
        input.mode === "CANCEL"
          ? inside.filter((r) => (r.dyed || r.fasonKind === "REMAINDER") && actionOf(r) === "STOCK").map((r) => r.id)
          : [],
      scrapReasonCode,
      remainderClosed: pre.remainderClosed,
      meters,
    };

    if (input.mode === "CANCEL") {
      const dispositions = inside
        .filter((r) => actionOf(r) !== "STOCK")
        .map((r) => ({ rollId: r.id, action: actionOf(r) as CancelDisposition }));
      return workOrderService.softDelete(id, userId, { reason, reasonCode: input.reasonCode ?? null, dispositions, finish });
    }

    // Kapatma: fasoncu firesi tek adımlı iş emrini kendiliğinden kapatmış olabilir.
    if (pre.remainderClosed) {
      const fresh = await prisma.workOrder.findUnique({ where: { id }, select: { status: true } });
      if (fresh?.status === WorkOrderStatus.COMPLETED && inside.length === 0) {
        return { success: true, data: fresh, message: `${TERIM.terbiyeIsEmri.cumleBasi.yalin} kapandı: ${wo.workOrderNumber}` };
      }
    }
    const dispositions: CloseDispositionInput[] = inside.map((r) => {
      const d = decisionOf.get(r.id)!;
      return { rollId: r.id, action: d.action, qualityGradeId: d.qualityGradeId ?? null };
    });
    return workOrderService.completeWorkOrder(
      id,
      { reason, reasonCode: input.reasonCode ?? null, dispositions, transferOrderMode: input.transferOrderMode, finish },
      userId,
    );
  }
}

/**
 * FASON ÖN ADIMI — mevcut motorlar, her biri kendi tx'inde ve tekrar edilebilir
 * (yapılmış iş sınıflamada artık FASON görünmez, yeniden basmak kalanı yapar).
 */
async function runFasonPreStep(a: {
  scope: Awaited<ReturnType<typeof classifyFinishRolls>>;
  decisionOf: Map<string, FinishDecision>;
  stepIds: string[];
  reason: string;
  reasonCode: string | null;
  scrapReasonCode: string | null;
  scrapText: string;
  fasonNote: string;
  userId?: string;
}): Promise<{ flipBack: FinishEngineOptions["flipBack"]; handledOutside: Set<string>; remainderClosed: boolean }> {
  const fason = new SubcontractorService();
  const fasonRolls = a.scope.rolls.filter((r) => r.place === "FASON");
  const isFasoncu = (r: FinishRoll) => isFasoncuScrap(a.decisionOf.get(r.id)!);
  const flipBack: FinishEngineOptions["flipBack"] = [];
  const handledOutside = new Set<string>();
  let remainderClosed = false;

  // 3a) Fasoncu firesi — sevk gerçek kalır, kalan fasoncunun karnesine düşer.
  for (const r of fasonRolls.filter(isFasoncu)) {
    await fason.closeRemainder({ stepId: r.stepId, rollId: r.id, reasonCode: a.scrapReasonCode!, reasonText: a.scrapText }, a.userId);
    remainderClosed = true;
    handledOutside.add(r.id);
  }
  // 3b) Temiz sevkler — iptal (mal kayden içeri, ters satır `cancel()` içinde).
  const cleanInside = fasonRolls.filter((r) => r.fasonKind === "CLEAN" && !isFasoncu(r));
  const cleanDispatchIds = [...new Set(cleanInside.map((r) => r.dispatchId!))];
  if (cleanDispatchIds.length > 0) {
    const bulk = await fason.cancelBulk({ dispatchIds: cleanDispatchIds, reason: a.fasonNote }, a.userId);
    if (bulk.data.failed.length > 0) {
      throw AppError.conflict(
        `Fason sevki iptal edilemedi: ${bulk.data.failed.map((f) => `${f.dispatchNo ?? "?"} — ${f.message}`).join("; ")}`,
        { code: "FINISH_FASON_FAILED" },
      );
    }
    for (const r of cleanInside) {
      const issue = await prisma.$transaction((tx) => findOpenProductionIssueTx(tx, r.id, a.stepIds));
      if (issue) {
        // Kayden hâlâ üretimde (üretime alma satırı açık) → işlemdeki kümeye döner.
        flipBack.push({ rollId: r.id, stepId: r.stepId, from: RollStatus.STOCK });
        continue;
      }
      // Depodan sevk edilmiş top: sevk iptali onu rafına (bağlı ters satırla) koydu.
      handledOutside.add(r.id);
      await decideShelfRoll(r.id, a.decisionOf.get(r.id)!, a);
    }
  }
  // 3c) Kısmi kabul kalanı / iptal edilemeyen sevk — kalan içeri alınır.
  for (const r of fasonRolls.filter((x) => x.fasonKind === "REMAINDER" && !isFasoncu(x))) {
    await fason.returnRemainderInside({ stepId: r.stepId, rollId: r.id, reasonText: a.fasonNote }, a.userId);
  }
  // 3d) Açık sevki olmayan fason statüsü ve eski model dönüş: tx içinde içeri alınır.
  for (const r of a.scope.rolls) {
    if (handledOutside.has(r.id)) continue;
    if (r.status === RollStatus.AT_SUBCONTRACTOR && r.fasonKind === "ORPHAN") {
      flipBack.push({ rollId: r.id, stepId: r.stepId, from: RollStatus.AT_SUBCONTRACTOR });
    } else if (r.status === RollStatus.RETURNED_FROM_SUBCONTRACTOR) {
      flipBack.push({ rollId: r.id, stepId: r.stepId, from: RollStatus.RETURNED_FROM_SUBCONTRACTOR });
    }
  }
  return { flipBack, handledOutside, remainderClosed };
}

/** Sevk iptaliyle rafına dönmüş topun fire/hatalı kararı — stok topu yolu (`InventoryService.softDelete`). */
async function decideShelfRoll(
  rollId: string,
  d: FinishDecision,
  a: { reason: string; reasonCode: string | null; scrapReasonCode: string | null; scrapText: string; userId?: string },
): Promise<void> {
  if (d.action !== "SCRAP" && d.action !== "CANCELLED") return;
  await new InventoryService().softDelete(rollId, a.userId, {
    mode: d.action === "SCRAP" ? "SCRAP" : "CANCEL",
    reason: d.action === "SCRAP" ? a.scrapText : a.reason,
    reasonCode: (d.action === "SCRAP" ? a.scrapReasonCode : a.reasonCode) ?? undefined,
    confirmActive: true,
    // Bitir penceresindeki fire/hatalı kararı zaten açık onaydır; etiketli top
    // ön adımı yarıda bırakmasın (sevk iptal edilmiş, karar uygulanmamış kalırdı).
    confirmLabelPrinted: true,
  });
}
