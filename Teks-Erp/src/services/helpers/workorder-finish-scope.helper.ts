// =============================================================================
// İŞ EMRİNİ BİTİR — "hangi topa karar sorulur" TEK SINIFLAYICI (2026-12-03)
// =============================================================================
// Önizleme (`GET /:id/finish-preview`) ile uygulama (`POST /:id/finish`) bu dosyanın
// AYNI fonksiyonunu çağırır; ikinci bir kopya yazma. Ayrışırlarsa ekran "12 top"
// der, uç başka 12 topa karar uygular.
//
// Karar verilebilir top = iş emrinin bir adımında DURAN canlı top:
//   • STATION — istasyonda/işlemde (`IN_PRODUCTION`) ya da eski model fason dönüşü
//     (`RETURNED_FROM_SUBCONTRACTOR`, mal içeride). Boyalı (fason dönüşü) top `dyed`.
//   • FASON   — `AT_SUBCONTRACTOR` (mal dışarıda). Sevk durumuna göre üç tür:
//       CLEAN     → açık sevki iptal edilebilir (kabul/DSK/taşınma yok) → `cancelBulk`
//       REMAINDER → açık sevki var ama iptal edilemez (kısmi kabul, DSK) → kalan motoru
//       ORPHAN    → açık outstanding kalemi yok (eski veri/elle düzeltme) → doğrudan içeri
// Dokunulmaz = iş emrinde ÜRETİLMİŞ canlı top (depo, çuval, sevkiyat, sevk edilmiş):
// yalnız sayılır, iptali/kapatmayı engellemez.
// =============================================================================
import { Prisma, RollEntrySource, RollStatus } from "@prisma/client";
import { K18_DEAD_STATUSES } from "../batch.service";
import { outstandingItemOfOpenDispatch } from "./fason-open-dispatch.helper";
import { resolveDispatchCancelBlockReason } from "./subcontractor-cancel.helper";

type Client = Prisma.TransactionClient;

export type FinishPlace = "STATION" | "FASON";
export type FinishFasonKind = "CLEAN" | "REMAINDER" | "ORPHAN";

/** Karar verilebilir statüler — sınıflayıcının giriş kümesi. */
export const FINISH_DECIDABLE_STATUSES: RollStatus[] = [
  RollStatus.IN_PRODUCTION,
  RollStatus.AT_SUBCONTRACTOR,
  RollStatus.RETURNED_FROM_SUBCONTRACTOR,
];

export interface FinishRoll {
  id: string;
  barcode: string | null;
  status: RollStatus;
  currentQty: number;
  stepId: string;
  place: FinishPlace;
  /** Fasondan dönmüş (boyalı) mal — kapatmada ham stoğa çekilemez, iptalde çekilebilir. */
  dyed: boolean;
  fasonKind: FinishFasonKind | null;
  /**
   * Ölçülmemiş top (2026-12-04): istasyonda duran, metresi 0/boş kayıt — tipik olarak
   * Kurşun+KK2 sonrası Tambur'da bekleyen, henüz kesilmemiş boyalı açık kumaş. Ham
   * stoğa dönerken metresi SORULUR (`workorder-finish-meters.helper`). TEK tanım:
   * önizleme ve uygulama bu alanı okur.
   */
  unmeasured: boolean;
  /** FASON topunun açık sevki (ORPHAN'da null). */
  dispatchId: string | null;
  groupKey: string;
}

export interface FinishGroup {
  key: string;
  place: FinishPlace;
  stepId: string;
  stationName: string;
  rollIds: string[];
  rollCount: number;
  meters: number;
  hasDyed: boolean;
}

export interface FinishScope {
  rolls: FinishRoll[];
  groups: FinishGroup[];
  untouched: { count: number; meters: number };
}

