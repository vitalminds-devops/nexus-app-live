-- Rollback for 20261214120000_verifi_data_model (Prisma has no down migrations; generated with
-- prisma migrate diff from the new schema to the previous one). Drops only the verifi_ tables and types.
-- Run with: prisma db execute --file prisma/migrations/20261214120000_verifi_data_model/down.sql

-- DropForeignKey
ALTER TABLE "verifi_jobs" DROP CONSTRAINT "verifi_jobs_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_jobs" DROP CONSTRAINT "verifi_jobs_job_order_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_jobs" DROP CONSTRAINT "verifi_jobs_created_by_fkey";

-- DropForeignKey
ALTER TABLE "verifi_jobs" DROP CONSTRAINT "verifi_jobs_updated_by_fkey";

-- DropForeignKey
ALTER TABLE "verifi_job_requirements" DROP CONSTRAINT "verifi_job_requirements_job_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_job_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_file_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_thumbnail_file_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_replaces_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_created_by_fkey";

-- DropForeignKey
ALTER TABLE "verifi_photos" DROP CONSTRAINT "verifi_photos_updated_by_fkey";

-- DropForeignKey
ALTER TABLE "verifi_verification_runs" DROP CONSTRAINT "verifi_verification_runs_photo_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_review_decisions" DROP CONSTRAINT "verifi_review_decisions_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_review_decisions" DROP CONSTRAINT "verifi_review_decisions_job_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_review_decisions" DROP CONSTRAINT "verifi_review_decisions_photo_id_fkey";

-- DropForeignKey
ALTER TABLE "verifi_review_decisions" DROP CONSTRAINT "verifi_review_decisions_created_by_fkey";

-- DropForeignKey
ALTER TABLE "verifi_ai_usage" DROP CONSTRAINT "verifi_ai_usage_tenant_id_fkey";

-- DropTable
DROP TABLE "verifi_jobs";

-- DropTable
DROP TABLE "verifi_job_requirements";

-- DropTable
DROP TABLE "verifi_photos";

-- DropTable
DROP TABLE "verifi_verification_runs";

-- DropTable
DROP TABLE "verifi_review_decisions";

-- DropTable
DROP TABLE "verifi_ai_usage";

-- DropEnum
DROP TYPE "VerifiJobStatus";

-- DropEnum
DROP TYPE "VerifiVerificationStatus";

-- Forget the migration so prisma migrate deploy applies it again.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214120000_verifi_data_model';
