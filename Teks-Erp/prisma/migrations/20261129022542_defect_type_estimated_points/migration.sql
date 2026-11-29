-- Makine Karnesi: boyu kaydedilmemiş saha hatasının tahmini 4 puan değeri (yalnız rapor okur).
-- Expand-only: NULL kolon + CHECK; mevcut satır NULL kalır (bugünkü davranış: tahmin yok).

-- AlterTable
ALTER TABLE "defect_types" ADD COLUMN     "estimatedPoints" SMALLINT;

ALTER TABLE "defect_types" ADD CONSTRAINT "defect_types_estimated_points_ck"
  CHECK ("estimatedPoints" IS NULL OR "estimatedPoints" BETWEEN 1 AND 4);
