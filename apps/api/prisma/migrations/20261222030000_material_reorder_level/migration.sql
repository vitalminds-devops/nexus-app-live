-- AlterTable
ALTER TABLE "materials" ADD COLUMN     "reorder_level" INTEGER;

-- The Overview lists warehouse stock at or under this level; a negative level has no meaning (0015).
ALTER TABLE "materials" ADD CONSTRAINT "materials_reorder_level_nonneg" CHECK ("reorder_level" IS NULL OR "reorder_level" >= 0);
