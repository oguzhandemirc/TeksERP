// =============================================================================
// TeksERP - Order Routes (OrderService + BaseController CRUD)
// =============================================================================

import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { BaseController } from "../controllers/base.controller";
import { OrderService } from "../services/order.service";
import { verifyToken } from "../middlewares/auth.middleware";
import { matchesPermission, requirePermission, requireAnyPermission } from "../middlewares/rbac.middleware";
import { assertValidUuid } from "../middlewares/uuid-param.middleware";
import { requireProductionEnabled } from "../middlewares/module.middleware";
import "../types/express-augment";
import { ACTIVE_ORDER_LINK } from "../services/helpers/order-link.helper";
import { LINE_RECIPE_SELECT } from "../services/helpers/line-recipe.helper";
import { LINE_TARGET_VALUES_SELECT } from "../services/helpers/order-line-target-value.helper";
import { listOrderPlan } from "../services/order-plan.service";

// F157: /available query şeması — ham parse yerine Zod (geçersiz uuid/width net 400).
const emptyToUndef = (v: unknown) => (v === "" || v == null ? undefined : v);
const availableQuerySchema = z.object({
  itemId: z.string().uuid("Geçersiz ürün id").optional(),
  colorId: z.string().uuid("Geçersiz renk id").optional(),
  customerId: z.string().uuid("Geçersiz müşteri id").optional(),
  specOfLineId: z.string().uuid("Geçersiz referans kalem id").optional(),
  width: z.preprocess(emptyToUndef, z.coerce.number().positive("En pozitif olmalı").optional()),
  search: z.preprocess(emptyToUndef, z.string().optional()),
  cursor: z.preprocess(emptyToUndef, z.string().optional()),
  limit: z.preprocess(emptyToUndef, z.coerce.number().int().min(1).max(50).optional()),
  withInProduction: z.string().optional().transform((v) => v === "true"),
  withTotal: z.string().optional().transform((v) => v === "true"),
});

export const orderService = new OrderService({
  modelName: "order",
  tableName: "ORDER",
  // Liste araması picker'la (findAvailableForWorkOrder) aynı kapsamda:
  // sipariş no + müşteri adı + kalem kumaş adı / müşteri kumaş adı.
  searchFields: [
    "customer.name",
    "lines.some.item.name",
    "lines.some.customerItemName",
    "lines.some.item.customerAliases.some.alias",
  ],
  // İŞ EMRİ NO ile sipariş arama (2026-08-17 saha talebi). `codeSearchFields`
  // çünkü yol derin (sipariş → kalem → pivot → iş emri) ve terim kod biçiminde
  // değilse (ör. müşteri adı) bu tarama BOŞUNA olurdu.
  // Ölçüm (EXPLAIN ANALYZE, dev DB): PostgreSQL semi-join kuruyor —
  // `Seq Scan on work_orders` TEK KEZ koşuyor (loops=1), sipariş satırı başına
  // değil. Yani maliyet eklenir, çarpılmaz.
  codeSearchFields: ["orderNumber", "lines.some.workOrderLinks.some.workOrder.workOrderNumber"],
  // orderDate (2026-12-07): panelin "Sipariş tarihi" süzgeci listedeki Sipariş Tarihi sütununa bakar.
  dateFields: ["createdAt", "deadline", "orderDate"],
  defaultInclude: {
    customer: true,
    branch: { select: { id: true, name: true, code: true, city: true, district: true } },
    lines: {
      include: {
        item: {
          include: {
            allowedProperties: { include: { property: true } },
          },
        },
        color: true,
        requiredProperties: { include: { property: true } },
        // SY-K1k: satırın varyantı + hedef değerleri (NULL/boş = bugünkü satır).
        recipe: LINE_RECIPE_SELECT,
        targetValues: LINE_TARGET_VALUES_SELECT,
        // Frontend "Kalemler düzenlenebilir mi?" kararı için: kalem bir WO'ya
        // bağlıysa kilit. CANCELLED WO bağı sayılmaz (frontend status'e bakar).
        // Ayrıca sipariş listesi "İş Emri" rollup rozeti + detay panelindeki
        // "Bağlı İş Emirleri" listesi bu bağdan türer → id + workOrderNumber lazım.
        workOrderLinks: {
          where: ACTIVE_ORDER_LINK,
          select: {
            workOrderId: true,
            workOrder: { select: { id: true, workOrderNumber: true, status: true } },
          },
        },
      },
    },
  },
  nestedCreateFields: ["lines"],
  // İlişki/aggregate sıralama: Müşteri (customer.name), Şube (branch.name),
  // Kalem (lines _count). Bu anahtarlarda findAllCursor offset-cursor'a düşer.
  relationSortMap: {
    customer: (o) => ({ customer: { name: o } }),
    branch: (o) => ({ branch: { name: o } }),
    lineCount: (o) => ({ lines: { _count: o } }),
  },
});

