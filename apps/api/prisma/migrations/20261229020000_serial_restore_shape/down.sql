-- Rollback for 20261229020000_serial_restore_shape. Refuses while a restore exists: the old CHECK would reject it.
-- Run with: prisma db execute --file prisma/migrations/20261229020000_serial_restore_shape/down.sql
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "stock_adjustments" WHERE "kind" = 'SERIAL_RESTORE') THEN
    RAISE EXCEPTION 'stock_adjustments has serial restores; refusing to restore the old constraint';
  END IF;
END $$;
ALTER TABLE "stock_adjustments" DROP CONSTRAINT "stock_adjustments_kind_shape";
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_kind_shape" CHECK (
  ("kind" = 'COUNT'            AND "serial_id" IS NULL     AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'SERIAL_WRITE_OFF' AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NOT NULL) OR
  ("kind" = 'SERIAL_FOUND'     AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'REEL_SET'         AND "reel_id" IS NOT NULL   AND "serial_id" IS NULL   AND "reason_code" IS NULL));
COMMIT;
