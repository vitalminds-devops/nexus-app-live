-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'TENANT_LOGO';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'TENANT';

-- CreateIndex
CREATE UNIQUE INDEX "tenants_logo_file_id_key" ON "tenants"("logo_file_id");

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

