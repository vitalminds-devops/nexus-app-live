-- CreateEnum
CREATE TYPE "DeclarationCategory" AS ENUM ('SLI_SLR', 'OSP', 'FACILITIES');

-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'DECLARATION_EVIDENCE';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'TOOL_DECLARATION';

-- AlterTable
ALTER TABLE "modem_pull_outs" ADD COLUMN     "received_at" TIMESTAMPTZ(3),
ADD COLUMN     "serial_id" UUID;

-- CreateTable
CREATE TABLE "terminated_subscriber_recoveries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "serial_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "pulled_out_at" TIMESTAMPTZ(3) NOT NULL,
    "crew_name" TEXT,
    "nap_code" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "terminated_subscriber_recoveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tools" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "total_qty" INTEGER NOT NULL DEFAULT 0,
    "available_qty" INTEGER NOT NULL DEFAULT 0,
    "defective_qty" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "tools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_declarations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "technician_id" UUID NOT NULL,
    "category" "DeclarationCategory" NOT NULL,
    "remarks" TEXT,
    "issue_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "tool_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_declaration_items" (
    "declaration_id" UUID NOT NULL,
    "tool_id" UUID NOT NULL,
    "good" INTEGER NOT NULL DEFAULT 0,
    "defective" INTEGER NOT NULL DEFAULT 0,
    "missing" INTEGER NOT NULL DEFAULT 0,
    "returned" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "tool_declaration_items_pkey" PRIMARY KEY ("declaration_id","tool_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "terminated_subscriber_recoveries_serial_id_key" ON "terminated_subscriber_recoveries"("serial_id");

-- CreateIndex
CREATE INDEX "terminated_subscriber_recoveries_tenant_id_pulled_out_at_idx" ON "terminated_subscriber_recoveries"("tenant_id", "pulled_out_at");

-- CreateIndex
CREATE UNIQUE INDEX "tools_tenant_id_name_key" ON "tools"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "tool_declarations_tenant_id_technician_id_created_at_idx" ON "tool_declarations"("tenant_id", "technician_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "modem_pull_outs_serial_id_key" ON "modem_pull_outs"("serial_id");

-- AddForeignKey
ALTER TABLE "modem_pull_outs" ADD CONSTRAINT "modem_pull_outs_serial_id_fkey" FOREIGN KEY ("serial_id") REFERENCES "serials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "terminated_subscriber_recoveries" ADD CONSTRAINT "terminated_subscriber_recoveries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "terminated_subscriber_recoveries" ADD CONSTRAINT "terminated_subscriber_recoveries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "terminated_subscriber_recoveries" ADD CONSTRAINT "terminated_subscriber_recoveries_serial_id_fkey" FOREIGN KEY ("serial_id") REFERENCES "serials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "terminated_subscriber_recoveries" ADD CONSTRAINT "terminated_subscriber_recoveries_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "terminated_subscriber_recoveries" ADD CONSTRAINT "terminated_subscriber_recoveries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tools" ADD CONSTRAINT "tools_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tools" ADD CONSTRAINT "tools_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tools" ADD CONSTRAINT "tools_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declarations" ADD CONSTRAINT "tool_declarations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declarations" ADD CONSTRAINT "tool_declarations_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declarations" ADD CONSTRAINT "tool_declarations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declarations" ADD CONSTRAINT "tool_declarations_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declaration_items" ADD CONSTRAINT "tool_declaration_items_declaration_id_fkey" FOREIGN KEY ("declaration_id") REFERENCES "tool_declarations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_declaration_items" ADD CONSTRAINT "tool_declaration_items_tool_id_fkey" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written constraints Prisma cannot express.
ALTER TABLE "tools" ADD CONSTRAINT "tools_counts_non_negative" CHECK ("total_qty" >= 0 AND "available_qty" >= 0 AND "defective_qty" >= 0);
ALTER TABLE "tool_declaration_items" ADD CONSTRAINT "tool_declaration_items_counts_non_negative" CHECK ("good" >= 0 AND "defective" >= 0 AND "missing" >= 0 AND "returned" >= 0);
