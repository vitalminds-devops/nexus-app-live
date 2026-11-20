-- citext for case-insensitive email, username, slug (0005).
CREATE EXTENSION IF NOT EXISTS citext;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'SALES_SUPPORT', 'SALES_AGENT', 'DISPATCH', 'BC_OFFICER', 'TECHNICIAN', 'INVENTORY_STAFF', 'VIEWER');

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('PROSPECT', 'ACTIVE', 'TERMINATED');

-- CreateEnum
CREATE TYPE "JobOrderType" AS ENUM ('ACTIVATION', 'REPAIR', 'MODEM_PULL_OUT', 'SITE_TRANSFER', 'RELOCATION', 'OSP');

-- CreateEnum
CREATE TYPE "JobOrderStatus" AS ENUM ('FOR_VERIFICATION', 'FOR_VALIDATION', 'FOR_CONFIRMATION', 'BLACKLISTED', 'FOR_DISPATCH', 'DISPATCHED', 'PENDING', 'RESCHEDULED', 'OVERSPAN', 'FULL_NAP', 'FOC_INSTALLED', 'ACTIVATED', 'RESOLVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HoldReason" AS ENUM ('FOR_COMPLIANCE', 'FOR_PAYMENT', 'FOR_CALLBACK', 'CUSTOMER_RESCHEDULED', 'UNREACHABLE');

-- CreateEnum
CREATE TYPE "JobOrderSource" AS ENUM ('INTERNAL', 'EXTERNAL_CLIENT', 'CONVERGE');

-- CreateEnum
CREATE TYPE "QualityEvaluation" AS ENUM ('STANDARD', 'SUBSTANDARD');

-- CreateEnum
CREATE TYPE "HistoryOrigin" AS ENUM ('NEXUS', 'LEGACY_IMPORT');

-- CreateEnum
CREATE TYPE "LegacySystem" AS ENUM ('CRM', 'INVENTORY');

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "slug" CITEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "primary_color" TEXT,
    "logo_file_id" UUID,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "service_area" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lead_window_start" TIME(0),
    "lead_window_end" TIME(0),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "role" "Role" NOT NULL,
    "email" CITEXT,
    "username" CITEXT,
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "position" TEXT,
    "department" TEXT,
    "mobile_number" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(3),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_module_restrictions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "module" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "role_module_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "status" "CustomerStatus" NOT NULL,
    "first_name" TEXT NOT NULL,
    "middle_name" TEXT,
    "last_name" TEXT NOT NULL,
    "birthday" DATE,
    "email" CITEXT,
    "mobile_number" TEXT,
    "province" TEXT,
    "city" TEXT,
    "barangay" TEXT,
    "street" TEXT,
    "account_number" TEXT,
    "ibas_account_number" TEXT,
    "order_number" TEXT,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "jo_number" TEXT NOT NULL,
    "type" "JobOrderType" NOT NULL,
    "status" "JobOrderStatus" NOT NULL,
    "hold_reason" "HoldReason",
    "source" "JobOrderSource" NOT NULL,
    "jo_at" TIMESTAMPTZ(3) NOT NULL,
    "agent_id" UUID,
    "external_agent_id" UUID,
    "plan" TEXT,
    "plan_type" TEXT,
    "installation_type" TEXT,
    "source_of_sales" TEXT,
    "is_complementary" BOOLEAN NOT NULL DEFAULT false,
    "closed_deal_at" TIMESTAMPTZ(3),
    "installation_schedule" TIMESTAMPTZ(3),
    "instant_install" BOOLEAN NOT NULL DEFAULT false,
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "validated_by" UUID,
    "validated_at" TIMESTAMPTZ(3),
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "service_province" TEXT,
    "service_city" TEXT,
    "service_barangay" TEXT,
    "service_street" TEXT,
    "dispatched_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "activated_at" TIMESTAMPTZ(3),
    "dispatch_remarks" TEXT,
    "nap_code" TEXT,
    "actual_nap_code" TEXT,
    "nap_port_number" INTEGER,
    "modem_serial_number" TEXT,
    "bundle_box_serial_number" TEXT,
    "converge_jo_number" TEXT,
    "quality_evaluation" "QualityEvaluation",
    "materials_encoded_at" TIMESTAMPTZ(3),
    "legacy_crm_id" INTEGER,
    "legacy_inventory_id" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "job_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_order_status_history" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "from_status" "JobOrderStatus",
    "to_status" "JobOrderStatus" NOT NULL,
    "from_hold_reason" "HoldReason",
    "to_hold_reason" "HoldReason",
    "note" TEXT,
    "origin" "HistoryOrigin" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "job_order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "number_sequences" (
    "tenant_id" UUID NOT NULL,
    "prefix" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "last_value" INTEGER NOT NULL,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("tenant_id","prefix","day")
);

