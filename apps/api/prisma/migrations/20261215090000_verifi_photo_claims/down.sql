-- Rollback for 20261215090000_verifi_photo_claims. Prisma has no down migrations.
-- Drops the claim columns; with more than one API instance, a photo may then be checked twice.
-- Run with: prisma db execute --file prisma/migrations/20261215090000_verifi_photo_claims/down.sql

BEGIN;
ALTER TABLE "verifi_photos" DROP COLUMN "check_attempts",
DROP COLUMN "next_check_at";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215090000_verifi_photo_claims';
COMMIT;
