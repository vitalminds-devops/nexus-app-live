-- AlterEnum
-- Nothing else in this migration may use the new value: PostgreSQL can't use an enum value in the transaction that adds it.
ALTER TYPE "MovementType" ADD VALUE 'DELIVERY_REVERSAL';

-- AlterTable
ALTER TABLE "reels" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "serials" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "delivery_reversals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "delivery_reversals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_reversals_delivery_id_key" ON "delivery_reversals"("delivery_id");

-- AddForeignKey
ALTER TABLE "delivery_reversals" ADD CONSTRAINT "delivery_reversals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_reversals" ADD CONSTRAINT "delivery_reversals_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_reversals" ADD CONSTRAINT "delivery_reversals_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_reversals" ADD CONSTRAINT "delivery_reversals_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (0015): the unique keys on serials and reels hold among live rows only, so a reversed
-- (soft-deleted) serial, MAC or reel number can be delivered again. Prisma can't express partial indexes.
DROP INDEX "serials_tenant_id_material_id_serial_no_key";
DROP INDEX "reels_tenant_id_material_id_reel_no_key";
DROP INDEX "serials_tenant_mac_key";
CREATE UNIQUE INDEX "serials_live_serial_no_key" ON "serials"("tenant_id","material_id","serial_no") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "serials_live_mac_key" ON "serials"("tenant_id","mac_address") WHERE "mac_address" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "reels_live_reel_no_key" ON "reels"("tenant_id","material_id","reel_no") WHERE "deleted_at" IS NULL;
