-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'COLLECTION_EVIDENCE';
ALTER TYPE "FileKind" ADD VALUE 'IBAS_EXPORT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileOwnerType" ADD VALUE 'DAILY_COLLECTION';
ALTER TYPE "FileOwnerType" ADD VALUE 'IBAS_IMPORT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LogOptionKind" ADD VALUE 'PAYMENT_TYPE';
ALTER TYPE "LogOptionKind" ADD VALUE 'BANK';
ALTER TYPE "LogOptionKind" ADD VALUE 'IBAS_CODE';

-- AlterTable
ALTER TABLE "log_options" ADD COLUMN     "requires_bank" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "collected_at" TIMESTAMPTZ(3) NOT NULL,
    "or_number" CITEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "net_amount" DECIMAL(12,2) NOT NULL,
    "ewt_rate" INTEGER,
    "payment_type_id" UUID NOT NULL,
    "bank_id" UUID,
    "ibas_code_id" UUID,
    "collector_id" UUID NOT NULL,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ibas_imports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "collected_on" DATE NOT NULL,
    "row_count" INTEGER NOT NULL,
    "skipped_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "ibas_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ibas_audit_rows" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "collected_on" DATE NOT NULL,
    "row_hash" TEXT NOT NULL,
    "account_number" TEXT,
    "receipt_number" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "subscriber_name" TEXT,
    "collector_name" TEXT,
    "payment_method" TEXT,
    "raw" JSONB NOT NULL,

    CONSTRAINT "ibas_audit_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_collection_summaries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "summary_date" DATE NOT NULL,
    "manual_total" DECIMAL(12,2),
    "notes" TEXT,
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "daily_collection_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_tenant_id_collected_at_idx" ON "payments"("tenant_id", "collected_at");

-- CreateIndex
CREATE INDEX "payments_customer_id_collected_at_idx" ON "payments"("customer_id", "collected_at");

-- CreateIndex
CREATE UNIQUE INDEX "ibas_imports_file_id_key" ON "ibas_imports"("file_id");

-- CreateIndex
CREATE INDEX "ibas_imports_tenant_id_collected_on_idx" ON "ibas_imports"("tenant_id", "collected_on");

-- CreateIndex
CREATE INDEX "ibas_audit_rows_tenant_id_collected_on_idx" ON "ibas_audit_rows"("tenant_id", "collected_on");

-- CreateIndex
CREATE UNIQUE INDEX "ibas_audit_rows_tenant_id_row_hash_key" ON "ibas_audit_rows"("tenant_id", "row_hash");

-- CreateIndex
CREATE UNIQUE INDEX "daily_collection_summaries_tenant_id_summary_date_key" ON "daily_collection_summaries"("tenant_id", "summary_date");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_type_id_fkey" FOREIGN KEY ("payment_type_id") REFERENCES "log_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "log_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_ibas_code_id_fkey" FOREIGN KEY ("ibas_code_id") REFERENCES "log_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_collector_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibas_imports" ADD CONSTRAINT "ibas_imports_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibas_imports" ADD CONSTRAINT "ibas_imports_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibas_imports" ADD CONSTRAINT "ibas_imports_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibas_audit_rows" ADD CONSTRAINT "ibas_audit_rows_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibas_audit_rows" ADD CONSTRAINT "ibas_audit_rows_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "ibas_imports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written constraints (Prisma does not model CHECKs or partial indexes).
-- OR numbers are unique per tenant among live payments (0009; CRM D11). A soft-deleted payment frees its number.
CREATE UNIQUE INDEX "payments_tenant_or_number_live" ON "payments"("tenant_id", "or_number") WHERE "deleted_at" IS NULL;
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_ewt_rate" CHECK ("ewt_rate" IN (2, 7));
-- CRM D8: approval needs a prior verification by someone else.
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_sign_off" CHECK (
  ("approved_at" IS NULL AND "approved_by" IS NULL)
  OR ("verified_at" IS NOT NULL AND "approved_at" IS NOT NULL AND "approved_by" IS NOT NULL AND "approved_by" <> "verified_by")
);
ALTER TABLE "daily_collection_summaries" ADD CONSTRAINT "daily_collection_summaries_verified_pair" CHECK (("verified_at" IS NULL) = ("verified_by" IS NULL));