const controller = new BaseController(orderService);
const router = Router();

const reasonSchema = z.object({
  reason: z.string().min(1, "Sebep gerekli").max(500),
});

/**
 * @openapi
 * /api/orders/{id}/manual-close:
 *   post:
 *     tags: [Orders]
 *     summary: Siparişi manuel tamamla (planlamacı)
 *     description: |
 *       Tölerans dışında eksik metraj, müşteri kabulü vb. durumlarda planlamacı
 *       siparişi manuel kapatır. APPROVED veya PARTIAL_SHIPPED durumdaki
 *       siparişler için. Sebep zorunlu.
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
 *             required: [reason]
 *             properties:
 *               reason: { type: string, maxLength: 500 }
 *     responses:
 *       200: { description: Sipariş tamamlandı }
 *       400: { description: Onaysız/iptal/zaten tamamlanmış sipariş }
 */
router.post(
  "/:id/manual-close",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reason } = reasonSchema.parse(req.body);
      const result = await orderService.manualComplete(
        assertValidUuid(req.params.id),
        reason,
        req.user?.userId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}/reopen:
 *   post:
 *     tags: [Orders]
 *     summary: Manuel kapatılmış siparişi yeniden aç
 *     description: |
 *       Sadece manualClosedById dolu siparişler için. Status PARTIAL_SHIPPED
 *       (sevk varsa) veya APPROVED'a döner.
 *     security: [{ bearerAuth: [] }]
 */
router.post(
  "/:id/reopen",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reason } = reasonSchema.parse(req.body);
      const result = await orderService.reopen(
        assertValidUuid(req.params.id),
        reason,
        req.user?.userId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}/cancel-preview:
 *   get:
 *     tags: [Orders]
 *     summary: Sipariş iptal preview — etkilenecek WO listesi
 *     description: |
 *       Operatöre detaylı onay göstermek için çağrılır. Her etkilenecek WO için
 *       statü, üretilen rulo sayısı, diğer bağlı sipariş sayısı ve izinli
 *       aksiyonları (UNLINK_ONLY / CONVERT_TO_STOCK / CANCEL_WO) döner.
 *       `previewToken`: belirlenimli özet (sır değil) — iptal gövdesine `expectedPreviewToken` olarak geri yollanır.
 *     security: [{ bearerAuth: [] }]
 */
router.get(
  "/:id/cancel-preview",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await orderService.getCancelPreview(assertValidUuid(req.params.id));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}/shipments:
 *   get:
 *     tags: [Orders]
 *     summary: Siparişin sevkiyat drill-down'ı (hangi sevkiyatlarla sevk edildi)
 *     description: >
 *       Çuval sevkiyatı (DISPATCHED + PLANNED, CANCELLED hariç) ve fason direkt sevkleri
 *       birleştirir. dispatchedTotal = order.shippedQty ile mutabık. Bilgilendirici.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: "{ dispatchedTotal, plannedTotal, shipments[] }" }
 */