export function finishGroupKey(place: FinishPlace, stepId: string): string {
  return `${place}:${stepId}`;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * "Ölçülmemiş top" yüklemi — TEK kaynak. Yalnız istasyondaki (içerideki) top: fasondaki
 * top sevkle çıktığı için metresi sevk kalemindedir ve kararı ön adımın motorlarında
 * çözülür, bu yüklem onu kapsamaz.
 */
export function isUnmeasuredRoll(place: FinishPlace, currentQty: unknown): boolean {
  return place === "STATION" && !(Number(currentQty ?? 0) > 0);
}

/**
 * İş emrinin bitişte karar sorulacak toplarını sınıflar. `client` tx de olabilir
 * havuz istemcisi de (salt okur).
 */
export async function classifyFinishRolls(
  client: Client,
  args: { stepIds: string[]; stationNameByStep: Map<string, string> },
): Promise<FinishScope> {
  const { stepIds, stationNameByStep } = args;
  if (stepIds.length === 0) return { rolls: [], groups: [], untouched: { count: 0, meters: 0 } };

  const live = await client.roll.findMany({
    where: { currentStepId: { in: stepIds }, status: { in: FINISH_DECIDABLE_STATUSES } },
    select: { id: true, barcode: true, status: true, currentQty: true, currentStepId: true, entrySource: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const fasonIds = live.filter((r) => r.status === RollStatus.AT_SUBCONTRACTOR).map((r) => r.id);
  const { dispatchByRoll, cancellable } = await fasonDispatchInfo(client, stepIds, fasonIds);

  const rolls: FinishRoll[] = live.map((r) => {
    const stepId = r.currentStepId as string;
    const atSub = r.status === RollStatus.AT_SUBCONTRACTOR;
    const place: FinishPlace = atSub ? "FASON" : "STATION";
    const dispatchId = atSub ? (dispatchByRoll.get(r.id) ?? null) : null;
    const fasonKind: FinishFasonKind | null = !atSub
      ? null
      : dispatchId === null
        ? "ORPHAN"
        : cancellable.has(dispatchId)
          ? "CLEAN"
          : "REMAINDER";
    return {
      id: r.id,
      barcode: r.barcode,
      status: r.status,
      currentQty: Number(r.currentQty ?? 0),
      stepId,
      place,
      dyed:
        r.entrySource === RollEntrySource.SUBCONTRACTOR_RETURN ||
        r.status === RollStatus.RETURNED_FROM_SUBCONTRACTOR,
      fasonKind,
      unmeasured: isUnmeasuredRoll(place, r.currentQty),
      dispatchId,
      groupKey: finishGroupKey(place, stepId),
    };
  });

  // Dokunulmaz: bu iş emrinde ÜRETİLMİŞ, ölü olmayan, karar kümesinde olmayan top.
  const decidedIds = rolls.map((r) => r.id);
  const untouchedAgg = await client.roll.aggregate({
    where: {
      producedInStepId: { in: stepIds },
      status: { notIn: [...K18_DEAD_STATUSES, RollStatus.SCRAP] },
      ...(decidedIds.length > 0 ? { id: { notIn: decidedIds } } : {}),
    },
    _count: { _all: true },
    _sum: { currentQty: true },
  });

  return {
    rolls,
    groups: groupFinishRolls(rolls, stepIds, stationNameByStep),
    untouched: { count: untouchedAgg._count._all, meters: round1(Number(untouchedAgg._sum.currentQty ?? 0)) },
  };
}

/** FASON toplarının açık outstanding kalemi + sevkin iptal edilebilirliği. */
async function fasonDispatchInfo(
  client: Client,
  stepIds: string[],
  fasonIds: string[],
): Promise<{ dispatchByRoll: Map<string, string>; cancellable: Set<string> }> {
  const openItems = fasonIds.length
    ? await client.subcontractorDispatchItem.findMany({
        where: { AND: [outstandingItemOfOpenDispatch({ stepId: { in: stepIds } }), { rollId: { in: fasonIds } }] },
        select: { rollId: true, dispatchId: true },
      })
    : [];
  const dispatchByRoll = new Map<string, string>();
  for (const it of openItems) if (it.rollId && !dispatchByRoll.has(it.rollId)) dispatchByRoll.set(it.rollId, it.dispatchId);
  const dispatchIds = [...new Set(dispatchByRoll.values())];
  const cancellable = new Set<string>();
  if (dispatchIds.length > 0) {
    const ds = await client.subcontractorDispatch.findMany({
      where: { id: { in: dispatchIds } },
      select: {
        id: true,
        stepId: true,
        cancelledAt: true,
        directShipments: { select: { shipmentNo: true }, take: 1 },
        items: { select: { rollId: true, roll: { select: { status: true, currentStepId: true } } } },
      },
    });
    const receiptRows = await client.subcontractorReceiptItem.findMany({
      where: { sourceDispatchItem: { is: { dispatchId: { in: dispatchIds } } }, receipt: { cancelledAt: null } },
      select: { sourceDispatchItem: { select: { dispatchId: true } }, receipt: { select: { receiptNo: true } } },
    });
    const receiptByDispatch = new Map<string, string>();
    for (const r of receiptRows) {
      const did = r.sourceDispatchItem?.dispatchId;
      if (did && !receiptByDispatch.has(did)) receiptByDispatch.set(did, r.receipt.receiptNo);
    }
    for (const d of ds) {
      // "Taşınmış top" sevkin `cancel()` guard'ıyla aynı tanım (getCancelImpact emsali).
      const moved = d.items.filter(
        (i) => i.rollId && (i.roll?.status !== RollStatus.AT_SUBCONTRACTOR || i.roll?.currentStepId !== d.stepId),
      ).length;
      const block = resolveDispatchCancelBlockReason({
        cancelledAt: d.cancelledAt,
        directShipmentNo: d.directShipments[0]?.shipmentNo ?? null,
        activeReceiptNo: receiptByDispatch.get(d.id) ?? null,
        movedRollCount: moved,
      });
      if (block === null) cancellable.add(d.id);
    }
  }

  return { dispatchByRoll, cancellable };
}

/** Grup anahtarı başına özet; önce istasyonlar (rota sırası), sonra fason. */
function groupFinishRolls(rolls: FinishRoll[], stepIds: string[], stationNameByStep: Map<string, string>): FinishGroup[] {
  const groupMap = new Map<string, FinishGroup>();
  for (const r of rolls) {
    const g = groupMap.get(r.groupKey) ?? {
      key: r.groupKey,
      place: r.place,
      stepId: r.stepId,
      stationName: stationNameByStep.get(r.stepId) ?? "—",
      rollIds: [],
      rollCount: 0,
      meters: 0,
      hasDyed: false,
    };
    g.rollIds.push(r.id);
    g.rollCount += 1;
    g.meters = round1(g.meters + r.currentQty);
    g.hasDyed = g.hasDyed || r.dyed;
    groupMap.set(r.groupKey, g);
  }
  // Sıra: önce istasyonlar (rota sırası çağıranın map sırasıdır), sonra fason.
  const stepOrder = new Map(stepIds.map((id, i) => [id, i]));
  const groups = [...groupMap.values()].sort((a, b) =>
    a.place !== b.place
      ? a.place === "STATION"
        ? -1
        : 1
      : (stepOrder.get(a.stepId) ?? 0) - (stepOrder.get(b.stepId) ?? 0),
  );
  return groups;
}
