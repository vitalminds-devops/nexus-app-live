-- 0015: a restore carries a serial and nothing else (hand-added; Prisma cannot express a CHECK).
ALTER TABLE "stock_adjustments" DROP CONSTRAINT "stock_adjustments_kind_shape";
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_kind_shape" CHECK (
  ("kind" = 'COUNT'            AND "serial_id" IS NULL     AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'SERIAL_WRITE_OFF' AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NOT NULL) OR
  ("kind" = 'SERIAL_FOUND'     AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'REEL_SET'         AND "reel_id" IS NOT NULL   AND "serial_id" IS NULL   AND "reason_code" IS NULL) OR
  ("kind" = 'SERIAL_RESTORE'   AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NULL));
