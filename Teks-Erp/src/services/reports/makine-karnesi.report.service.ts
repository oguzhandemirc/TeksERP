// =============================================================================
// MAKİNE KARNESİ — "Hangi tezgâh kaliteli dokuyor?" (tezgâh başına 4 puan, ASTM D5430 metrik)
// =============================================================================
// Tezgâh bağı TEK kaynak: KK1 doğuşundaki `Roll.doffEventId → DoffEvent.machineId` (ayrı "kaynak makine"
// alanı yok). Dönem = doff anının fabrika günü. Kapsam: iptal edilmemiş top (tambur/fason tüketimi dahil —
// dokundu); metre doğuş metresi `initialQty`. Puan ve Σ/Σ hesabı `helpers/makine-karnesi.helper`.
// Doff'suz dokuma topu tezgâha UYDURULMAZ: "tezgâhı atanmamış" kovasında ayrıca sayılır.
// Süzgeçler (tezgâh · kumaş · vardiya · dokumacı · levent/lot) top kümesinde; seçenekler süzgeçten bağımsız.
// =============================================================================
import { QualityGradeRole, RollEntrySource, RollStatus, Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import { AppError } from "../../utils/app-error";
import { factoryYmd, resolveRangeEnd, resolveRangeStart } from "../../constants/time";
import { ACTIONABLE_ROLL_ERROR_WHERE } from "../helpers/roll-error-scope.helper";
import { ACTIVE_INSPECTION_WHERE } from "../helpers/inspection-active.helper";
import { loadQualityRoles } from "../helpers/quality-role.helper";
import { loadShiftRules, shiftOfSql, SHIFT_CALENDAR_LIMIT_NOTE } from "../helpers/vardiya-takvimi.helper";
import { resolveBeamLotFilter, rollsOfBeamsSql } from "../helpers/warp-beam-roll-filter.helper";
import { addToKova, kovaOlcu, scoreRoll, yeniKova, type KarneKova, type KarneOlcu, type ScorecardRollInput } from "../helpers/makine-karnesi.helper";
import { optionList, type Secenek, type SebepSecenek } from "./_secenekler";

export const MAKINE_KARNESI_MAX_DAYS = 366;
const DAY_MS = 86_400_000;

export interface MakineKarnesiInput {
  from: string;
  to: string;
  machineId?: string[];
  itemId?: string[];
  vardiya?: string[];
  dokumaciId?: string[];
  warpBeamId?: string;
  lotNo?: string;
}
export interface MakineKarnesiRow extends KarneOlcu { machine: { id: string; code: string; name: string } }
export interface KarneKirilimRow extends KarneOlcu { key: string; ad: string }
export interface MakineKarnesiReport {
  satirlar: MakineKarnesiRow[];
  ozet: KarneOlcu;
  kirilimlar: { kumas: KarneKirilimRow[]; vardiya: KarneKirilimRow[]; dokumaci: KarneKirilimRow[] };
  meta: {
    /** Dönemde doff'a bağlanmamış dokuma topu (filtre uygulanmaz) — tezgâha uydurulmaz. */
    atanmamis: { top: number; metre: number };
    birinciKaliteRolu: boolean;
    vardiyaNotu: string;
    secenekler: { machineId: Secenek[]; itemId: Secenek[]; vardiya: SebepSecenek[]; dokumaciId: Secenek[] };
  };
}

function resolveRange(p: MakineKarnesiInput): { from: Date; to: Date } {
  const from = resolveRangeStart(p.from);
  const to = resolveRangeEnd(p.to);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || factoryYmd(new Date(from.getTime() + DAY_MS / 2)) !== p.from) {
    throw AppError.badRequest("Geçersiz gün (YYYY-MM-DD)", { code: "INVALID_RANGE" });
  }
  if (from > to) throw AppError.badRequest("Başlangıç günü bitiş gününden sonra olamaz", { code: "INVALID_RANGE" });
  if (to.getTime() - from.getTime() > MAKINE_KARNESI_MAX_DAYS * DAY_MS) throw AppError.badRequest(`Aralık en çok ${MAKINE_KARNESI_MAX_DAYS} gün olabilir`, { code: "INVALID_RANGE" });
  return { from, to };
}

/** Top + boyutları: kova anahtarları ve puan girdisi tek okumadan. */
interface KarneTop {
  id: string;
  machine: { id: string; code: string; name: string };
  item: { id: string; code: string; name: string };
  dokumaciId: string | null;
  vardiya: string | null;
  girdi: ScorecardRollInput;
}

