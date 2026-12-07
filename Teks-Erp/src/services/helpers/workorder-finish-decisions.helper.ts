// =============================================================================
// İŞ EMRİNİ BİTİR — girdi sözleşmesi + karar eşlemesi (yan etkisiz, 2026-12-03)
// =============================================================================
// İstemcinin grup kararlarını TAZE sınıflamaya (`classifyFinishRolls`) eşler ve
// doğrular; yazma yapmaz. Servis (`workorder-finish.service`) bunu fason ön
// adımından ve iptal/kapatma tx'inden ÖNCE çağırır — ret hiçbir şey yazmadan döner.
// =============================================================================
import { RollVarianceKind } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import { TERIM } from "../../constants/terim";
import { validateVarianceReason, LEGACY_REASON_CODE } from "../../constants/variance-reasons";
import type { FinishRoll, FinishScope } from "./workorder-finish-scope.helper";

export type FinishMode = "CANCEL" | "CLOSE";
export type FinishAction = "STOCK" | "WAREHOUSE" | "A1_STOCK" | "SCRAP" | "CANCELLED" | "TRANSFER";
export type FinishScrapParty = "SUBCONTRACTOR" | "FACTORY";

export interface FinishDecision {
  action: FinishAction;
  /** Yalnız FASON grubunda + SCRAP: fireyi kim yazar. */
  scrapParty?: FinishScrapParty;
  qualityGradeId?: string | null;
}

export interface FinishInput {
  mode: FinishMode;
  /** Zorunlu (≥3) — iş emri olayına, audit'e, top iz kolonuna yazılır. */
  reason: string;
  /** ROLL_CANCEL kataloğu (hatalı kayıt / ham stok / kapatma). */
  reasonCode?: string | null;
  /** ROLL_SCRAP kataloğu — herhangi bir FİRE kararında zorunlu. */
  scrapReasonCode?: string | null;
  scrapReasonText?: string | null;
  groups: Array<FinishDecision & { key: string; rollIds: string[] }>;
  /** "Top top seç" — gruptaki tek topun kararını ezer (ikincil yol). */
  rolls?: Array<FinishDecision & { rollId: string }>;
  transferOrderMode?: "stock" | "keep";
  /** Ölçülmemiş top ham stoğa dönerken girilen metre (`workorder-finish-meters.helper`). */
  meters?: Array<{ rollId: string; qty: number }>;
}

export const CANCEL_ACTIONS: FinishAction[] = ["STOCK", "SCRAP", "CANCELLED"];
export const FASON_ACTIONS: FinishAction[] = ["STOCK", "SCRAP", "CANCELLED"];
export const CLOSE_MAX_ROLLS = 200;

/**
 * İstemcinin grup kararlarını TAZE kapsama eşler (yan etkisiz). Küme farkı 409
 * `FINISH_SCOPE_CHANGED`; izinsiz aksiyon / eksik fire tarafı / fire sebebi 400;
 * aynı temiz sevkte fasoncu + içeri karışık karar 400 `FASON_MIXED_DECISION`.
 */
