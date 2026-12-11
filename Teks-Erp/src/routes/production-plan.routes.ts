// =============================================================================
// ANA İŞ EMRİ (ProductionPlan) — `/api/production-plans` (2026-12-11)
// =============================================================================
// Kapılar: verifyToken → aşama izinlerinden EN AZ BİRİ (route) → aşama başına modül + yazma izni (serviste,
// anahtar-kapsamlı; yeni izin kodu YOK). Modül kapısı aşama başına olduğu için router seviyesinde adlandırılmış
// modül middleware'i yoktur: kapalı modülün aşaması 403 `MODULE_DISABLED`, okuma (detay) her zaman açık.
// =============================================================================
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { WarpBeamOrigin } from "@prisma/client";
import { verifyToken } from "../middlewares/auth.middleware";
import { matchesPermission, requireAnyPermission } from "../middlewares/rbac.middleware";
import { assertValidUuid } from "../middlewares/uuid-param.middleware";
import { createProductionPlan, previewProductionPlan, type PlanAccess, type PlanCreateInput } from "../services/production-plan.service";
import { cancelProductionPlan, getProductionPlan, previewCancelProductionPlan } from "../services/production-plan-cancel.service";
import { weavingStageSchema } from "./weaving-order.routes";
import { finishingStageSchema } from "../controllers/workorder.controller";
import "../types/express-augment";

const router = Router();
router.use(verifyToken);

const WRITE = ["warpbeam:write", "weavingorder:write", "workorder:write"] as const;
const READ = ["warpbeam:read", "weavingorder:read", "workorder:read"] as const;

function accessOf(req: Request): PlanAccess {
  const p = req.user?.permissions ?? [];
  return {
    writeWarpBeam: matchesPermission(p, "warpbeam:write"),
    writeWeaving: matchesPermission(p, "weavingorder:write"),
    writeWorkOrder: matchesPermission(p, "workorder:write"),
  };
}

const warpingStageSchema = z.strictObject({
  warpSpecId: z.uuid({ message: "Çözgü kartı seçin" }),
  beamCount: z.number().int().min(1, "En az 1 levent").max(50, "En çok 50 levent"),
  plannedLengthM: z.union([z.number().positive("Plan metresi pozitif olmalı"), z.string().min(1)]),
  originKind: z.nativeEnum(WarpBeamOrigin),
  subcontractorId: z.uuid().nullable().optional(),
  supplierId: z.uuid().nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

const planSchema = z.strictObject({
  clientToken: z.uuid({ message: "clientToken UUID olmalı" }),
  notes: z.string().max(1000).nullable().optional(),
  orderLines: z.array(z.strictObject({ orderLineId: z.uuid(), allocatedM: z.number().nonnegative().nullable().optional() })).max(200).optional(),
  warping: warpingStageSchema.optional(),
  weaving: weavingStageSchema.optional(),
  finishing: finishingStageSchema.optional(),
});

const cancelSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(200).optional(),
  reason: z.string().trim().max(300).nullable().optional(),
});

/**
 * @openapi
 * /api/production-plans/preview:
 *   post:
 *     tags: [ProductionPlans]
 *     summary: Ana iş emri — önizleme (yazmaz)
 *     description: |
 *       Oluştur ile aynı doğrulama; aşama özetleri + uyarılar döner. Çok aşama ayar `isEmri.zincir` kapalıyken
 *       400 `PLAN_CHAIN_DISABLED`; dokumasız devere+terbiye 400 `PLAN_STAGES_NOT_CONTIGUOUS`; çözgü kartı farkı
 *       400 `PLAN_WARP_SPEC_MISMATCH`; kapalı modül aşaması 403 `MODULE_DISABLED`.
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Önizleme }
 */
router.post("/preview", requireAnyPermission(...WRITE), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await previewProductionPlan(planSchema.parse(req.body) as PlanCreateInput, accessOf(req)));
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/production-plans:
 *   post:
 *     tags: [ProductionPlans]
 *     summary: Ana iş emri — oluştur (devere / dokuma / terbiye aşamaları tek işlemde)
 *     description: Tek tx; alt belgeler mevcut çekirdeklerle doğar. Aynı `clientToken` aynı sonucu döner (200 idempotentReplay).
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       201: { description: Oluşturuldu }
 *       200: { description: Aynı token'ın tekrarı }
 */
router.post("/", requireAnyPermission(...WRITE), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await createProductionPlan(planSchema.parse(req.body) as PlanCreateInput, accessOf(req), req.user?.userId);
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/production-plans/{id}:
 *   get:
 *     tags: [ProductionPlans]
 *     summary: Ana iş emri detayı (durum okurken alt belgelerden türetilir)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Detay }
 *       404: { description: Bulunamadı }
 */
router.get("/:id", requireAnyPermission(...READ), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await getProductionPlan(assertValidUuid(req.params.id)));
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/production-plans/{id}/cancel/preview:
 *   post:
 *     tags: [ProductionPlans]
 *     summary: Ana iş emri iptali — önizleme (iptal edilebilir / başlamış alt belgeler)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: "{ cancellable, blocking }" }
 */
router.post("/:id/cancel/preview", requireAnyPermission(...WRITE), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await previewCancelProductionPlan(assertValidUuid(req.params.id)));
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/production-plans/{id}/cancel:
 *   post:
 *     tags: [ProductionPlans]
 *     summary: Ana iş emri iptali (alt belgeler kendi iptal yollarından; başlamış alt → 409 PLAN_HAS_STARTED_CHILDREN)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: İptal edildi }
 *       409: { description: Başlamış alt belge var }
 */
router.post("/:id/cancel", requireAnyPermission(...WRITE), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await cancelProductionPlan(assertValidUuid(req.params.id), cancelSchema.parse(req.body ?? {}), accessOf(req), req.user?.userId));
  } catch (error) {
    next(error);
  }
});

export default router;