-- CreateTable
CREATE TABLE "legacy_id_map" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "system" "LegacySystem" NOT NULL,
    "legacy_table" TEXT NOT NULL,
    "legacy_id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "nexus_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legacy_id_map_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "users_tenant_id_role_idx" ON "users"("tenant_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "role_module_restrictions_tenant_id_role_module_key" ON "role_module_restrictions"("tenant_id", "role", "module");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_replaced_by_id_key" ON "refresh_tokens"("replaced_by_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "customers_tenant_id_last_name_first_name_idx" ON "customers"("tenant_id", "last_name", "first_name");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_status_type_idx" ON "job_orders"("tenant_id", "status", "type");

-- CreateIndex
CREATE INDEX "job_orders_customer_id_idx" ON "job_orders"("customer_id");

-- CreateIndex
CREATE INDEX "job_orders_agent_id_idx" ON "job_orders"("agent_id");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_converge_jo_number_idx" ON "job_orders"("tenant_id", "converge_jo_number");

-- CreateIndex
CREATE UNIQUE INDEX "job_orders_tenant_id_jo_number_key" ON "job_orders"("tenant_id", "jo_number");

-- CreateIndex
CREATE INDEX "job_order_status_history_job_order_id_created_at_idx" ON "job_order_status_history"("job_order_id", "created_at");

-- CreateIndex
CREATE INDEX "legacy_id_map_entity_nexus_id_idx" ON "legacy_id_map"("entity", "nexus_id");

-- CreateIndex
CREATE UNIQUE INDEX "legacy_id_map_system_legacy_table_legacy_id_key" ON "legacy_id_map"("system", "legacy_table", "legacy_id");

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_module_restrictions" ADD CONSTRAINT "role_module_restrictions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_module_restrictions" ADD CONSTRAINT "role_module_restrictions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_validated_by_fkey" FOREIGN KEY ("validated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_status_history" ADD CONSTRAINT "job_order_status_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_status_history" ADD CONSTRAINT "job_order_status_history_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_status_history" ADD CONSTRAINT "job_order_status_history_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "number_sequences" ADD CONSTRAINT "number_sequences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legacy_id_map" ADD CONSTRAINT "legacy_id_map_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints Prisma cannot express (docs/plan/DATA-MODEL.md).

-- SUPER_ADMIN is platform-wide; everyone else belongs to exactly one tenant (0004).
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_matches_role"
  CHECK (("role" = 'SUPER_ADMIN') = ("tenant_id" IS NULL));
ALTER TABLE "users" ADD CONSTRAINT "users_has_login"
  CHECK ("email" IS NOT NULL OR "username" IS NOT NULL);

-- Restrictions only narrow; SUPER_ADMIN and ADMIN can't be restricted (0003).
ALTER TABLE "role_module_restrictions" ADD CONSTRAINT "role_module_restrictions_role"
  CHECK ("role" NOT IN ('SUPER_ADMIN', 'ADMIN'));

-- hold_reason is only allowed with these statuses (0002).
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_hold_reason_status" CHECK (
  "hold_reason" IS NULL
  OR ("hold_reason" = 'FOR_COMPLIANCE' AND "status" IN ('FOR_VERIFICATION', 'FOR_VALIDATION'))
  OR ("hold_reason" IN ('FOR_PAYMENT', 'FOR_CALLBACK', 'CUSTOMER_RESCHEDULED', 'UNREACHABLE') AND "status" = 'FOR_CONFIRMATION')
);

ALTER TABLE "number_sequences" ADD CONSTRAINT "number_sequences_positive" CHECK ("last_value" > 0);

-- Account numbers are unique per tenant when present.
CREATE UNIQUE INDEX "customers_tenant_account_number_key" ON "customers" ("tenant_id", "account_number") WHERE "account_number" IS NOT NULL;
CREATE UNIQUE INDEX "customers_tenant_ibas_account_number_key" ON "customers" ("tenant_id", "ibas_account_number") WHERE "ibas_account_number" IS NOT NULL;
