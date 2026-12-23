-- CreateEnum
CREATE TYPE "AdjustmentKind" AS ENUM ('COUNT', 'SERIAL_WRITE_OFF', 'SERIAL_FOUND', 'REEL_SET');

-- CreateEnum
CREATE TYPE "WriteOffReason" AS ENUM ('LOST', 'DAMAGED', 'OTHER');

-- AlterTable
ALTER TABLE "stock_adjustments" ADD COLUMN     "kind" "AdjustmentKind" NOT NULL DEFAULT 'COUNT',
ADD COLUMN     "reason_code" "WriteOffReason",
ADD COLUMN     "reel_id" UUID,
ADD COLUMN     "serial_id" UUID;

-- CreateIndex
CREATE INDEX "stock_adjustments_serial_id_idx" ON "stock_adjustments"("serial_id");

-- CreateIndex
CREATE INDEX "stock_adjustments_reel_id_idx" ON "stock_adjustments"("reel_id");

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_serial_id_fkey" FOREIGN KEY ("serial_id") REFERENCES "serials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- 0015: each kind carries exactly its own references (hand-added; Prisma cannot express a CHECK).
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_kind_shape" CHECK (
  ("kind" = 'COUNT'            AND "serial_id" IS NULL     AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'SERIAL_WRITE_OFF' AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NOT NULL) OR
  ("kind" = 'SERIAL_FOUND'     AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'REEL_SET'         AND "reel_id" IS NOT NULL   AND "serial_id" IS NULL   AND "reason_code" IS NULL));
