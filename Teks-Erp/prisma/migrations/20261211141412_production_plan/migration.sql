-- Ana iş emri (ProductionPlan, 2026-12-11): üst katman tablo + alt belgelerde nullable planId FK + Y3
-- work_orders.weavingOrderId. Yalnız EKLEME (expand); mevcut satır NULL kalır = bugünkü davranış, backfill yok.
-- DropForeignKey satırları (DEFERRABLE çuval FK'ları) Prisma'nın sahte farkıdır — silindi.

-- AlterTable
ALTER TABLE "warp_beams" ADD COLUMN     "planId" UUID;

-- AlterTable
ALTER TABLE "weaving_orders" ADD COLUMN     "planId" UUID;

-- AlterTable
ALTER TABLE "work_orders" ADD COLUMN     "planId" UUID,
ADD COLUMN     "weavingOrderId" UUID;

-- CreateTable
CREATE TABLE "production_plans" (
    "id" UUID NOT NULL,
    "planNumber" VARCHAR(32) NOT NULL,
    "clientToken" UUID,
    "notes" TEXT,
    "cancelledAt" TIMESTAMPTZ,
    "cancelledById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "production_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "production_plans_planNumber_key" ON "production_plans"("planNumber");

-- CreateIndex
CREATE UNIQUE INDEX "production_plans_clientToken_key" ON "production_plans"("clientToken");

-- CreateIndex
CREATE INDEX "production_plans_createdAt_id_idx" ON "production_plans"("createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "warp_beams_planId_idx" ON "warp_beams"("planId");

-- CreateIndex
CREATE INDEX "weaving_orders_planId_idx" ON "weaving_orders"("planId");

-- CreateIndex
CREATE INDEX "work_orders_planId_idx" ON "work_orders"("planId");

-- CreateIndex
CREATE INDEX "work_orders_weavingOrderId_idx" ON "work_orders"("weavingOrderId");

-- AddForeignKey
ALTER TABLE "warp_beams" ADD CONSTRAINT "warp_beams_planId_fkey" FOREIGN KEY ("planId") REFERENCES "production_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weaving_orders" ADD CONSTRAINT "weaving_orders_planId_fkey" FOREIGN KEY ("planId") REFERENCES "production_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plans" ADD CONSTRAINT "production_plans_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plans" ADD CONSTRAINT "production_plans_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plans" ADD CONSTRAINT "production_plans_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_planId_fkey" FOREIGN KEY ("planId") REFERENCES "production_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_weavingOrderId_fkey" FOREIGN KEY ("weavingOrderId") REFERENCES "weaving_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
