// =============================================================================
// MAKİNE KARNESİ — top başına 4 puan (saf, DB'siz) + kova toplama (Σ/Σ)
// =============================================================================
// Puan kaynağı top başına TEK: aktif muayene varsa ÖLÇÜLEN (muayenenin donmuş `totalPoints`i ve alanı);
// yoksa SAHA hata kaydı — hata puanı sırası: kayıtlı puan → boyut sınıfı / sabit puan (`pointsFor`) →
// tür varsayılanı `DefectType.estimatedPoints` (TAHMİN) → puansız. Formül yalnız `four-point.helper`.
// En: `pickStoredWidth` (muayene en sırası). Puansız kusur sayıya girer, puana girmez; beyan edilir.
// =============================================================================
import { Prisma, type FourPointSize } from "@prisma/client";
import { FOUR_POINT_DEFAULTS, applyRunningCap, pointsFor, round2, scorePer100M2OfArea, type ScoredDefect } from "./four-point.helper";
import { pickStoredWidth } from "./four-point-resolve.helper";

type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);

export type MakinePuanKaynagi = "OLCULEN" | "SAHA";
export type ErrorPointKind = "KAYITLI" | "TAHMIN" | "PUANSIZ";

export interface ScorecardErrorInput {
  startMeter: Dec | null;
  points: number | null;
  sizeClass: FourPointSize | null;
  fixedPoints: number | null;
  estimatedPoints: number | null;
}
export interface ScorecardRollInput {
  lengthM: Dec;
  itemWidthCm: Dec | null;
  rollWidth: Dec | null;
  isFirstQuality: boolean;
  inspection: { totalPoints: number; defectCount: number; inspectedLengthM: Dec; widthCm: Dec | null } | null;
  errors: readonly ScorecardErrorInput[];
}
export interface KarneTopSkoru {
  kaynak: MakinePuanKaynagi;
  kusur: number;
  puan: number;
  /** en_cm × boy_m; en bilinmiyorsa null (top 100 m² paydasına girmez). */
  alanCmM: Dec | null;
  tahminiKusur: number;
  puansizKusur: number;
}

/** Saha hatasının puanı ve türü — tahmin kolu yalnız boy/sabit puan yokken. */
export function errorPoints(e: ScorecardErrorInput): { puan: number | null; tur: ErrorPointKind } {
  const recorded = e.points ?? pointsFor(e.sizeClass, e.fixedPoints);
  if (recorded != null) return { puan: recorded, tur: "KAYITLI" };
  if (e.estimatedPoints != null) return { puan: e.estimatedPoints, tur: "TAHMIN" };
  return { puan: null, tur: "PUANSIZ" };
}

export function scoreRoll(r: ScorecardRollInput): KarneTopSkoru {
  if (r.inspection) {
    const i = r.inspection;
    const alan = i.widthCm && i.widthCm.gt(0) && i.inspectedLengthM.gt(0) ? i.widthCm.mul(i.inspectedLengthM) : null;
    return { kaynak: "OLCULEN", kusur: i.defectCount, puan: i.totalPoints, alanCmM: alan, tahminiKusur: 0, puansizKusur: 0 };
  }
  const scored: ScoredDefect[] = [];
  let tahmini = 0;
  let puansiz = 0;
  for (const e of r.errors) {
    const p = errorPoints(e);
    if (p.tur === "TAHMIN") tahmini++;
    if (p.puan == null) { puansiz++; continue; }
    scored.push({ points: p.puan, startMeter: e.startMeter });
  }
  const w = pickStoredWidth(r.itemWidthCm, r.rollWidth).widthCm;
  const alan = w && r.lengthM.gt(0) ? w.mul(r.lengthM) : null;
  return { kaynak: "SAHA", kusur: r.errors.length, puan: applyRunningCap(scored, FOUR_POINT_DEFAULTS.runningCap), alanCmM: alan, tahminiKusur: tahmini, puansizKusur: puansiz };
}

/** Kova: tezgâh / kumaş / vardiya / dokumacı satırı ve özet aynı toplayıcıdan geçer. */
export interface KarneKova {
  top: number; metre: Dec; kusur: number; puan: number;
  puanAlanli: number; alan: Dec; birinciM: Dec;
  muayeneliTop: number; sahaTop: number; tahminiKusur: number; puansizKusur: number; enBilinmeyenTop: number;
}
export const yeniKova = (): KarneKova => ({
  top: 0, metre: ZERO, kusur: 0, puan: 0, puanAlanli: 0, alan: ZERO, birinciM: ZERO,
  muayeneliTop: 0, sahaTop: 0, tahminiKusur: 0, puansizKusur: 0, enBilinmeyenTop: 0,
});

export function addToKova(k: KarneKova, r: ScorecardRollInput, s: KarneTopSkoru): void {
  k.top += 1;
  k.metre = k.metre.add(r.lengthM);
  k.kusur += s.kusur;
  k.puan += s.puan;
  if (r.isFirstQuality) k.birinciM = k.birinciM.add(r.lengthM);
  if (s.kaynak === "OLCULEN") k.muayeneliTop += 1; else k.sahaTop += 1;
  k.tahminiKusur += s.tahminiKusur;
  k.puansizKusur += s.puansizKusur;
  if (s.alanCmM) { k.alan = k.alan.add(s.alanCmM); k.puanAlanli += s.puan; } else k.enBilinmeyenTop += 1;
}

export interface KarneOlcu {
  top: number; metre: number; kusur: number; toplamPuan: number;
  /** Σpuan × 10 000 / Σ(en_cm × boy_m) — yalnız eni bilinen toplardan; hiç yoksa null. */
  yuzM2Puan: number | null;
  /** 1. kalite metre ÷ toplam metre; "1. kalite" rolü atanmamışsa null. */
  birinciKalitePct: number | null;
  kaynak: { muayeneliTop: number; sahaTop: number; tahminiKusur: number; puansizKusur: number; enBilinmeyenTop: number };
}

export function kovaOlcu(k: KarneKova, firstRoleKnown: boolean): KarneOlcu {
  const skor = scorePer100M2OfArea(k.puanAlanli, k.alan);
  const metre = k.metre.toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP);
  return {
    top: k.top,
    metre: metre.toNumber(),
    kusur: k.kusur,
    toplamPuan: k.puan,
    yuzM2Puan: skor === null ? null : round2(skor).toNumber(),
    birinciKalitePct: !firstRoleKnown || k.metre.lte(0) ? null : k.birinciM.mul(100).div(k.metre).toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP).toNumber(),
    kaynak: { muayeneliTop: k.muayeneliTop, sahaTop: k.sahaTop, tahminiKusur: k.tahminiKusur, puansizKusur: k.puansizKusur, enBilinmeyenTop: k.enBilinmeyenTop },
  };
}
