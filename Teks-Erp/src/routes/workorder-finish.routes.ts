// =============================================================================
// İş emrini bitir uçları (2026-12-07): tek pencere, iki yol (iptal | kapatma).
// /api/work-orders/:id altında mount edilir; kimlik + üretim modülü kapısı ÜST router'dan MİRAS.
// Yetki YALNIZ `workorder:write` (bitir akışında `roll:manual-adjust` aranmaz — Adnan kullanıcı kararı 7).
// Yazımı mevcut iptal/kapatma motorları yapar (`workorder-finish.service` → `softDelete`/`completeWorkOrder`).
// =============================================================================

import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { requirePermission } from "../middlewares/rbac.middleware";
import { WorkOrderFinishService } from "../services/workorder-finish.service";

export const workOrderFinishRouter = Router({ mergeParams: true });
const finishService = new WorkOrderFinishService();

const decisionShape = {
  action: z.enum(["STOCK", "WAREHOUSE", "A1_STOCK", "SCRAP", "CANCELLED", "TRANSFER"]),
  scrapParty: z.enum(["SUBCONTRACTOR", "FACTORY"]).optional(),
  qualityGradeId: z.string().uuid("Geçersiz kalite ID").optional().nullable(),
};

// Karar grup başına (`${STATION|FASON}:${stepId}`, önizlemeden aynen geri gönderilir); `rolls` top top ezer.
const finishBody = z.object({
  mode: z.enum(["CANCEL", "CLOSE"]),
  reason: z.string().trim().min(3, "Sebep en az 3 karakter olmalı").max(500, "Sebep en fazla 500 karakter olabilir"),
  reasonCode: z.string().trim().max(64).optional().nullable(),
  scrapReasonCode: z.string().trim().max(64).optional().nullable(),
  scrapReasonText: z.string().trim().max(500).optional().nullable(),
  groups: z
    .array(z.object({ key: z.string().max(80), rollIds: z.array(z.string().uuid("Geçersiz top ID")).max(500), ...decisionShape }))
    .max(100),
  rolls: z.array(z.object({ rollId: z.string().uuid("Geçersiz top ID"), ...decisionShape })).max(200).optional(),
  transferOrderMode: z.enum(["stock", "keep"]).optional(),
  // Pozitiflik SERVİSTE denetlenir ki ret makine-okur kodla (`WO_FINISH_METERS_REQUIRED`) dönsün.
  meters: z.array(z.object({ rollId: z.string().uuid("Geçersiz top ID"), qty: z.number().finite() })).max(500).optional(),
});

/**
 * @openapi
 * /api/work-orders/{id}/finish-preview:
 *   get:
 *     tags: [WorkOrders]
 *     summary: İş emrini bitir önizlemesi — karar grupları, her top, dokunulmaz toplar (yan etkisiz)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: "{ canCancel, canClose, groups[{ key, place, stationName, rolls[] }], untouched }" }
 *       404: { description: "İş emri bulunamadı" }
 */
workOrderFinishRouter.get(
  "/finish-preview",
  requirePermission("workorder:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await finishService.getFinishPreview(req.params.id as string));
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/work-orders/{id}/finish:
 *   post:
 *     tags: [WorkOrders]
 *     summary: İş emrini bitir (iptal | kapatma) — toplar nerede olursa olsun
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mode, reason, groups]
 *             properties:
 *               mode: { type: string, enum: [CANCEL, CLOSE] }
 *               reason: { type: string, minLength: 3 }
 *               reasonCode: { type: string, nullable: true }
 *               scrapReasonCode: { type: string, nullable: true }
 *               scrapReasonText: { type: string, nullable: true }
 *               groups: { type: array, items: { type: object } }
 *               rolls: { type: array, items: { type: object } }
 *               transferOrderMode: { type: string, enum: [stock, keep] }
 *               meters: { type: array, items: { type: object }, description: "Ölçülmemiş top ham stoğa dönerken metresi" }
 *     responses:
 *       200: { description: İş emri bitirildi }
 *       400: { description: "Geçersiz karar · sebep eksik (REASON_REQUIRED) · karışık sevk kararı (FASON_MIXED_DECISION) · metre eksik (WO_FINISH_METERS_REQUIRED)" }
 *       409: { description: "Toplar değişti (FINISH_SCOPE_CHANGED) · durum uygun değil (WO_FINISH_BLOCKED)" }
 */
workOrderFinishRouter.post(
  "/finish",
  requirePermission("workorder:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = finishBody.parse(req.body ?? {});
      res.json(await finishService.finish(req.params.id as string, body, req.user?.userId));
    } catch (e) {
      next(e);
    }
  },
);