async function loadRolls(range: { from: Date; to: Date }, firstGradeId: string | null): Promise<KarneTop[]> {
  const rows = await prisma.roll.findMany({
    where: { doffEventId: { not: null }, status: { not: RollStatus.CANCELLED }, doffEvent: { doffedAt: { gte: range.from, lte: range.to } } },
    select: {
      id: true, initialQty: true, width: true, qualityGradeId: true,
      item: { select: { id: true, code: true, name: true, widthCm: true } },
      doffEvent: { select: { id: true, createdById: true, machine: { select: { id: true, code: true, name: true } } } },
      // RAW önce: tezgâh kalitesi ham kumaşta ölçülür; ham muayene yoksa FINAL.
      inspections: { where: ACTIVE_INSPECTION_WHERE, select: { phase: true, totalPoints: true, defectCount: true, inspectedLengthM: true, widthCm: true } },
      errors: { where: ACTIONABLE_ROLL_ERROR_WHERE, select: { startMeter: true, points: true, sizeClass: true, defectType: { select: { fixedPoints: true, estimatedPoints: true } } } },
    },
    orderBy: { id: "asc" },
  });
  const doffIds = [...new Set(rows.flatMap((r) => (r.doffEvent ? [r.doffEvent.id] : [])))];
  const shiftByDoff = new Map<string, string | null>();
  if (doffIds.length) {
    const rules = await loadShiftRules();
    const sh = await prisma.$queryRaw<Array<{ id: string; kod: string | null }>>(Prisma.sql`
      SELECT d.id, ${shiftOfSql('d."doffedAt"', rules)} AS kod FROM doff_events d WHERE d.id = ANY(${doffIds}::uuid[])`);
    for (const s of sh) shiftByDoff.set(s.id, s.kod);
  }
  const out: KarneTop[] = [];
  for (const r of rows) {
    if (!r.doffEvent) continue;
    const insp = r.inspections.find((i) => i.phase === "RAW") ?? r.inspections.find((i) => i.phase === "FINAL") ?? null;
    out.push({
      id: r.id,
      machine: r.doffEvent.machine,
      item: { id: r.item.id, code: r.item.code, name: r.item.name },
      dokumaciId: r.doffEvent.createdById,
      vardiya: shiftByDoff.get(r.doffEvent.id) ?? null,
      girdi: {
        lengthM: r.initialQty,
        itemWidthCm: r.item.widthCm,
        rollWidth: r.width,
        isFirstQuality: firstGradeId !== null && r.qualityGradeId === firstGradeId,
        inspection: insp ? { totalPoints: insp.totalPoints, defectCount: insp.defectCount, inspectedLengthM: insp.inspectedLengthM, widthCm: insp.widthCm } : null,
        errors: r.errors.map((e) => ({ startMeter: e.startMeter, points: e.points, sizeClass: e.sizeClass, fixedPoints: e.defectType?.fixedPoints ?? null, estimatedPoints: e.defectType?.estimatedPoints ?? null })),
      },
    });
  }
  return out;
}

