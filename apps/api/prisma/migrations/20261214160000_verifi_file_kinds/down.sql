-- Rollback for 20261214160000_verifi_file_kinds (decision 0013 § 9). Prisma has no down migrations.
-- PostgreSQL can add an enum value but can't drop one, so each enum is rebuilt without the VeriFi values:
-- rename the type, create it again, move every column that uses it with a text cast, drop the old type.
-- It refuses (and changes nothing) while any row still uses a VeriFi value.
-- Run with: prisma db execute --file prisma/migrations/20261214160000_verifi_file_kinds/down.sql

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "files" WHERE "kind"::text IN ('VERIFI_PHOTO', 'VERIFI_PHOTO_THUMBNAIL') OR "owner_type"::text = 'VERIFI_JOB')
     OR EXISTS (SELECT 1 FROM "plans" WHERE "required_kyc_kinds"::text[] && ARRAY['VERIFI_PHOTO', 'VERIFI_PHOTO_THUMBNAIL']) THEN
    RAISE EXCEPTION 'VeriFi files still exist (kind VERIFI_PHOTO / VERIFI_PHOTO_THUMBNAIL or owner VERIFI_JOB). Remove them before rolling back.';
  END IF;
END $$;

CREATE TYPE "FileKind_new" AS ENUM ('ID_FRONT', 'ID_BACK', 'PROOF_OF_BILLING', 'PROPERTY_PICTURE', 'SAF_FRONT', 'SAF_BACK', 'BUDGET_ALLOCATION', 'JO_EVIDENCE', 'DECLARATION_EVIDENCE', 'DELIVERY_DOCUMENT', 'COLLECTION_EVIDENCE', 'IBAS_EXPORT', 'REPORT_EXPORT', 'TENANT_LOGO', 'SAR_ENGINEER_SIGNATURE', 'SAR_CUSTOMER_SIGNATURE', 'SAR_PDF');
ALTER TABLE "plans" ALTER COLUMN "required_kyc_kinds" DROP DEFAULT;
ALTER TABLE "plans" ALTER COLUMN "required_kyc_kinds" TYPE "FileKind_new"[] USING ("required_kyc_kinds"::text::"FileKind_new"[]);
ALTER TABLE "files" ALTER COLUMN "kind" TYPE "FileKind_new" USING ("kind"::text::"FileKind_new");
ALTER TYPE "FileKind" RENAME TO "FileKind_old";
ALTER TYPE "FileKind_new" RENAME TO "FileKind";
DROP TYPE "FileKind_old";
ALTER TABLE "plans" ALTER COLUMN "required_kyc_kinds" SET DEFAULT ARRAY[]::"FileKind"[];

CREATE TYPE "FileOwnerType_new" AS ENUM ('CUSTOMER_KYC', 'JOB_ORDER', 'TOOL_DECLARATION', 'DELIVERY', 'DAILY_COLLECTION', 'IBAS_IMPORT', 'REPORT', 'TENANT', 'SERVICE_ACCEPTANCE_REPORT');
ALTER TABLE "files" ALTER COLUMN "owner_type" TYPE "FileOwnerType_new" USING ("owner_type"::text::"FileOwnerType_new");
ALTER TYPE "FileOwnerType" RENAME TO "FileOwnerType_old";
ALTER TYPE "FileOwnerType_new" RENAME TO "FileOwnerType";
DROP TYPE "FileOwnerType_old";

-- Forget the migration so prisma migrate deploy applies it again.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214160000_verifi_file_kinds';

COMMIT;
