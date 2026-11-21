-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('CONTACTED', 'BUSY_TONE', 'CBR', 'DROPPED_CALL', 'INCORRECT_NUMBER', 'PJR');

-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'JO_EVIDENCE';

-- AlterEnum
ALTER TYPE "FileOwnerType" ADD VALUE 'JOB_ORDER';

-- AlterTable
ALTER TABLE "job_orders" ADD COLUMN     "quality_items" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "crews" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "area" TEXT,
    "leader_id" UUID,
    "driver_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "crews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_members" (
    "crew_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "crew_members_pkey" PRIMARY KEY ("crew_id","user_id")
);

-- CreateTable
CREATE TABLE "job_order_dispatches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "dispatch_date" DATE NOT NULL,
    "dispatched_at" TIMESTAMPTZ(3) NOT NULL,
    "crew_id" UUID,
    "leader_id" UUID,
    "driver_id" UUID,
    "status_at_end" "JobOrderStatus",
    "ended_at" TIMESTAMPTZ(3),
    "sequence" INTEGER,
    "municipality_group" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "job_order_dispatches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_order_dispatch_members" (
    "dispatch_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "job_order_dispatch_members_pkey" PRIMARY KEY ("dispatch_id","user_id")
);

-- CreateTable
CREATE TABLE "remark_classifications" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "parent_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "remark_classifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_order_dispatch_remarks" (
    "dispatch_id" UUID NOT NULL,
    "classification_id" UUID NOT NULL,

    CONSTRAINT "job_order_dispatch_remarks_pkey" PRIMARY KEY ("dispatch_id","classification_id")
);

-- CreateTable
CREATE TABLE "job_order_contact_attempts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "call_status" "CallStatus" NOT NULL,
    "remarks" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "job_order_contact_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modem_pull_outs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "serial_number" TEXT,
    "modem_condition" TEXT,
    "visited_at" TIMESTAMPTZ(3),
    "special_instruction" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "modem_pull_outs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crews_tenant_id_name_key" ON "crews"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "job_order_dispatches_tenant_id_dispatch_date_idx" ON "job_order_dispatches"("tenant_id", "dispatch_date");

-- CreateIndex
CREATE INDEX "job_order_dispatches_job_order_id_dispatched_at_idx" ON "job_order_dispatches"("job_order_id", "dispatched_at");

-- CreateIndex
CREATE INDEX "job_order_dispatches_leader_id_dispatch_date_idx" ON "job_order_dispatches"("leader_id", "dispatch_date");

-- CreateIndex
CREATE INDEX "job_order_dispatch_members_user_id_idx" ON "job_order_dispatch_members"("user_id");

-- CreateIndex
-- NULLS NOT DISTINCT: top-level names (parent_id NULL) must be unique too. Hand-written; Prisma cannot express it.
CREATE UNIQUE INDEX "remark_classifications_tenant_id_parent_id_name_key" ON "remark_classifications"("tenant_id", "parent_id", "name") NULLS NOT DISTINCT;

-- CreateIndex
CREATE INDEX "job_order_contact_attempts_job_order_id_started_at_idx" ON "job_order_contact_attempts"("job_order_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "modem_pull_outs_job_order_id_key" ON "modem_pull_outs"("job_order_id");

-- AddForeignKey
ALTER TABLE "crews" ADD CONSTRAINT "crews_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crews" ADD CONSTRAINT "crews_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crews" ADD CONSTRAINT "crews_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crews" ADD CONSTRAINT "crews_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crews" ADD CONSTRAINT "crews_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_crew_id_fkey" FOREIGN KEY ("crew_id") REFERENCES "crews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_crew_id_fkey" FOREIGN KEY ("crew_id") REFERENCES "crews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatches" ADD CONSTRAINT "job_order_dispatches_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatch_members" ADD CONSTRAINT "job_order_dispatch_members_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "job_order_dispatches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatch_members" ADD CONSTRAINT "job_order_dispatch_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remark_classifications" ADD CONSTRAINT "remark_classifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remark_classifications" ADD CONSTRAINT "remark_classifications_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "remark_classifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remark_classifications" ADD CONSTRAINT "remark_classifications_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remark_classifications" ADD CONSTRAINT "remark_classifications_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatch_remarks" ADD CONSTRAINT "job_order_dispatch_remarks_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "job_order_dispatches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_dispatch_remarks" ADD CONSTRAINT "job_order_dispatch_remarks_classification_id_fkey" FOREIGN KEY ("classification_id") REFERENCES "remark_classifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_contact_attempts" ADD CONSTRAINT "job_order_contact_attempts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_contact_attempts" ADD CONSTRAINT "job_order_contact_attempts_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_contact_attempts" ADD CONSTRAINT "job_order_contact_attempts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modem_pull_outs" ADD CONSTRAINT "modem_pull_outs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modem_pull_outs" ADD CONSTRAINT "modem_pull_outs_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modem_pull_outs" ADD CONSTRAINT "modem_pull_outs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modem_pull_outs" ADD CONSTRAINT "modem_pull_outs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

