-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "assigned_to" UUID,
ADD COLUMN     "credit_limit" DECIMAL(12,2),
ADD COLUMN     "payment_terms" TEXT,
ADD COLUMN     "tax_id" TEXT;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written constraint.
ALTER TABLE "customers" ADD CONSTRAINT "customers_credit_limit_non_negative" CHECK ("credit_limit" >= 0);
