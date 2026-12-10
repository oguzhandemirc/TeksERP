-- =============================================================================
-- Roll çıkış anı donmuş kalite + en (2026-12-07; Adnan 93997c14'ün bize uyarlaması)
-- =============================================================================
-- NE: `rolls` tablosuna iki NULLABLE kolon — `exitQualityGrade` (TEXT, `qualityGrade` ile aynı
-- tip) ve `exitWidth` (DECIMAL(12,3), `width` ile aynı tip). Top üretimden çıktığı an uygulama
-- kodu bunları BİR KEZ yazar; kalite/en düzeltmesi dokunmaz. Gerekçe: `schema.prisma` Roll.exitQualityGrade.
--
-- EXPAND-ONLY: yalnız ADD COLUMN, varsayılansız + nullable → PG11+'ta metadata-only (tablo yeniden
-- yazılmaz). Index YOK, şema-dışı nesne YOK. VERİ DOLDURMA YOK: eski toplar için elle adım
-- `scripts/backfill_roll_exit_quality.ts` (dry-run varsayılan) — kurulumda KOŞMAZ.
--
-- ELLE SİLİNEN: `--create-only` çıktısındaki iki DEFERRABLE composite FK `DropForeignKey` satırı
-- (`rolls_sackId_shipmentId_consistency_fkey`, `swatches_sackId_shipmentId_consistency_fkey`).
-- IDEMPOTENT: `IF NOT EXISTS`.
-- =============================================================================

ALTER TABLE "rolls"
  ADD COLUMN IF NOT EXISTS "exitQualityGrade" TEXT,
  ADD COLUMN IF NOT EXISTS "exitWidth" DECIMAL(12,3);
