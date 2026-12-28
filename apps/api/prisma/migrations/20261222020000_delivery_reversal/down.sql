-- Rollback for 20261222020000_delivery_reversal. Prisma has no down migrations.
-- Refuses (and changes nothing) while any reversal, soft-deleted serial or reel, or DELIVERY_REVERSAL movement
-- exists: the total unique keys can't hold over reversed rows, and the data would be lost.
-- PostgreSQL can't drop an enum value, so MovementType is rebuilt without it (as in 20261214160000_verifi_file_kinds).
-- Run with: prisma db execute --file prisma/migrations/20261222020000_delivery_reversal/down.sql

BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "delivery_reversals")
     OR EXISTS (SELECT 1 FROM "serials" WHERE "deleted_at" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "reels" WHERE "deleted_at" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "stock_movements" WHERE "type"::text = 'DELIVERY_REVERSAL') THEN
    RAISE EXCEPTION 'Delivery reversals, soft-deleted serials or reels, or DELIVERY_REVERSAL movements exist; refusing to roll back';
  END IF;
END $$;

DROP INDEX "serials_live_serial_no_key";
DROP INDEX "serials_live_mac_key";
DROP INDEX "reels_live_reel_no_key";
CREATE UNIQUE INDEX "serials_tenant_id_material_id_serial_no_key" ON "serials"("tenant_id", "material_id", "serial_no");
CREATE UNIQUE INDEX "reels_tenant_id_material_id_reel_no_key" ON "reels"("tenant_id", "material_id", "reel_no");
CREATE UNIQUE INDEX "serials_tenant_mac_key" ON "serials"("tenant_id", "mac_address") WHERE "mac_address" IS NOT NULL;

DROP TABLE "delivery_reversals";
ALTER TABLE "serials" DROP COLUMN "deleted_at";
ALTER TABLE "reels" DROP COLUMN "deleted_at";

CREATE TYPE "MovementType_new" AS ENUM ('DELIVERY', 'TRANSFER_OUT', 'TRANSFER_IN', 'USAGE', 'USAGE_REVERSAL', 'PULL_OUT', 'TERMINATION', 'ADJUSTMENT');
ALTER TABLE "stock_movements" ALTER COLUMN "type" TYPE "MovementType_new" USING ("type"::text::"MovementType_new");
ALTER TYPE "MovementType" RENAME TO "MovementType_old";
ALTER TYPE "MovementType_new" RENAME TO "MovementType";
DROP TYPE "MovementType_old";

-- Forget the migration so prisma migrate deploy applies it again.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222020000_delivery_reversal';
COMMIT;
