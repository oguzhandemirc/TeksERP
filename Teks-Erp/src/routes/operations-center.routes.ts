// =============================================================================
// OPERASYON MERKEZİ — /api/operasyon-merkezi (salt okuma, 2026-12-11)
// =============================================================================
// Ekran/uç izni `order:read` (çekirdek sipariş modülü, modül kapısı yok). Bölüm izinleri (levent/dokuma/
// iş emri okuma) uçta 403 DEĞİL: yanıtta ilgili anahtar düşer (servis `opsVisibility`). Sorgu `.strict()`:
// tanınmayan parametre 400 (`filtre-liste.md`).
// =============================================================================
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { verifyToken } from "../middlewares/auth.middleware";
import { matchesPermission, requirePermission } from "../middlewares/rbac.middleware";
import { assertValidUuid } from "../middlewares/uuid-param.middleware";
import { listOperationsCenter, type OpsPermissions } from "../services/operations-center.service";
import { getOperationsCenterLine } from "../services/operations-center-detail.service";
import { listSearchParam } from "../utils/list-search";
import { AppError } from "../utils/app-error";
import "../types/express-augment";

const router = Router();
router.use(verifyToken, requirePermission("order:read"));

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const csv = z.string().max(4000).optional();
export const opsQuerySchema = z.object({
  customerId: csv,
  terminFrom: z.string().regex(DAY_KEY, "terminFrom YYYY-AA-GG olmalı").optional(),
  terminTo: z.string().regex(DAY_KEY, "terminTo YYYY-AA-GG olmalı").optional(),
  istasyon: csv,
  risk: csv,
  asama: csv,
  q: listSearchParam,
  cursor: z.string().max(2000).optional(),
  limit: z.coerce.number().int().min(1, "limit en az 1").max(100, "limit en çok 100").optional(),
}).strict();

function permsOf(req: Request): OpsPermissions {
  const p = req.user?.permissions ?? [];
  return { warpBeam: matchesPermission(p, "warpbeam:read"), weaving: matchesPermission(p, "weavingorder:read"), workOrder: matchesPermission(p, "workorder:read") };
}

/**
 * @openapi
 * /api/operasyon-merkezi:
 *   get:
 *     tags: [Orders]
 *     summary: Operasyon Merkezi — açık sipariş kalemlerinin zincir durumu ve termin riski
 *     description: |
 *       Satır = açık sipariş kalemi; levent/dokuma/terbiye bölümleri izin + modül kapalıysa yanıtta YOK.
 *       Liste + cursor + özet aynı süzgeçten. Tanınmayan parametre/değer 400. Sevk BRÜT; MT dışı kalemde metre alanları null.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: customerId, schema: { type: string }, description: "CSV müşteri kimliği" }
 *       - { in: query, name: terminFrom, schema: { type: string }, description: "YYYY-AA-GG fabrika günü" }
 *       - { in: query, name: terminTo, schema: { type: string }, description: "YYYY-AA-GG fabrika günü" }
 *       - { in: query, name: istasyon, schema: { type: string }, description: "CSV istasyon kimliği (iş emri okuma izni ister)" }
 *       - { in: query, name: risk, schema: { type: string }, description: "CSV ZAMANINDA,RISKLI,GECIKTI,BEKLIYOR" }
 *       - { in: query, name: asama, schema: { type: string }, description: "CSV BEKLIYOR,DEVERE,DOKUMA,TERBIYE,HAZIR,KISMI_SEVK" }
 *       - { in: query, name: q, schema: { type: string }, description: "Sipariş no, müşteri, kumaş, renk" }
 *       - { in: query, name: cursor, schema: { type: string } }
 *       - { in: query, name: limit, schema: { type: integer, maximum: 100 } }
 *     responses:
 *       200: { description: "{ items, nextCursor, summary, warnings, guncellendi }" }
 *       400: { description: "Tanınmayan parametre ya da değer" }
 */
router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = opsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.issues[0]?.message ?? "Geçersiz sorgu", { code: "INVALID_QUERY", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    }
    res.json(await listOperationsCenter(parsed.data, permsOf(req)));
  } catch (e) {
    next(e);
  }
});

/**
 * @openapi
 * /api/operasyon-merkezi/{lineId}:
 *   get:
 *     tags: [Orders]
 *     summary: Operasyon Merkezi — kalem detayı (bağlı belgeler + sevkiyatlar)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: lineId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: "{ line, belgeler: { anaIsEmirleri?, leventler?, dokuma?, terbiye? }, sevkiyatlar, serbestDepo? } — izinsiz/kapalı bölüm anahtarı yok" }
 *       404: { description: "Kalem yok ya da iptal" }
 */
router.get("/:lineId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await getOperationsCenterLine(assertValidUuid(req.params.lineId, "lineId"), permsOf(req)));
  } catch (e) {
    next(e);
  }
});

export default router;
