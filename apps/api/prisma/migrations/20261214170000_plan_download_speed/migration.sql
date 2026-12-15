-- Plan download speed in Mbps for VeriFi speed tests (decision 0013 § 12). Nullable: no speed recorded.
ALTER TABLE "plans" ADD COLUMN "download_mbps" INTEGER;
