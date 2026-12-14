-- VeriFi photo files (decision 0013 § 9). Adding values is safe; removing them is in down.sql.
ALTER TYPE "FileKind" ADD VALUE 'VERIFI_PHOTO';
ALTER TYPE "FileKind" ADD VALUE 'VERIFI_PHOTO_THUMBNAIL';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'VERIFI_JOB';
