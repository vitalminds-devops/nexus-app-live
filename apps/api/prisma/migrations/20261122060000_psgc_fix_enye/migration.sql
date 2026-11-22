-- The PSGC source double-encoded "ñ" as "Ã±" (457 names, e.g. City of ParaÃ±aque). No other character is affected.
UPDATE "psgc_locations" SET "name" = REPLACE("name", 'Ã±', 'ñ') WHERE "name" LIKE '%Ã±%';

-- Names copied onto customers and job orders follow their codes.
UPDATE "customers" c SET "province" = p."name" FROM "psgc_locations" p WHERE c."province_code" = p."code" AND c."province" IS DISTINCT FROM p."name";
UPDATE "customers" c SET "city" = p."name" FROM "psgc_locations" p WHERE c."city_code" = p."code" AND c."city" IS DISTINCT FROM p."name";
UPDATE "customers" c SET "barangay" = p."name" FROM "psgc_locations" p WHERE c."barangay_code" = p."code" AND c."barangay" IS DISTINCT FROM p."name";
UPDATE "job_orders" j SET "service_province" = p."name" FROM "psgc_locations" p WHERE j."service_province_code" = p."code" AND j."service_province" IS DISTINCT FROM p."name";
UPDATE "job_orders" j SET "service_city" = p."name" FROM "psgc_locations" p WHERE j."service_city_code" = p."code" AND j."service_city" IS DISTINCT FROM p."name";
UPDATE "job_orders" j SET "service_barangay" = p."name" FROM "psgc_locations" p WHERE j."service_barangay_code" = p."code" AND j."service_barangay" IS DISTINCT FROM p."name";
