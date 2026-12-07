// =============================================================================
// Bitirme sihirbazı — saf model (DB/UI yok, birim testlenebilir)
// =============================================================================
// Sözleşme: `GET /api/work-orders/:id/finish-preview` + `POST /api/work-orders/:id/finish`
// (backend `workorder-finish.service.ts`). Grup `rollIds` önizlemeden AYNEN geri gider —
// sunucu küme farkını 409 `FINISH_SCOPE_CHANGED` ile reddeder. Metinler `finish-wizard-text.ts`te.

export type FinishMode = "CANCEL" | "CLOSE";
export type FinishAction = "STOCK" | "WAREHOUSE" | "A1_STOCK" | "SCRAP" | "CANCELLED" | "TRANSFER";
export type FinishScrapParty = "SUBCONTRACTOR" | "FACTORY";

export interface FinishRollRow {
  id: string;
  barcode: string | null;
  qty: number;
  dyed: boolean;
  /** Ölçülmemiş (0 m) top — ham stoğa dönerse metresi sorulur (sunucu `isUnmeasuredRoll`). */
  unmeasured?: boolean;
  /** Topun ham hâlinin metresi (ipucu; bilinmiyorsa null). */
  rawQty?: number | null;
}

export interface FinishGroup {
  key: string;
  place: "STATION" | "FASON";
  stepId: string;
  stationName: string;
  rollIds: string[];
  rollCount: number;
  meters: number;
  hasDyed: boolean;
  dyedCount: number;
  rolls: FinishRollRow[];
}

export interface FinishPreview {
  workOrderId: string;
  workOrderNumber: string;
  status: string;
  canCancel: boolean;
  cancelBlockReason: string | null;
  canClose: boolean;
  closeBlockReason: string | null;
  noProduction: boolean;
  orderLinked: boolean;
  remainingStepCount: number;
  travelerCardCount: number;
  groups: FinishGroup[];
  untouched: { count: number; meters: number };
}

export interface FinishDecision {
  action: FinishAction;
  scrapParty?: FinishScrapParty;
  qualityGradeId?: string | null;
}

/** Grup kararı; `action: null` = henüz seçilmedi (kapatmada istasyon grubu). */
export interface GroupChoice {
  action: FinishAction | null;
  scrapParty?: FinishScrapParty;
  qualityGradeId?: string | null;
}

export type GroupChoices = Record<string, GroupChoice>;
/** Top top ezme (ikincil "Toplar" açılırı): rollId → karar. */
export type RollOverrides = Record<string, FinishDecision>;
/** Ölçülmemiş topların metre kutuları: rollId → yazılan metin (ön doldurulmaz). */
export type MeterInputs = Record<string, string>;

export interface FinishPayload {
  mode: FinishMode;
  reason: string;
  reasonCode?: string | null;
  scrapReasonCode?: string | null;
  scrapReasonText?: string | null;
  groups: Array<FinishDecision & { key: string; rollIds: string[] }>;
  rolls?: Array<FinishDecision & { rollId: string }>;
  transferOrderMode?: "stock" | "keep";
  /** Ölçülmemiş top ham stoğa dönerken girilen metre (sunucu 400 `WO_FINISH_METERS_REQUIRED`). */
  meters?: Array<{ rollId: string; qty: number }>;
}

/** Kararların tamamı — seçicilerin ve yükün tek girdisi. */
export interface FinishDecisions {
  choices: GroupChoices;
  overrides: RollOverrides;
}

export const MIN_FINISH_REASON = 3;

/** Bitir düğmesi yalnız açık kayıtta çizilir (Planlandı / Üretimde). */
export function canFinishWorkOrder(wo: { status: string } | null | undefined): boolean {
  return Boolean(wo && (wo.status === "PLANNED" || wo.status === "IN_PROGRESS"));
}

/** Kalite yalnız bu iki kararda anlamlı (backend diğerlerinde yok sayar). */
export const QUALITY_ACTIONS: readonly FinishAction[] = ["WAREHOUSE", "A1_STOCK"];

/** Grubun izinli kararları — sunucu `assertDecisionAllowed` aynası. */
export function optionsFor(group: Pick<FinishGroup, "place" | "dyedCount">, mode: FinishMode): FinishAction[] {
  if (group.place === "FASON" || mode === "CANCEL") return ["STOCK", "SCRAP", "CANCELLED"];
  const all: FinishAction[] = ["STOCK", "WAREHOUSE", "A1_STOCK", "SCRAP", "CANCELLED", "TRANSFER"];
  // Fasondan dönmüş (boyalı) top kapatmada ham stoğa çekilemez.
  return group.dyedCount > 0 ? all.filter((a) => a !== "STOCK") : all;
}

/** Tek topun izinli kararları (top top ezme). */
export function rollOptionsFor(group: Pick<FinishGroup, "place">, dyed: boolean, mode: FinishMode): FinishAction[] {
  return optionsFor({ place: group.place, dyedCount: dyed ? 1 : 0 }, mode);
}

/** İptalde ve fasonda varsayılan ham stok; kapatmada istasyon grubu bilinçli seçim ister. */
export function defaultChoice(group: Pick<FinishGroup, "place">, mode: FinishMode): GroupChoice {
  if (mode === "CANCEL" || group.place === "FASON") return { action: "STOCK" };
  return { action: null };
}

export function defaultChoices(groups: FinishGroup[], mode: FinishMode): GroupChoices {
  return Object.fromEntries(groups.map((g) => [g.key, defaultChoice(g, mode)]));
}

