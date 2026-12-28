-- Rollback for 20261222010000_stock_corrections. Prisma has no down migrations.
-- Refuses while any serial or reel correction exists: dropping the columns would lose what it corrected.
-- Run with: prisma db execute --file prisma/migrations/20261222010000_stock_corrections/down.sql

BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "stock_adjustments" WHERE "kind" <> 'COUNT') THEN
    RAISE EXCEPTION 'stock_adjustments has serial or reel corrections; refusing to drop their columns';
  END IF;
END $$;
ALTER TABLE "stock_adjustments" DROP CONSTRAINT "stock_adjustments_kind_shape";
ALTER TABLE "stock_adjustments" DROP CONSTRAINT "stock_adjustments_serial_id_fkey";
ALTER TABLE "stock_adjustments" DROP CONSTRAINT "stock_adjustments_reel_id_fkey";
DROP INDEX "stock_adjustments_serial_id_idx";
DROP INDEX "stock_adjustments_reel_id_idx";
ALTER TABLE "stock_adjustments" DROP COLUMN "kind",
DROP COLUMN "reason_code",
DROP COLUMN "reel_id",
DROP COLUMN "serial_id";
DROP TYPE "AdjustmentKind";
DROP TYPE "WriteOffReason";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222010000_stock_corrections';
COMMIT;
