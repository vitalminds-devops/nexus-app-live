-- CreateEnum
CREATE TYPE "VerifiJobStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'RETAKE_REQUIRED', 'APPROVED');

-- CreateEnum
CREATE TYPE "VerifiVerificationStatus" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'RETAKE_REQUIRED');

-- CreateTable
CREATE TABLE "verifi_jobs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "installation_type" TEXT NOT NULL,
    "scenarios" JSONB NOT NULL,
    "activation" JSONB,
    "status" "VerifiJobStatus" NOT NULL DEFAULT 'ASSIGNED',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "verifi_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifi_job_requirements" (
    "job_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "min_photos" INTEGER NOT NULL,
    "optional" BOOLEAN NOT NULL,

    CONSTRAINT "verifi_job_requirements_pkey" PRIMARY KEY ("job_id","code")
);

-- CreateTable
CREATE TABLE "verifi_photos" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "client_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "thumbnail_file_id" UUID NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "replaces_id" UUID,
    "purged_at" TIMESTAMPTZ(3),
    "captured_at" TIMESTAMPTZ(3) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "location_accuracy" DOUBLE PRECISION,
    "scanned_text" TEXT,
    "status" "VerifiVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "verifi_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifi_verification_runs" (
    "id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "rule_version" INTEGER NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "status" "VerifiVerificationStatus" NOT NULL,
    "summary" TEXT NOT NULL,
    "suggestion" TEXT,
    "findings" JSONB NOT NULL,
    "extracted" JSONB,
    "expected" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verifi_verification_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifi_review_decisions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,
    "decision" "VerifiVerificationStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "verifi_review_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifi_ai_usage" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verifi_ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "verifi_jobs_job_order_id_key" ON "verifi_jobs"("job_order_id");

-- CreateIndex
CREATE INDEX "verifi_jobs_tenant_id_status_approved_at_idx" ON "verifi_jobs"("tenant_id", "status", "approved_at");

-- CreateIndex
CREATE UNIQUE INDEX "verifi_photos_file_id_key" ON "verifi_photos"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "verifi_photos_thumbnail_file_id_key" ON "verifi_photos"("thumbnail_file_id");

-- CreateIndex
CREATE INDEX "verifi_photos_job_id_category_active_idx" ON "verifi_photos"("job_id", "category", "active");

-- CreateIndex
CREATE INDEX "verifi_photos_sha256_idx" ON "verifi_photos"("sha256");

-- CreateIndex
CREATE INDEX "verifi_photos_status_created_at_idx" ON "verifi_photos"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "verifi_photos_tenant_id_client_id_key" ON "verifi_photos"("tenant_id", "client_id");

-- CreateIndex
CREATE INDEX "verifi_verification_runs_photo_id_created_at_idx" ON "verifi_verification_runs"("photo_id", "created_at");

-- CreateIndex
CREATE INDEX "verifi_review_decisions_job_id_created_at_idx" ON "verifi_review_decisions"("job_id", "created_at");

-- CreateIndex
CREATE INDEX "verifi_ai_usage_tenant_id_created_at_idx" ON "verifi_ai_usage"("tenant_id", "created_at");

-- AddForeignKey
ALTER TABLE "verifi_jobs" ADD CONSTRAINT "verifi_jobs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_jobs" ADD CONSTRAINT "verifi_jobs_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_jobs" ADD CONSTRAINT "verifi_jobs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_jobs" ADD CONSTRAINT "verifi_jobs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_job_requirements" ADD CONSTRAINT "verifi_job_requirements_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "verifi_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "verifi_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_thumbnail_file_id_fkey" FOREIGN KEY ("thumbnail_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_replaces_id_fkey" FOREIGN KEY ("replaces_id") REFERENCES "verifi_photos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_photos" ADD CONSTRAINT "verifi_photos_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_verification_runs" ADD CONSTRAINT "verifi_verification_runs_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "verifi_photos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_review_decisions" ADD CONSTRAINT "verifi_review_decisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_review_decisions" ADD CONSTRAINT "verifi_review_decisions_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "verifi_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_review_decisions" ADD CONSTRAINT "verifi_review_decisions_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "verifi_photos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_review_decisions" ADD CONSTRAINT "verifi_review_decisions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifi_ai_usage" ADD CONSTRAINT "verifi_ai_usage_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
