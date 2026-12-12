-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "previous_customer_id" UUID,
ADD COLUMN     "previous_job_order_id" UUID;