/** Levent/lot süzgeci: top kümesi defterden (`rollsOfBeamsSql`, tek kaynak); süzgeç yoksa null. */
async function beamLotRollIds(p: MakineKarnesiInput, ids: string[]): Promise<Set<string> | null> {
  const f = await resolveBeamLotFilter(prisma, { warpBeamId: p.warpBeamId, lotNo: p.lotNo });
  if (!f) return null;
  if (!ids.length) return new Set();
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT r.id FROM rolls r WHERE r.id = ANY(${ids}::uuid[]) ${rollsOfBeamsSql(f)}`);
  return new Set(rows.map((r) => r.id));
}

function bucketize<K extends string>(tops: readonly KarneTop[], keyOf: (t: KarneTop) => K): Map<K, KarneKova> {
  const m = new Map<K, KarneKova>();
  for (const t of tops) {
    const k = keyOf(t);
    let b = m.get(k);
    if (!b) m.set(k, (b = yeniKova()));
    addToKova(b, t.girdi, scoreRoll(t.girdi));
  }
  return m;
}
const tr = (a: string, b: string) => a.localeCompare(b, "tr");
const NONE = "__YOK__";

export async function makineKarnesiReport(p: MakineKarnesiInput): Promise<{ data: MakineKarnesiReport; dusenSatir?: number; range: { from: Date; to: Date } }> {
  const range = resolveRange(p);
  const roles = await loadQualityRoles(prisma);
  const first = roles.find(QualityGradeRole.FIRST);
  const all = await loadRolls(range, first?.id ?? null);

  const lotIds = await beamLotRollIds(p, all.map((t) => t.id));
  const inList = (l: string[] | undefined, v: string | null) => !l || l.length === 0 || (v !== null && l.includes(v));
  const tops = all.filter((t) => inList(p.machineId, t.machine.id) && inList(p.itemId, t.item.id) && inList(p.vardiya, t.vardiya)
    && inList(p.dokumaciId, t.dokumaciId) && (!lotIds || lotIds.has(t.id)));
  const filtered = [p.machineId, p.itemId, p.vardiya, p.dokumaciId].some((l) => l && l.length > 0) || !!lotIds;

  const userIds = [...new Set(all.flatMap((t) => (t.dokumaciId ? [t.dokumaciId] : [])))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }) : [];
  const userName = new Map(users.map((u) => [u.id, u.fullName]));
  const rules = await loadShiftRules();
  const shiftName = new Map(rules.map((r) => [r.code, r.name]));
  const firstKnown = first !== null;

  const machines = new Map(all.map((t) => [t.machine.id, t.machine]));
  const machineRows: MakineKarnesiRow[] = [...bucketize(tops, (t) => t.machine.id)]
    .map(([id, k]) => ({ machine: machines.get(id)!, ...kovaOlcu(k, firstKnown) }))
    .sort((a, b) => tr(a.machine.code, b.machine.code) || tr(a.machine.id, b.machine.id));
  const kirilim = (m: Map<string, KarneKova>, adOf: (key: string) => string): KarneKirilimRow[] =>
    [...m].map(([key, k]) => ({ key, ad: adOf(key), ...kovaOlcu(k, firstKnown) })).sort((a, b) => b.metre - a.metre || tr(a.ad, b.ad));
  const items = new Map(all.map((t) => [t.item.id, t.item]));

  const atanmamis = await prisma.roll.aggregate({
    where: { entrySource: RollEntrySource.WEAVING, doffEventId: null, status: { not: RollStatus.CANCELLED }, createdAt: { gte: range.from, lte: range.to } },
    _count: { _all: true },
    _sum: { initialQty: true },
  });
  const totalBucket = yeniKova();
  for (const t of tops) addToKova(totalBucket, t.girdi, scoreRoll(t.girdi));
  const allMachineRows = new Set(all.map((t) => t.machine.id)).size;

  return {
    data: {
      satirlar: machineRows,
      ozet: kovaOlcu(totalBucket, firstKnown),
      kirilimlar: {
        kumas: kirilim(bucketize(tops, (t) => t.item.id), (k) => items.get(k)?.name ?? k),
        vardiya: kirilim(bucketize(tops, (t) => t.vardiya ?? NONE), (k) => (k === NONE ? "Vardiya dışı" : shiftName.get(k) ?? k)),
        dokumaci: kirilim(bucketize(tops, (t) => t.dokumaciId ?? NONE), (k) => (k === NONE ? "Kaydeden yok" : userName.get(k) ?? k)),
      },
      meta: {
        atanmamis: { top: atanmamis._count._all, metre: (atanmamis._sum.initialQty ?? new Prisma.Decimal(0)).toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP).toNumber() },
        birinciKaliteRolu: firstKnown,
        vardiyaNotu: SHIFT_CALENDAR_LIMIT_NOTE,
        secenekler: {
          machineId: optionList(all.map((t) => ({ id: t.machine.id, ad: t.machine.name, kod: t.machine.code }))),
          itemId: optionList(all.map((t) => ({ id: t.item.id, ad: t.item.name, kod: t.item.code }))),
          vardiya: [...new Set(all.flatMap((t) => (t.vardiya ? [t.vardiya] : [])))].map((code) => ({ code, ad: shiftName.get(code) ?? code })).sort((a, b) => tr(a.ad, b.ad)),
          dokumaciId: optionList(userIds.map((id) => ({ id, ad: userName.get(id) ?? id }))),
        },
      },
    },
    ...(filtered ? { dusenSatir: allMachineRows - machineRows.length } : {}),
    range,
  };
}
