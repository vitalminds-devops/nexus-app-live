-- Rollback for 20261214170000_plan_download_speed (decision 0013 § 12). Prisma has no down migrations.
-- Drops the plan download speeds that were recorded.
-- Run with: prisma db execute --file prisma/migrations/20261214170000_plan_download_speed/down.sql

BEGIN;
ALTER TABLE "plans" DROP COLUMN "download_mbps";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214170000_plan_download_speed';
COMMIT;
