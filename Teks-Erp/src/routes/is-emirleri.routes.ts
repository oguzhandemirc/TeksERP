// =============================================================================
// BİRLEŞİK İŞ EMRİ LİSTESİ — `GET /api/is-emirleri` (2026-12-11, D3)
// =============================================================================
// Okuma ucu: üç belge izninden en az biri. Sekme fail-closed: okuma izni olmayan türün sekmesi 403;
// TUMU'de yalnız okunabilen türler listelenir. Modül kapısı YOK (veri erişimi hep açık).
// =============================================================================
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { verifyToken } from "../middlewares/auth.middleware";
import { matchesPermission, requireAnyPermission } from "../middlewares/rbac.middleware";
import { AppError } from "../utils/app-error";
import { listUnifiedWorkOrders, UNIFIED_STATES, UNIFIED_TABS } from "../services/work-order-unified-list.service";
import "../types/express-augment";

const router = Router();
router.use(verifyToken);

const querySchema = z.strictObject({
  tur: z.enum(UNIFIED_TABS, { message: "Tür TUMU, ANA, DEVERE, DOKUMA ya da TERBIYE olmalı" }).default("TUMU"),
  q: z.string().max(100).optional(),
  durum: z.enum(UNIFIED_STATES, { message: "Durum ACIK, KAPALI ya da TUMU olmalı" }).default("ACIK"),
  from: z.string().max(10).optional(),
  to: z.string().max(10).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const TAB_PERMISSION = { DEVERE: "warpbeam:read", DOKUMA: "weavingorder:read", TERBIYE: "workorder:read" } as const;

/**
 * @openapi
 * /api/is-emirleri:
 *   get:
 *     tags: [ProductionPlans]
 *     summary: Birleşik iş emri listesi (ana iş emri · devere · dokuma · terbiye)
 *     description: |
 *       items, nextCursor ve summary TEK where'den. TUMU'de plana ait alt belgeler PLAN satırının `children`ında
 *       gelir; tür sekmeleri o türün tüm belgelerini düz listeler. Sıra `createdAt desc, id desc`.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: tur, schema: { type: string, enum: [TUMU, ANA, DEVERE, DOKUMA, TERBIYE] } }
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: durum, schema: { type: string, enum: [ACIK, KAPALI, TUMU] } }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *       - { in: query, name: cursor, schema: { type: string } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *     responses:
 *       200: { description: "{ items, nextCursor, summary }" }
 */
router.get("/", requireAnyPermission("warpbeam:read", "weavingorder:read", "workorder:read"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const params = querySchema.parse(req.query);
    const p = req.user?.permissions ?? [];
    const readable = {
      beam: matchesPermission(p, TAB_PERMISSION.DEVERE),
      weaving: matchesPermission(p, TAB_PERMISSION.DOKUMA),
      work: matchesPermission(p, TAB_PERMISSION.TERBIYE),
    };
    if (params.tur in TAB_PERMISSION && !matchesPermission(p, TAB_PERMISSION[params.tur as keyof typeof TAB_PERMISSION])) {
      throw AppError.forbidden("Bu türü görme yetkiniz yok.", { code: "PERMISSION_DENIED", required: TAB_PERMISSION[params.tur as keyof typeof TAB_PERMISSION] });
    }
    res.json(await listUnifiedWorkOrders({ ...params, readable }));
  } catch (error) {
    next(error);
  }
});

export default router;
