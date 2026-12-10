// =============================================================================
// İŞ EMRİNİ BİTİR — ölçülmemiş topun metresi (2026-12-04, kullanıcı kararı)
// =============================================================================
// Kurşun+KK2 sonrası Tambur'da bekleyen boyalı açık kumaş henüz kesilmediği için 0 m
// ve barkodsuzdur. "Ham stok" kararıyla rafa dönerken 0 m kalırsa stokta metresiz top
// doğar. Kural: ölçülmemiş (`FinishRoll.unmeasured`) top ham stoğa dönecekse istek
// o topun POZİTİF metresini taşır; yoksa 400 `WO_FINISH_METERS_REQUIRED`. Fire / Hatalı
// kayıt kararında metre istenmez; metresi olan top bugünkü gibi davranır.
//
// Bu dosya SALT OKUR; yazım `workorder/finish-engine.ts` `applyFinishMetersTx`te (iptal ve
// kapatma motorlarının ortak tek yazarı):
//   • `resolveFinishMeters`  — yan etkisiz doğrulama (fason ön adımından ÖNCE çağrılır)
//   • `measuredQtyTrail`      — audit izi (tx dışında basılır)
//   • `loadRawQtyHints`       — önizleme ipucu: topun ham hâlinin metresi (salt okuma)
//
// DEFTER: metre topun durum kolonuna (`currentQty`) claim'li yazılır; `initialQty` aşımı
// sapma defterine `WO_FINISH_MEASURE` + `initialQtyRaise` ile girer (Kurşun ölçüm emsali);
// stok satırını mevcut motorlar yazar ve yeni satır türü UYDURULMAZ:
//   • boyalı top → dispozisyon motorunun STOCK dalı (`PRODUCTION` / `DISPOSITION`)
//     claim'den SONRA taze okuduğu metreyle depoya giriş yazar (0 m'de satır yazmıyordu);
//   • üretime alma satırı olan ham top → `returnRawRollsOnCancelTx` bağlı tersi +
//     metraj farkı (`ADJUST` / `PRODUCTION_VARIANCE`) — Top Çıkar emsalinin aynısı.
// =============================================================================
import { Prisma } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import type { FinishDecision, FinishInput } from "./workorder-finish-decisions.helper";
import type { FinishScope } from "./workorder-finish-scope.helper";

type Client = Prisma.TransactionClient;

export const FINISH_METERS_REQUIRED = "WO_FINISH_METERS_REQUIRED";
/** Tek topa girilebilecek en büyük metre — yazım hatasına (fazladan sıfır) karşı tavan. */
export const FINISH_METERS_MAX = 100_000;

export interface FinishMeasuredQty {
  rollId: string;
  qty: number;
}

/**
 * Ölçülmemiş ve ham stoğa dönen her top için girilen metreyi doğrular (yan etkisiz).
 * Döner: yazılacak metre listesi. Eksik / ≤0 / tavan üstü → 400 `WO_FINISH_METERS_REQUIRED`.
 * İstekte gelen, metre istenmeyen topların metresi YOK SAYILIR (metresi olan top etkilenmez).
 */
export function resolveFinishMeters(
  scope: FinishScope,
  decisionOf: Map<string, FinishDecision>,
  input: Pick<FinishInput, "meters">,
): FinishMeasuredQty[] {
  const sent = new Map((input.meters ?? []).map((m) => [m.rollId, Number(m.qty)]));
  const out: FinishMeasuredQty[] = [];
  const missing: { id: string; label: string }[] = [];
  for (const r of scope.rolls) {
    if (!r.unmeasured || decisionOf.get(r.id)?.action !== "STOCK") continue;
    const qty = sent.get(r.id);
    if (qty === undefined || !Number.isFinite(qty) || qty <= 0 || qty > FINISH_METERS_MAX) {
      missing.push({ id: r.id, label: r.barcode ?? "açık kumaş" });
      continue;
    }
    out.push({ rollId: r.id, qty: Math.round(qty * 1000) / 1000 });
  }
  if (missing.length > 0) {
    const names = missing.slice(0, 3).map((m) => m.label).join(", ");
    throw AppError.badRequest(
      `Ölçülmemiş top ham stoğa dönüyor, metresini girin (${missing.length} top: ${names}${missing.length > 3 ? "…" : ""}).`,
      { code: FINISH_METERS_REQUIRED, rollIds: missing.map((m) => m.id) },
    );
  }
  return out;
}

/** Audit ayak izi (tx DIŞINDA yazılır): bu topa bitirmede metre girildiyse `{ measuredQty }`. */
export function measuredQtyTrail(
  finish: { meters: FinishMeasuredQty[] } | undefined,
  rollId: string,
): { measuredQty?: number } {
  const m = finish?.meters.find((x) => x.rollId === rollId);
  return m ? { measuredQty: m.qty } : {};
}

/**
 * Önizleme ipucu: ölçülmemiş topun HAM hâlinin metresi. Sıra: fason kabul kaleminin
 * kaynak sevk kalemi (`dispatchedQty` — boyahaneye giden ham metre) → ebeveyn topun
 * ilk metresi → topun kendi KK1 doğuş metresi. Bilinmiyorsa anahtar yok. Salt okur.
 */
export async function loadRawQtyHints(client: Client, rollIds: string[]): Promise<Map<string, number>> {
  const hints = new Map<string, number>();
  if (rollIds.length === 0) return hints;
  const receiptItems = await client.subcontractorReceiptItem.findMany({
    where: { newRollId: { in: rollIds }, receipt: { cancelledAt: null }, sourceDispatchItemId: { not: null } },
    select: { newRollId: true, sourceDispatchItem: { select: { dispatchedQty: true } } },
  });
  for (const it of receiptItems) {
    const q = Number(it.sourceDispatchItem?.dispatchedQty ?? 0);
    if (q > 0) hints.set(it.newRollId, (hints.get(it.newRollId) ?? 0) + q);
  }
  const rest = rollIds.filter((id) => !hints.has(id));
  if (rest.length > 0) {
    // Bizde top KK1'de tezgâha bağlı ölçülerek doğar: ebeveyn yoksa topun KENDİ doğuş metresi
    // (`initialQty`, KK1 ölçümü) ham hâlin metresidir; ikisi de yoksa ipucu yok.
    const rolls = await client.roll.findMany({
      where: { id: { in: rest } },
      select: { id: true, initialQty: true, parent: { select: { initialQty: true } } },
    });
    for (const r of rolls) {
      const q = Number(r.parent?.initialQty ?? 0) || Number(r.initialQty ?? 0);
      if (q > 0) hints.set(r.id, q);
    }
  }
  for (const [id, q] of hints) hints.set(id, Math.round(q * 10) / 10);
  return hints;
}