/** Karar değişince bağlı alanlar: fason firesinde taraf varsayılanı fasoncu; kalite yalnız depo/2. kalitede. */
export function applyAction(prev: GroupChoice | undefined, action: FinishAction, place: FinishGroup["place"]): GroupChoice {
  return {
    action,
    scrapParty: place === "FASON" && action === "SCRAP" ? (prev?.scrapParty ?? "SUBCONTRACTOR") : undefined,
    qualityGradeId: QUALITY_ACTIONS.includes(action) ? (prev?.qualityGradeId ?? null) : null,
  };
}

/** Bir topun etkin kararı: ezme varsa o, yoksa grubun. */
export function decisionOfRoll(rollId: string, group: FinishGroup, d: FinishDecisions): GroupChoice {
  return d.overrides[rollId] ?? d.choices[group.key] ?? { action: null };
}

export function allDecided(groups: FinishGroup[], choices: GroupChoices): boolean {
  return groups.every((g) => choices[g.key]?.action != null);
}

/** Grubun metresi sorulacak topları: ölçülmemiş ∧ etkin kararı ham stok (STOCK). */
export function metersNeededIn(group: FinishGroup, d: FinishDecisions): FinishRollRow[] {
  return group.rolls.filter((r) => r.unmeasured === true && decisionOfRoll(r.id, group, d).action === "STOCK");
}

/** "12,5" / "12.5" → 12.5; boş, sayı değil ya da ≤0 → null. */
export function parseMeters(text: string | undefined): number | null {
  const raw = (text ?? "").trim();
  const n = Number(raw.replace(",", "."));
  return raw !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

/** Metresi sorulan her topa pozitif metre girildi mi (girilmeden bitirilmez). */
export function metersComplete(groups: FinishGroup[], d: FinishDecisions, meters: MeterInputs): boolean {
  return groups.every((g) => metersNeededIn(g, d).every((r) => parseMeters(meters[r.id]) !== null));
}

/** Herhangi bir topun etkin kararı `action` mı. */
export function anyDecision(groups: FinishGroup[], d: FinishDecisions, action: FinishAction): boolean {
  return groups.some((g) => g.rollIds.some((rid) => decisionOfRoll(rid, g, d).action === action));
}

export type FinishStep = "mode" | "rolls" | "scrapReason" | "cancelReason" | "reason" | "summary";

/** Adım listesi — kararlara göre dinamik (fire sebebi yalnız fire varsa, hatalı kayıt sebebi yalnız öyle karar varsa). */
export function stepsFor(preview: Pick<FinishPreview, "noProduction" | "groups">, d: FinishDecisions): FinishStep[] {
  const steps: FinishStep[] = [];
  if (!preview.noProduction) steps.push("mode");
  if (preview.groups.length > 0) steps.push("rolls");
  if (anyDecision(preview.groups, d, "SCRAP")) steps.push("scrapReason");
  if (anyDecision(preview.groups, d, "CANCELLED")) steps.push("cancelReason");
  steps.push("reason", "summary");
  return steps;
}

function decisionPayload(c: GroupChoice, place: FinishGroup["place"]): FinishDecision {
  const action = c.action as FinishAction;
  const out: FinishDecision = { action };
  if (place === "FASON" && action === "SCRAP") out.scrapParty = c.scrapParty ?? "SUBCONTRACTOR";
  if (QUALITY_ACTIONS.includes(action) && c.qualityGradeId) out.qualityGradeId = c.qualityGradeId;
  return out;
}

export interface FinishPayloadInput extends FinishDecisions {
  mode: FinishMode;
  preview: Pick<FinishPreview, "groups" | "orderLinked">;
  reason: string;
  /** "Hatalı kayıt" topların ROLL_CANCEL kodu — yalnız öyle bir karar varsa gider. */
  reasonCode: string | null;
  scrapReasonCode: string | null;
  scrapReasonText: string | null;
  keepOrderLink?: boolean;
  /** Ölçülmemiş topların metre kutuları — yalnız metresi sorulan toplarınki gider. */
  meters?: MeterInputs;
}

function metersPayload(a: FinishPayloadInput): Array<{ rollId: string; qty: number }> {
  return a.preview.groups.flatMap((g) =>
    metersNeededIn(g, a).flatMap((r) => {
      const qty = parseMeters(a.meters?.[r.id]);
      return qty === null ? [] : [{ rollId: r.id, qty }];
    }),
  );
}

export function buildFinishPayload(a: FinishPayloadInput): FinishPayload {
  const groups = a.preview.groups;
  const placeOf = new Map<string, FinishGroup["place"]>();
  for (const g of groups) for (const rid of g.rollIds) placeOf.set(rid, g.place);
  const payload: FinishPayload = {
    mode: a.mode,
    reason: a.reason.trim(),
    reasonCode: anyDecision(groups, a, "CANCELLED") ? a.reasonCode : null,
    // Önizlemedeki küme AYNEN — sunucu farkı 409 FINISH_SCOPE_CHANGED ile yakalar.
    groups: groups.map((g) => ({
      key: g.key,
      rollIds: g.rollIds,
      ...decisionPayload(a.choices[g.key] ?? { action: null }, g.place),
    })),
  };
  const rolls = Object.entries(a.overrides).flatMap(([rollId, d]) => {
    const place = placeOf.get(rollId);
    return place ? [{ rollId, ...decisionPayload(d, place) }] : [];
  });
  if (rolls.length > 0) payload.rolls = rolls;
  if (anyDecision(groups, a, "SCRAP")) {
    payload.scrapReasonCode = a.scrapReasonCode;
    if (a.scrapReasonText?.trim()) payload.scrapReasonText = a.scrapReasonText.trim();
  }
  if (a.mode === "CLOSE" && anyDecision(groups, a, "TRANSFER")) {
    payload.transferOrderMode = (a.keepOrderLink ?? a.preview.orderLinked) ? "keep" : "stock";
  }
  const meters = metersPayload(a);
  if (meters.length > 0) payload.meters = meters;
  return payload;
}