export function resolveDecisions(
  scope: FinishScope,
  input: FinishInput,
): { decisionOf: Map<string, FinishDecision>; scrapReasonCode: string | null } {
  const sentByKey = new Map(input.groups.map((g) => [g.key, g]));
  const same =
    sentByKey.size === scope.groups.length &&
    scope.groups.every((g) => {
      const s = sentByKey.get(g.key);
      return (
        !!s && s.rollIds.length === g.rollIds.length && new Set(s.rollIds).size === g.rollIds.length &&
        s.rollIds.every((rid) => g.rollIds.includes(rid))
      );
    });
  if (!same) {
    throw AppError.conflict(`${TERIM.terbiyeIsEmri.cumleBasi.bulunma}ki toplar değişti. Pencereyi kapatıp yeniden açın.`, {
      code: "FINISH_SCOPE_CHANGED",
    });
  }
  if (input.mode === "CLOSE" && scope.rolls.length > CLOSE_MAX_ROLLS) {
    throw AppError.badRequest(`Kapatma en fazla ${CLOSE_MAX_ROLLS} top için yapılabilir`);
  }
  const overrides = new Map((input.rolls ?? []).map((r) => [r.rollId, r]));
  const decisionOf = new Map<string, FinishDecision>();
  for (const r of scope.rolls) {
    const d = overrides.get(r.id) ?? sentByKey.get(r.groupKey)!;
    assertDecisionAllowed(r, d, input.mode);
    decisionOf.set(r.id, d);
  }
  for (const rid of overrides.keys()) {
    if (!decisionOf.has(rid)) {
      throw AppError.conflict(`Seçilen toplardan biri artık bu ${TERIM.terbiyeIsEmri.cekimKucuk.bulunma} değil. Yeniden açın.`, {
        code: "FINISH_SCOPE_CHANGED",
      });
    }
  }

  // Fire sebebi (ROLL_SCRAP) — herhangi bir fire kararında ZORUNLU, kod uydurulmaz.
  let scrapReasonCode: string | null = null;
  if ([...decisionOf.values()].some((d) => d.action === "SCRAP")) {
    if (!input.scrapReasonCode) {
      throw AppError.badRequest("Fire sebebi seçilmeli", { code: "REASON_REQUIRED" });
    }
    const v = validateVarianceReason(RollVarianceKind.SCRAP, {
      reasonCode: input.scrapReasonCode,
      reasonText: input.scrapReasonText ?? null,
    });
    if (v.reasonCode === LEGACY_REASON_CODE) throw AppError.badRequest("Fire sebebi seçilmeli");
    scrapReasonCode = v.reasonCode;
  }

  // Aynı sevkteki toplar tek karar ister: sevk ya gerçek kalır (fasoncu firesi) ya iptal edilir.
  const byDispatch = new Map<string, boolean[]>();
  for (const r of scope.rolls) {
    if (r.place !== "FASON" || r.fasonKind !== "CLEAN" || !r.dispatchId) continue;
    byDispatch.set(r.dispatchId, [...(byDispatch.get(r.dispatchId) ?? []), isFasoncuScrap(decisionOf.get(r.id)!)]);
  }
  for (const list of byDispatch.values()) {
    if (new Set(list).size > 1) {
      throw AppError.badRequest(
        "Aynı fason sevkindeki toplara farklı karar verilemez (fasoncu firesi ile içeri alma karışık).",
        { code: "FASON_MIXED_DECISION" },
      );
    }
  }
  return { decisionOf, scrapReasonCode };
}

export function isFasoncuScrap(d: FinishDecision): boolean {
  return d.action === "SCRAP" && d.scrapParty === "SUBCONTRACTOR";
}

function assertDecisionAllowed(r: FinishRoll, d: FinishDecision, mode: FinishMode): void {
  const allowed = r.place === "FASON" ? FASON_ACTIONS : mode === "CANCEL" ? CANCEL_ACTIONS : null;
  if (allowed && !allowed.includes(d.action)) {
    throw AppError.badRequest(
      r.place === "FASON"
        ? "Fasondaki top için yalnız ham stok, fire ya da hatalı kayıt seçilebilir"
        : "İptalde yalnız ham stok, fire ya da hatalı kayıt seçilebilir",
    );
  }
  if (r.place === "FASON" && d.action === "SCRAP" && !d.scrapParty) {
    throw AppError.badRequest("Fasondaki fire için kim yazacak seçilmeli (fasoncu / fabrika)", {
      code: "SCRAP_PARTY_REQUIRED",
    });
  }
  if (mode === "CLOSE" && r.place === "STATION" && r.dyed && d.action === "STOCK") {
    throw AppError.badRequest(
      `${r.barcode ?? "Açık kumaş"}: fasondan dönmüş top kapatmada ham stoğa çekilemez — depo / 2. kalite / fire seçin.`,
    );
  }
}
