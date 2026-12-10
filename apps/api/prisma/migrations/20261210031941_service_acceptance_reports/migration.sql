-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'SAR_ENGINEER_SIGNATURE';
ALTER TYPE "FileKind" ADD VALUE 'SAR_CUSTOMER_SIGNATURE';
ALTER TYPE "FileKind" ADD VALUE 'SAR_PDF';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'SERVICE_ACCEPTANCE_REPORT';

-- CreateTable
CREATE TABLE "service_acceptance_reports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "number" TEXT NOT NULL,

    CONSTRAINT "service_acceptance_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_acceptance_report_revisions" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "dispatch_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_by" UUID NOT NULL,
    "fields" JSONB NOT NULL,
    "materials" JSONB NOT NULL,
    "engineer_signature_file_id" UUID NOT NULL,
    "customer_signature_file_id" UUID NOT NULL,
    "pdf_file_id" UUID NOT NULL,

    CONSTRAINT "service_acceptance_report_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_reports_job_order_id_key" ON "service_acceptance_reports"("job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_reports_tenant_id_number_key" ON "service_acceptance_reports"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_report_revisions_engineer_signature_file_key" ON "service_acceptance_report_revisions"("engineer_signature_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_report_revisions_customer_signature_file_key" ON "service_acceptance_report_revisions"("customer_signature_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_report_revisions_pdf_file_id_key" ON "service_acceptance_report_revisions"("pdf_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_acceptance_report_revisions_report_id_revision_key" ON "service_acceptance_report_revisions"("report_id", "revision");

-- AddForeignKey
ALTER TABLE "service_acceptance_reports" ADD CONSTRAINT "service_acceptance_reports_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_reports" ADD CONSTRAINT "service_acceptance_reports_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "service_acceptance_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "job_order_dispatches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_engineer_signature_fil_fkey" FOREIGN KEY ("engineer_signature_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_customer_signature_fil_fkey" FOREIGN KEY ("customer_signature_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_acceptance_report_revisions" ADD CONSTRAINT "service_acceptance_report_revisions_pdf_file_id_fkey" FOREIGN KEY ("pdf_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
