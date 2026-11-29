// =============================================================================
// TeksERP - Inventory Reports Routes
// =============================================================================

import { Router, Request, Response, NextFunction } from "express";
import { verifyToken } from "../../middlewares/auth.middleware";
import { requirePermission } from "../../middlewares/rbac.middleware";
import { requireReportOpen } from "../../middlewares/report.middleware";
import type { ReportKey } from "../../constants/report-catalog";
import {
  dateRangeSchema,
  emptyQuerySchema,
  reportEnvelope,
  resolveDateRange,
  capReportLists,
} from "../../services/reports/_shared";
import { getStockScorecard } from "../../services/reports/stock-scorecard.report.service";
import { filterStockKalem, filterStockKalemRolls, getStockKalem, getStockKalemRolls } from "../../services/reports/stock-kalem.report.service";
import { loadShelfCellsByOwnership } from "../../services/reports/stock-scorecard.report.service";
import { filterEcho } from "../../services/reports/_filters";
import { z } from "zod";

const router = Router();
/** Satır tavanına giren liste (Perf-2 B5): kumaş kırılımı katalogla büyür; yaş kovası/en eski 25 sabit. */
export const STOCK_LISTS = [["byItem", "Kumaş kırılımı"]] as const;
/** Kalem bazında sekmesi: iki kırılım da katalogla büyür; toplamlar tavandan önce. */
export const STOCK_KALEM_LISTS = [["ham", "Ham kalem kırılımı"], ["bitmis", "Bitmiş kalem kırılımı"]] as const;
/**
 * Kimlik → RAPOR KAPISI → izin. Sıra load-bearing (K4): kimliksiz istek 401 almalı
 * (kapalı raporun varlığı anonim çağırana sızmaz), rapor kapısı ise izin reddinden
 * ÖNCE koşar ki kapalı bir rapor "yetkin yok" değil "kapalı" desin.
 */
const reportGate = (key: ReportKey) => [verifyToken, requireReportOpen(key), requirePermission("report:inventory")];

/**
 * STOK & ÖLÜ STOK — SNAPSHOT (tarih aralığı YOK).
 * "Şu an rafta ne var, kaç gündür duruyor, siparişi var mı" sorusunun tarih
 * filtresiyle işi yoktur; zarf yine de `resolveDateRange` ile doldurulur ki
 * istemci sözleşmesi tek tip kalsın.
 */
router.get("/scorecard", ...reportGate("inventory/scorecard"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(req.query);
    const { data, warnings } = capReportLists(await getStockScorecard(), STOCK_LISTS);
    res.status(200).json(reportEnvelope(data, resolveDateRange({}), null, { warnings }));
  } catch (e) {
    next(e);
  }
});

/**
 * @swagger
 * /api/reports/inventory/scorecard/kalem:
 *   get:
 *     summary: Stok & Ölü Stok — kalem bazında (ham kumaş başına · bitmiş kumaş+en+renk+kat başına top ve metre)
 *     tags: [Reports]
 *     parameters:
 *       - { in: query, name: filtre, schema: { type: string }, description: "Serbest metin (ad · en · renk · kat); toplamlar süzülmez" }
 *     responses:
 *       200: { description: "totals + ham[] + bitmis[]; toplamlar Stok & Ölü Stok kutularıyla aynı; filtreliyse kökte suzgec (+dusenSatir)" }
 */
// Aynı raporun sekmesi → aynı rapor kapısı ve izin (katalog `kapiTasiyici` üç uç). Filtresiz cevap bayt bayt eski.
export const stockKalemQuerySchema = z.object({ filtre: z.string().trim().min(1, "Filtre boş olamaz").max(100, "Filtre en çok 100 karakter").optional() }).strict();
router.get("/scorecard/kalem", ...reportGate("inventory/scorecard"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = stockKalemQuerySchema.parse(req.query);
    const full = await getStockKalem();
    const { data: filtered, dusenSatir } = q.filtre ? filterStockKalem(full, q) : { data: full, dusenSatir: 0 };
    const { data, warnings } = capReportLists(filtered, STOCK_KALEM_LISTS);
    res.status(200).json(reportEnvelope(data, resolveDateRange({}), null, { warnings, suzgec: filterEcho(q, ["filtre"], dusenSatir) }));
  } catch (e) {
    next(e);
  }
});

/**
 * @swagger
 * /api/reports/inventory/scorecard/kalem/toplar:
 *   get:
 *     summary: Stok & Ölü Stok — kalem ve top sekmesinin TOPLARI (kalem satırlarıyla aynı raf kümesi ve anahtar)
 *     tags: [Reports]
 *     parameters:
 *       - { in: query, name: bolum, schema: { type: string, enum: [ham, bitmis] } }
 *       - { in: query, name: kalem, schema: { type: string }, description: "Kalem satırının key'i — yalnız o kalemin topları" }
 *       - { in: query, name: filtre, schema: { type: string }, description: "Serbest metin (top no · kalem · parti · depo)" }
 *     responses:
 *       200: { description: "ham[] + bitmis[] top satırları (en yaşlı önce); filtreliyse kökte suzgec (+dusenSatir)" }
 */
// Rulo listesi ucu bu kümeyi veremez (çuvaldaki/sevkteki top ve yarı mamul ayrımı karnenin tanımı); toplar kalem
// satırıyla aynı raf okumasından doğar ki "kaleme dokun → toplar" sayısı satırdakiyle hep eşit olsun.
export const stockKalemRollsQuerySchema = z
  .object({
    bolum: z.enum(["ham", "bitmis"], { message: "Bölüm ham ya da bitmis olmalı" }).optional(),
    kalem: z.string().min(1).max(200, "Kalem anahtarı en çok 200 karakter").optional(),
    filtre: z.string().trim().min(1, "Filtre boş olamaz").max(100, "Filtre en çok 100 karakter").optional(),
  })
  .strict();
export const STOCK_KALEM_ROLL_LISTS = [["ham", "Ham toplar"], ["bitmis", "Bitmiş toplar"]] as const;
router.get("/scorecard/kalem/toplar", ...reportGate("inventory/scorecard"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = stockKalemRollsQuerySchema.parse(req.query);
    const split = await loadShelfCellsByOwnership();
    const [kalem, rolls] = await Promise.all([getStockKalem(split), getStockKalemRolls(split)]);
    const { data: filtered, dusenSatir } = filterStockKalemRolls(rolls, kalem, q);
    const { data, warnings } = capReportLists(filtered, STOCK_KALEM_ROLL_LISTS);
    res.status(200).json(reportEnvelope(data, resolveDateRange({}), null, { warnings, suzgec: filterEcho(q, ["bolum", "kalem", "filtre"], dusenSatir) }));
  } catch (e) {
    next(e);
  }
});

export default router;