router.get(
  "/:id/shipments",
  verifyToken,
  // Sipariş detayından (satış kullanıcısı) çağrılır → order:read ŞART; sevk verisi
  // gösterdiği için shipping izinleri de kabul (lojistik kullanıcısı da erişsin).
  requireAnyPermission("order:read", "shipping:read", "shipping:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await orderService.getOrderShipments(assertValidUuid(req.params.id));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}/cancel:
 *   post:
 *     tags: [Orders]
 *     summary: Sipariş iptal et (per-WO aksiyonlu)
 *     description: |
 *       Operatör preview'ı görüp her WO için aksiyon seçtikten sonra çağrılır.
 *       `workOrderActions` boş gelirse default davranış uygulanır (PLANNED →
 *       UNLINK_ONLY, IN_PROGRESS+ tek-sipariş → CONVERT_TO_STOCK, çoklu →
 *       UNLINK_ONLY).
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               workOrderActions:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [workOrderId, action]
 *                   properties:
 *                     workOrderId: { type: string, format: uuid }
 *                     action: { type: string, enum: [UNLINK_ONLY, CONVERT_TO_STOCK, CANCEL_WO] }
 *               reasonCode:
 *                 type: string
 *                 description: Katalogdan iptal sebebi kodu (opsiyonel). Geçersizse 400.
 *               reasonText:
 *                 type: string
 *                 description: Görünen/serbest sebep metni (opsiyonel). Kodu sunucu türetir.
 *               expectedPreviewToken:
 *                 type: string
 *                 description: "Opsiyonel — cancel-preview yanıtındaki previewToken. Sipariş içeriği, etkilenen iş emirleri/durumları ya da aktif sevkiyatlar arada değiştiyse 409 CANCEL_PREVIEW_STALE ve hiçbir şey uygulanmaz. Gönderilmezse davranış değişmez."
 */
const cancelBodySchema = z.object({
  workOrderActions: z
    .array(
      z.object({
        workOrderId: z.string().uuid(),
        action: z.enum(["UNLINK_ONLY", "CONVERT_TO_STOCK", "CANCEL_WO"]),
      })
    )
    .optional()
    .default([]),
  /**
   * İPTAL SEBEBİ (2026-08-26) — İSTEĞE BAĞLI.
   *
   * Zorunlu YAPILMADI: iptal zaten yıkıcı bir işlem ve önünde WO kararı olan
   * bir onay ekranı var; sebebi de zorunlu kılmak operatörü "Diğer" seçmeye
   * iter ve rapor kalitesini yükseltmez, DÜŞÜRÜR (top iptalindeki aynı karar).
   *
   * `reasonCode` katalogdan gelen kod, `reasonText` görünen/serbest metin.
   * İkisinin uzlaştırılması SUNUCUDA (`resolveReasonCode`): açık kod katalogda
   * doğrulanır, yoksa metinden türetilir, serbest metinde NULL kalır.
   */
  reasonCode: z.string().max(64).nullish(),
  reasonText: z.string().max(1000).nullish(),
  /** V4c: önizlemedeki `previewToken` — tutmazsa 409 CANCEL_PREVIEW_STALE, hiçbir şey uygulanmaz; yoksa bugünkü davranış. */
  expectedPreviewToken: z.string().max(64).nullish(),
});
router.post(
  "/:id/cancel",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { workOrderActions, reasonCode, reasonText, expectedPreviewToken } = cancelBodySchema.parse(req.body ?? {});
      const result = await orderService.cancelWithActions(
        assertValidUuid(req.params.id),
        workOrderActions,
        req.user?.userId,
        { reasonCode, reasonText, expectedPreviewToken }
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /api/orders:
 *   get:
 *     tags: [Orders]
 *     summary: Sipariş listesi
 *     description: Tüm siparişleri müşteri ve sipariş kalemleri ile listeler.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *         description: Sipariş numarası ile arama
 *       - in: query
 *         name: filter[status]
 *         schema: { type: string, enum: [PENDING, APPROVED, PARTIAL_SHIPPED, COMPLETED, CANCELLED] }
 *       - in: query
 *         name: filter[customerId]
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: filter[nerede]
 *         schema: { type: string }
 *         description: "CSV: BEKLEYEN, FASONDA, SEVKE_HAZIR, KISMEN, GECIKEN (tanınmayan → 400; FASONDA/SEVKE_HAZIR üretim kapalıyken 403)"
 *       - in: query
 *         name: filter[fasonFirmaId]
 *         schema: { type: string }
 *         description: Fason firma id CSV — firmada açık sevkle fasonda top taşıyan siparişler
 *       - in: query
 *         name: filter[fasondaGunden]
 *         schema: { type: integer, minimum: 0 }
 *         description: Fasonda X fabrika gününden uzun (en eski açık gönderim)
 *     responses:
 *       200:
 *         description: Sayfalanmış sipariş listesi; her satırda `nerede` (üretim kapalıyken null)
 */
// Mobil "Sipariş" ekranının listesi de bu ucu kullanır (`?mode=cursor`).
// `mobile:siparis` OKUMAYA açıktır: sipariş açan kişi açtığını göremezse ekran
// yarım kalır ("kaydettim ama nerede?"). YAZMA sınırı değişmedi — PATCH/DELETE/
// iptal/manuel-kapatma hâlâ `order:write` ister (bekçi: test_mobile_order_permission).
router.get("/", verifyToken, requireAnyPermission("order:read", "mobile:siparis"), controller.findAll);

/**
 * @openapi
 * /api/orders/stats:
 *   get:
 *     tags: [Orders]
 *     summary: Sipariş listesi özet şeridi (adet + metraj + termin)
 *     description: |
 *       Listeyle AYNI filtreleri kabul eder (filter[], search, dateField/dateFrom/dateTo)
 *       ve aynı where ifadesini kullanır — üstteki özet ile alttaki tablo sapamaz.
 *
 *       Kapsam ayrımı bilinçlidir: ADET alanları listenin birebir aynasıdır
 *       (iptaller panel varsayılanında gizli olduğu için İPTAL kovası yalnız
 *       "İptalleri göster" açıkken dolar), METRAJ alanları ise iptalleri her
 *       zaman dışlar.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: filter[status]
 *         schema: { type: string }
 *       - in: query
 *         name: filter[customerId]
 *         schema: { type: string }
 *       - in: query
 *         name: filter[woState]
 *         schema: { type: string }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Özet sayaçları
 */
/**
 * @openapi
 * /api/orders/plan-lines:
 *   get:
 *     tags: [Orders]
 *     summary: Üretim planı — sipariş satırları + türetilen renk (SY-K2)
 *     description: |
 *       Satır başına plan kolonları ve `orderLineProductionState` rengi (WHITE · YELLOW · GREEN · RED).
 *       Liste + cursor + özet aynı süzgeçten; renk süzgeci sunucuda. Tanınmayan renk/durum 400.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: state, schema: { type: string }, description: "CSV: WHITE,YELLOW,GREEN,RED" }
 *       - { in: query, name: status, schema: { type: string }, description: "CSV sipariş durumu; boş = açık siparişler" }
 *       - { in: query, name: customerId, schema: { type: string } }
 *       - { in: query, name: itemId, schema: { type: string } }
 *       - { in: query, name: cursor, schema: { type: string } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: "{ items, nextCursor, summary }" }
 */
router.get("/plan-lines", verifyToken, requirePermission("order:read"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await listOrderPlan(req.query));
  } catch (e) {
    next(e);
  }
});

// İzin liste ucuyla AYNI: şeridi göremeyen ama listeyi görebilen bir kullanıcı
// olmamalı (kart/route hizası dersi — görünen yüzey ile veri yüzeyi ayrışmasın).
router.get(
  "/stats",
  verifyToken,
  requireAnyPermission("order:read", "mobile:siparis"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await orderService.getOrderStats(req);
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/orders/wo-picker:
 *   get:
 *     tags: [Orders]
 *     summary: İş emri picker'ı için müsait sipariş kalemleri
 *     description: |
 *       Aktif WO'ya (PLANNED/IN_PROGRESS/COMPLETED) bağlı kalemler
 *       hem `lines`'tan çıkarılır hem de hiç müsait satırı kalmayan sipariş
 *       tamamen düşer. CANCELLED WO blok değildir. `excludeWorkOrderId`
 *       verilirse o WO'nun kendi bağları "bağ değil gibi" sayılır
 *       (edit modu).
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: excludeWorkOrderId
 *         schema: { type: string, format: uuid }
 *         description: Düzenleme modunda mevcut WO'nun kendi bağlarını yoksay
 *       - in: query
 *         name: filter[status]
 *         schema: { type: string }
 *       - in: query
 *         name: filter[customerId]
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Müsait kalemleri olan siparişler }
 */
router.get(
  "/wo-picker",
  verifyToken,
  // O10 fix (frontend incelemesi): WO formunun sipariş picker'ı — kardeşi
  // /order-lines/coverage gibi WO izinleriyle de erişilebilir olmalı; yalnız
  // order:read istemek workorder:write'lı planlamacının formunu kilitliyordu.
  requireAnyPermission("order:read", "workorder:read", "workorder:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await orderService.findAvailableForWorkOrder(req);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * @openapi
 * /api/orders/order-lines/available:
 *   get:
 *     tags: [Orders]
 *     summary: Özelliğe uyan açık sipariş kalemleri (Açık>0)
 *     description: itemId zorunlu; colorId/width opsiyonel. Tambur yeniden-kes / paket picker'ı.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: itemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: colorId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: width
 *         schema: { type: number }
 *     responses:
 *       200: { description: Açık sipariş kalemleri }
 */
router.get(
  "/order-lines/available",
  verifyToken,
  requireAnyPermission(
    "order:read",
    "quality:write",
    // 2026-08-19: Tambur "Sipariş Bağla" modalının "Tüm siparişler" sekmesi —
    // tabletteki süpervizörün JWT'sinde order:read olmayabilir.
    "workorder:write",
    "mobile:tambur",
    "mobile:tarti-paket",
    "mobile:hizli-is-emri",
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // itemId opsiyonel: legacy modda (limit yok) servis zorunlu kılar; cursor
      // modda (limit var) "sipariş-önce" aramalı liste için boş bırakılabilir.
      const q = availableQuerySchema.parse(req.query);
      const result = await orderService.findAvailableOrderLines({
        itemId: q.itemId,
        colorId: q.colorId,
        customerId: q.customerId,
        specOfLineId: q.specOfLineId,
        width: q.width,
        withInProduction: q.withInProduction,
        search: q.search,
        cursor: q.cursor,
        limit: q.limit,
        withTotal: q.withTotal,
      });
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * @openapi
 * /api/orders/order-lines/coverage:
 *   post:
 *     tags: [Orders]
 *     summary: Seçili sipariş kalemleri için üretim kapsama paneli (net açık)
 *     description: >
 *       Her kalem için istenen − sevk − WO-rezerve − serbest depo − ham stok = net açık.
 *       Serbest stok rezerve edilmez (anlık fotoğraf). excludeWorkOrderId düzenleme modunda
 *       WO'nun kendi tahsisini saymaz. WO oluşturma ekranını besler.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [lineIds]
 *             properties:
 *               lineIds:            { type: array, items: { type: string, format: uuid } }
 *               excludeWorkOrderId: { type: string, format: uuid }
 *     responses:
 *       200: { description: "Kalem başına kapsama (requested/shipped/reserved/freeWarehouse/freeStock/netGap)" }
 */
router.post(
  "/order-lines/coverage",
  verifyToken,
  requireAnyPermission("order:read", "workorder:read", "workorder:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        lineIds: z.array(z.string().uuid("Geçersiz kalem ID")).max(100),
        excludeWorkOrderId: z.string().uuid("Geçersiz WO ID").optional(),
      });
      const body = schema.parse(req.body);
      const result = await orderService.getCoverageForLines(body);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * @openapi
 * /api/orders/spec-availability:
 *   get:
 *     tags: [Orders]
 *     summary: Spec (kumaş+renk+en) anlık müsaitlik — sipariş giriş formu ipucu
 *     description: >
 *       itemId zorunlu; colorId/width opsiyonel. Depoda serbest (WAREHOUSE, renk+en
 *       birebir) / Üretimde (canlı WO in-flight) / Ham (STOCK, renk-joker + en-agnostik)
 *       metrajlarını döner. ANLIK FOTOĞRAF — rezervasyon değildir.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: itemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: colorId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: width
 *         schema: { type: number }
 *     responses:
 *       200: { description: "{ freeWarehouse, inProduction, freeStock } (metre)" }
 */
router.get(
  "/spec-availability",
  verifyToken,
  // Sipariş formundan (satış kullanıcısı) çağrılır → order:read ŞART. Planlamacı
  // da erişebilsin diye workorder:read eklenir; yalnız workorder:read satışçıya 403.
  // `mobile:siparis`: telefondaki sipariş formu da aynı ipucunu gösterir.
  requireAnyPermission("order:read", "order:write", "workorder:read", "mobile:siparis"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        itemId: z.string().uuid("Geçersiz ürün id"),
        colorId: z.string().uuid("Geçersiz renk id").optional(),
        width: z.preprocess(emptyToUndef, z.coerce.number().positive("En pozitif olmalı").optional()),
      });
      const q = schema.parse(req.query);
      const result = await orderService.getSpecAvailability(q);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}/where:
 *   get:
 *     tags: [Orders]
 *     summary: Sipariş "Nerede?" ayrıntısı (yan panel)
 *     description: |
 *       Bağlı her aktif iş emri için kart — rota adımları (atlananlar hariç) ve ilerleme
 *       (GECTI · BURADA · SIRADA), aşama başına top + metre, fasondaki firma + gün, hazır/giden
 *       toplar, son hareket. Top↔sipariş bağı yok: yer bilgisi iş emri düzeyindedir. Sabit sorgu.
 *       Üretim modülü kapalıysa 403 MODULE_DISABLED.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: "{ orderId, nerede, isEmirleri[] }" }
 *       403: { description: Üretim modülü kapalı }
 *       404: { description: Sipariş bulunamadı }
 */
router.get(
  "/:id/where",
  verifyToken,
  requirePermission("order:read"),
  requireProductionEnabled,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await orderService.getOrderWhereDetail(assertValidUuid(req.params.id, "id")));
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/orders/{id}:
 *   get:
 *     tags: [Orders]
 *     summary: Sipariş detayı
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Sipariş detayı (müşteri ve kalemler dahil)
 *       404:
 *         description: Sipariş bulunamadı
 */
/**
 * İnce handler: çağıranın `customer-alias:read` izni servise geçer — izinsiz
 * kullanıcıya ana veri renk adı taşınmaz (MUSTERI-KUMAS-RENK-ADI §12.4 #12).
 * Dışa açık: bekçi izin dalını sunucusuz ölçer.
 */
export async function orderDetailHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = assertValidUuid(req.params.id, "id");
    const result = await orderService.findById(id, {
      canReadCustomerAliases: matchesPermission(req.user?.permissions ?? [], "customer-alias:read"),
    });
    res.status(result.success ? 200 : 404).json(result);
  } catch (e) {
    next(e);
  }
}
router.get("/:id", verifyToken, requirePermission("order:read"), orderDetailHandler);

/**
 * @openapi
 * /api/orders:
 *   post:
 *     tags: [Orders]
 *     summary: Yeni sipariş oluştur
 *     description: Sipariş numarası otomatik üretilir (SIP+GGAAYY+NNNN (örn SIP1207260001) formatında).
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [customerId]
 *             properties:
 *               customerId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               clientToken: { type: string, format: uuid, description: "İdempotency anahtarı — form-oturumu başına üretilir; aynı token'la tekrar gönderim mevcut siparişi cached döner (409 CLIENT_TOKEN_COLLISION: aynı token farklı payload)" }
 *               currency: { type: string, enum: [TRY, USD, EUR, GBP], default: "TRY" }
 *               totalAmount:
 *                 type: number
 *                 description: |
 *                   Boş bırakılırsa lines'tan otomatik hesaplanır
 *                   (sum(quantity × unitPrice)). Manuel verirseniz override
 *                   olur (KDV/indirim/navlun gibi durumlar için).
 *               deadline: { type: string, format: date-time }
 *               lines:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     itemId: { type: string, format: uuid }
 *                     colorId: { type: string, format: uuid, nullable: true }
 *                     quantity: { type: number }
 *                     unit: { type: string, enum: [MT, KG, ADET], description: "Satır birimi — boş bırakılırsa kalem kartından kopyalanır; enum dışı 400" }
 *                     unitPrice: { type: number, nullable: true, description: "Opsiyonel — fiyatsız sipariş için boş bırakılabilir" }
 *                     width: { type: number, nullable: true }
 *                     customerItemName: { type: string, nullable: true }
 *                     customerColorName: { type: string, nullable: true }
 *                     tolerancePct: { type: string, nullable: true, description: "Satır sevk toleransı % (0..50; sayı ya da noktalı metin; null temizler). Siparişin tamamlanma toleransına eklenir." }
 *     responses:
 *       201:
 *         description: |
 *           Sipariş oluşturuldu. İş kabulü risk kapısı (finance.riskLimitBlock.intake) KAPALIYKEN cari risk limitini aşıyorsa
 *           `warnings[]` Türkçe uyarı taşır; tutar/bakiye yalnız `finance:read` izninde (aksi halde yalnız "limit aşıldı").
 *           Kapı açıkken aşım 409 RISK_LIMIT_EXCEEDED (değişmedi).
 *       400:
 *         description: Geçersiz para birimi veya validasyon hatası
 */
// Mobil "Yeni Sipariş" ekranı da bu ucu kullanır. `mobile:siparis` YALNIZ buraya
// (yaratma) eklenir — iptal / manuel-kapatma / PATCH / DELETE hâlâ `order:write`
// ister, yoksa saha kullanıcısına sipariş silme yetkisi de vermiş olurduk.
// K3: risk limiti uyarısındaki tutar/bakiye yalnız bakiye görme izniyle (`finance:read`); diğerine yalnız "limit aşıldı".
router.post("/", verifyToken, requireAnyPermission("order:write", "mobile:siparis"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(201).json(await orderService.create(req.body, req.user?.userId, { canSeeRiskAmounts: matchesPermission(req.user?.permissions ?? [], "finance:read") }));
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/orders/quick-from-rolls:
 *   post:
 *     tags: [Orders]
 *     summary: Saha #11 — ham/stok toplardan hızlı sipariş (okut→müşteri→otomatik satır)
 *     description: |
 *       Okutulan topları spec (ürün+renk+en) bazında gruplayıp sipariş satırlarına
 *       çevirir, siparişi APPROVED açar ve STOK topları sevke hazır (WAREHOUSE) alır.
 *       Toplar siparişe BAĞLANMAZ (gevşek model — karşılanma spec-toplam üzerinden).
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [customerId, rollIds, clientToken]
 *             properties:
 *               customerId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               rollIds: { type: array, items: { type: string, format: uuid } }
 *               clientToken: { type: string, format: uuid, description: "İdempotency anahtarı — timeout-replay'de mükerrer sipariş önlenir (toplar WAREHOUSE olduğundan claim tek başına korumaz)" }
 *     responses:
 *       201: { description: Hızlı sipariş açıldı }
 *       409: { description: Top uygun değil (sevkiyatta/iş emrinde/yanlış statü) }
 */
router.post(
  "/quick-from-rolls",
  verifyToken,
  requireAnyPermission("order:write", "mobile:hizli-is-emri", "mobile:tarti-paket"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        customerId: z.string().uuid("Geçersiz müşteri ID"),
        branchId: z.string().uuid("Geçersiz şube ID").optional().nullable(),
        rollIds: z.array(z.string().uuid("Geçersiz top ID")).min(1, "En az bir top okutulmalı").max(500),
        // İdempotency anahtarı — mobil form-oturumu başına üretir; timeout-replay
        // aynı token'la gelir → create cached siparişi döner (mükerrer önlenir).
        // ZORUNLU (A3, 2026-07-31): tümü-WAREHOUSE top yolunda STOCK-claim bloğu
        // atlanır ve TEK koruma bu token'dır — token'sız replay birebir aynı satırlı
        // ikinci siparişi açardı. Tek çağıran mobil (HizliSiparisScreen) zaten gönderiyor;
        // Electron'da çağıran yok (grep 2026-07-31).
        clientToken: z.string().uuid("Geçersiz istemci anahtarı"),
      });
      const body = schema.parse(req.body);
      const result = await orderService.quickOrderFromRolls(body, req.user?.userId);
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * @openapi
 * /api/orders/{id}:
 *   patch:
 *     tags: [Orders]
 *     summary: Sipariş güncelle (header + kalemler)
 *     description: |
 *       APPROVED/PENDING durumunda header alanları (customerId, branchId, currency,
 *       totalAmount, deadline, orderDate) + kalemler (lines) güncellenebilir: id
 *       eşleşene update, yeniye create, çıkarılana delete (diff). Aktif (CANCELLED-dışı)
 *       iş emri bağı varsa kalemler kilit (409); customer/branch değişimi
 *       IN_PROGRESS/COMPLETED WO bağında kilit. PARTIAL_SHIPPED'de yalnız
 *       deadline. COMPLETED/CANCELLED kilitli. currency ISO 4217 kataloğuna, deadline
 *       >= orderDate kuralına göre doğrulanır.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               customerId:  { type: string, format: uuid }
 *               branchId:    { type: string, format: uuid, nullable: true }
 *               currency:    { type: string, enum: [TRY, USD, EUR, GBP] }
 *               totalAmount: { type: number, nullable: true }
 *               deadline:    { type: string, format: date-time, nullable: true }
 *               expectedUpdatedAt: { type: string, format: date-time, description: "İsteğe bağlı bayat veri koruması — detay yanıtındaki `contentUpdatedAt` (başlık + kalemlerin en büyük updatedAt'i) aynen geri yollanır; kayıt arada değiştiyse 409 STALE_RECORD. Gönderilmezse davranış değişmez; DB'ye yazılmaz." }
 *     responses:
 *       200: { description: "Güncellendi (yanıtta yeni `contentUpdatedAt`). Müşteri başka cariye taşındıysa ve iş kabulü risk kapısı kapalıyken yeni cari limiti aşıyorsa `warnings[]` Türkçe uyarı (tutar yalnız `finance:read`); kapı açıkken 409 RISK_LIMIT_EXCEEDED." }
 *       409: { description: "Tamamlanmış veya aktif WO bağı nedeniyle kilit · STALE_RECORD (expectedUpdatedAt tutmadı)" }
 */
// K3 (Seyitoğlu L4): müşteri değişiminde risk uyarısının tutarı yalnız `finance:read` ile (POST / ile aynı kural).
router.patch("/:id", verifyToken, requirePermission("order:write"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(200).json(await orderService.update(assertValidUuid(req.params.id as string, "id"), req.body, req.user?.userId, { canSeeRiskAmounts: matchesPermission(req.user?.permissions ?? [], "finance:read") }));
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/orders/{id}/lines/{lineId}/color:
 *   patch:
 *     tags: [Orders]
 *     summary: Sipariş kaleminin rengini değiştir (sebep zorunlu, iş emri bağlıyken de)
 *     description: >
 *       "Rengi Değiştir → siparişi de düzelt" dar kapısı (2026-08-21). Genel PATCH
 *       iş emri bağlı siparişin kalemlerini kilitler; bu uç yalnız RENK alanını
 *       sebep + audit iziyle değiştirir. Kumaş/metraj/en değişmez. İptal/tamamlanmış
 *       siparişte 409.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [colorId, reason]
 *             properties:
 *               colorId: { type: string, format: uuid, nullable: true }
 *               reason:  { type: string, minLength: 3 }
 *     responses:
 *       200: { description: "{ lineId, previousColorId, colorId }" }
 *       400: { description: Sebep eksik / renk pasif / müşteriye atanamaz / izinli listede değil }
 *       409: { description: Sipariş iptal/tamamlanmış ya da kalem bu sırada değişti }
 */
/**
 * @openapi
 * /api/orders/{id}/lines/{lineId}/cancel-preview:
 *   get:
 *     tags: [Orders]
 *     summary: Kalem iptali önizlemesi — ne olacağının somut listesi
 *     description: |
 *       Etkilenecek iş emirlerini tek tek, koparılacak bağları ve bu kalem son
 *       aktif kalemse siparişin düşeceği statüyü döner. Engel varsa
 *       `canCancel:false` ve `blockers[]` ile sebebi yazılı gelir.
 *       `previewToken`: belirlenimli özet (sır değil) — iptal gövdesine `expectedPreviewToken` olarak geri yollanır.
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Önizleme }
 *       404: { description: Kalem bulunamadı }
 */
router.get(
  "/:id/lines/:lineId/cancel-preview",
  verifyToken,
  requirePermission("order:read"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await orderService.getLineCancelPreview(
        assertValidUuid(req.params.id),
        assertValidUuid(req.params.lineId),
      );
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/orders/{id}/lines/{lineId}/cancel:
 *   post:
 *     tags: [Orders]
 *     summary: Sipariş kalemini iptal et (SOFT)
 *     description: |
 *       Kalem SİLİNMEZ — listede "iptal" işaretli ve salt-okunur kalır; sevk
 *       edilmiş metrajı defterde durmaya devam eder ("kalanı iptal").
 *
 *       İş emri bağları OTOMATİK kopar; bir iş emrinin son bağıysa o iş emri
 *       stok üretimine döner ("tip = bağın aynası"). Tek sert engel: hedef
 *       kumaşı tanımlı olmayan iş emri stok üretimine dönemez.
 *
 *       Son aktif kalem iptal edilirse sipariş, sevk varsa COMPLETED, yoksa
 *       CANCELLED olur (kural `recomputeOrderStatusTx`'ta).
 *
 *       Sebep İSTEĞE BAĞLIDIR ve `ReasonPresetKind.ORDER_CANCEL` kataloğundan
 *       gelir; kodu sunucu türetir.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reasonCode: { type: string }
 *               reasonText: { type: string }
 *               expectedPreviewToken:
 *                 type: string
 *                 description: "Opsiyonel — kalem cancel-preview yanıtındaki previewToken. Sipariş içeriği ya da kalemin iş emri bağları arada değiştiyse 409 CANCEL_PREVIEW_STALE ve hiçbir şey uygulanmaz. Gönderilmezse davranış değişmez."
 *     responses:
 *       200: { description: Kalem iptal edildi, güncel sipariş döner }
 *       400: { description: Engel var (önizlemedeki blockers) }
 *       409: { description: "Kalem bu sırada iptal edildi · CANCEL_PREVIEW_STALE (expectedPreviewToken tutmadı)" }
 */
router.post(
  "/:id/lines/:lineId/cancel",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        reasonCode: z.string().max(64).nullish(),
        reasonText: z.string().max(1000).nullish(),
        expectedPreviewToken: z.string().max(64).nullish(),
      });
      const body = schema.parse(req.body ?? {});
      const result = await orderService.cancelOrderLine(
        assertValidUuid(req.params.id),
        assertValidUuid(req.params.lineId),
        req.user?.userId,
        { reasonCode: body.reasonCode, reasonText: body.reasonText, expectedPreviewToken: body.expectedPreviewToken },
      );
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.patch(
  "/:id/lines/:lineId/color",
  verifyToken,
  requirePermission("order:write"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        colorId: z.string().uuid("Geçersiz renk ID").nullable(),
        reason: z.string().trim().min(3, "Sebep yazmalısınız").max(500),
      });
      const body = schema.parse(req.body);
      const result = await orderService.changeLineColor(
        req.params.id as string,
        req.params.lineId as string,
        body.colorId,
        body.reason,
        req.user?.userId,
      );
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/orders/{id}:
 *   delete:
 *     tags: [Orders]
 *     summary: Sipariş iptal et (soft delete)
 *     description: Siparişin durumunu CANCELLED olarak günceller.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: İptal edildi
 */
router.delete("/:id", verifyToken, requirePermission("order:write"), controller.remove);

/**
 * @openapi
 * /api/orders/{id}/permanent:
 *   delete:
 *     tags: [Orders]
 *     summary: Siparişi kalıcı olarak sil
 *     description: Sipariş ve tüm kalemleri veritabanından kalıcı olarak silinir.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Kalıcı olarak silindi
 *       404:
 *         description: Sipariş bulunamadı
 */
router.delete("/:id/permanent", verifyToken, requirePermission("order:write"), controller.hardRemove);

export default router;
