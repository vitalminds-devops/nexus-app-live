-- Verification worker claims (decision 0013 § 14): each photo is checked by one API instance at a time.
ALTER TABLE "verifi_photos" ADD COLUMN "check_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "next_check_at" TIMESTAMPTZ(3);
