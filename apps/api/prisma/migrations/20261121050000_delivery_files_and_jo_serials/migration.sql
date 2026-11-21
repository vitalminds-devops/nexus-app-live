-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'DELIVERY_DOCUMENT';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'DELIVERY';

-- AlterTable
ALTER TABLE "job_orders" ADD COLUMN     "bundle_box_serial_id" UUID,
ADD COLUMN     "modem_serial_id" UUID;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_modem_serial_id_fkey" FOREIGN KEY ("modem_serial_id") REFERENCES "serials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_bundle_box_serial_id_fkey" FOREIGN KEY ("bundle_box_serial_id") REFERENCES "serials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

