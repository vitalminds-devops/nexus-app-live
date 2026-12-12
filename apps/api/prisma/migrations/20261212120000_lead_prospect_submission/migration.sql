ALTER TABLE "leads" ADD COLUMN "prospect_submission_id" UUID;

CREATE UNIQUE INDEX "leads_prospect_submission_key"
ON "leads"("tenant_id", "created_by", "prospect_submission_id");
