-- Rollback for 20261222030000_material_reorder_level. Prisma has no down migrations.
-- Drops the reorder levels users have set; nothing else reads the column.
-- Run with: prisma db execute --file prisma/migrations/20261222030000_material_reorder_level/down.sql

BEGIN;
ALTER TABLE "materials" DROP CONSTRAINT "materials_reorder_level_nonneg";
ALTER TABLE "materials" DROP COLUMN "reorder_level";

-- Forget the migration so prisma migrate deploy applies it again.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222030000_material_reorder_level';
COMMIT;
