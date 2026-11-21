-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('TECHNICAL', 'NON_TECHNICAL', 'AFTER_SALES');

-- CreateEnum
CREATE TYPE "CommunicationStatus" AS ENUM ('RESOLVED', 'CALLBACK', 'FOR_JO', 'FOR_REQUEST');

-- CreateEnum
CREATE TYPE "LogOptionKind" AS ENUM ('CHANNEL', 'CONCERN', 'ACTION', 'CX_CATEGORY');

-- CreateEnum
CREATE TYPE "OutboundCallType" AS ENUM ('ADS', 'PDS');

-- CreateEnum
CREATE TYPE "SurveyType" AS ENUM ('PIS', 'PRS');

-- CreateEnum
CREATE TYPE "InquiryType" AS ENUM ('CLIENT', 'NON_CLIENT');

-- CreateEnum
CREATE TYPE "OutageType" AS ENUM ('REPORTED', 'UNREPORTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CustomerStatus" ADD VALUE 'ADS';
ALTER TYPE "CustomerStatus" ADD VALUE 'PDS';

-- CreateTable
CREATE TABLE "log_options" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" "LogOptionKind" NOT NULL,
    "name" CITEXT NOT NULL,
    "forces_job_order" BOOLEAN NOT NULL DEFAULT false,
    "technical_action_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "non_technical_action_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "log_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "service_type" "ServiceType" NOT NULL,
    "concern_id" UUID NOT NULL,
    "action_id" UUID,
    "status" "CommunicationStatus" NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "remarks" TEXT,
    "job_order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "communication_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbound_call_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "call_type" "OutboundCallType" NOT NULL,
    "call_status" "CallStatus" NOT NULL,
    "called_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "outbound_call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_call_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "type" "SurveyType" NOT NULL,
    "call_status" "CallStatus" NOT NULL,
    "called_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "ratings" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "client_remarks" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "survey_call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_experience_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "survey_type" "SurveyType",
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "customer_experience_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inquiries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "type" "InquiryType" NOT NULL,
    "customer_id" UUID,
    "name" TEXT,
    "concern" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "type" "OutageType" NOT NULL,
    "area" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "outages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "log_options_tenant_id_kind_name_key" ON "log_options"("tenant_id", "kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "communication_logs_job_order_id_key" ON "communication_logs"("job_order_id");

-- CreateIndex
CREATE INDEX "communication_logs_tenant_id_started_at_idx" ON "communication_logs"("tenant_id", "started_at");

-- CreateIndex
CREATE INDEX "communication_logs_customer_id_idx" ON "communication_logs"("customer_id");

-- CreateIndex
CREATE INDEX "outbound_call_logs_tenant_id_called_at_idx" ON "outbound_call_logs"("tenant_id", "called_at");

-- CreateIndex
CREATE INDEX "outbound_call_logs_customer_id_idx" ON "outbound_call_logs"("customer_id");

-- CreateIndex
CREATE INDEX "survey_call_logs_tenant_id_called_at_idx" ON "survey_call_logs"("tenant_id", "called_at");

-- CreateIndex
CREATE UNIQUE INDEX "survey_call_logs_job_order_id_type_key" ON "survey_call_logs"("job_order_id", "type");

-- CreateIndex
CREATE INDEX "customer_experience_logs_tenant_id_occurred_at_idx" ON "customer_experience_logs"("tenant_id", "occurred_at");

-- CreateIndex
CREATE INDEX "customer_experience_logs_customer_id_idx" ON "customer_experience_logs"("customer_id");

-- CreateIndex
CREATE INDEX "inquiries_tenant_id_occurred_at_idx" ON "inquiries"("tenant_id", "occurred_at");

-- CreateIndex
CREATE INDEX "outages_tenant_id_started_at_idx" ON "outages"("tenant_id", "started_at");

-- AddForeignKey
ALTER TABLE "log_options" ADD CONSTRAINT "log_options_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_options" ADD CONSTRAINT "log_options_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_options" ADD CONSTRAINT "log_options_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "log_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_concern_id_fkey" FOREIGN KEY ("concern_id") REFERENCES "log_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "log_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_call_logs" ADD CONSTRAINT "outbound_call_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_call_logs" ADD CONSTRAINT "outbound_call_logs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_call_logs" ADD CONSTRAINT "outbound_call_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_experience_logs" ADD CONSTRAINT "customer_experience_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_experience_logs" ADD CONSTRAINT "customer_experience_logs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_experience_logs" ADD CONSTRAINT "customer_experience_logs_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "log_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_experience_logs" ADD CONSTRAINT "customer_experience_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outages" ADD CONSTRAINT "outages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outages" ADD CONSTRAINT "outages_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outages" ADD CONSTRAINT "outages_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written constraints (Prisma does not model CHECKs).
-- CRM D19: ratings exist exactly when the customer was reached.
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_ratings" CHECK (
  ("call_status" = 'CONTACTED' AND cardinality("ratings") = 9 AND "ratings" <@ ARRAY[1, 2, 3, 4, 5])
  OR ("call_status" <> 'CONTACTED' AND cardinality("ratings") = 0)
);
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_subject" CHECK (
  ("type" = 'CLIENT' AND "customer_id" IS NOT NULL) OR ("type" = 'NON_CLIENT' AND "name" IS NOT NULL)
);
ALTER TABLE "outages" ADD CONSTRAINT "outages_resolved_after_start" CHECK ("resolved_at" >= "started_at");
ALTER TABLE "communication_logs" ADD CONSTRAINT "communication_logs_ended_after_start" CHECK ("ended_at" >= "started_at");
ALTER TABLE "outbound_call_logs" ADD CONSTRAINT "outbound_call_logs_ended_after_start" CHECK ("ended_at" >= "called_at");
ALTER TABLE "survey_call_logs" ADD CONSTRAINT "survey_call_logs_ended_after_start" CHECK ("ended_at" >= "called_at");
