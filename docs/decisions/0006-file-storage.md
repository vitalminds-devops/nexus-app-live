# 0006: File storage

**Status:** PROPOSED (retention period needs a business answer; the storage design is decided)

## Context

**CRM.**
- KYC uploads (ID front/back, proof of billing, property picture, SAF front/back, SME budget allocation) and daily-payment attachments go to local disk under `server/uploads/` (`docs/audit/crm/API-INTEGRATIONS.md § 5`).
- They are served **publicly, without authentication** at `/uploads` (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D1).
- The file-delete endpoint is open to path traversal (D2). Record delete uses wrong column names and orphans files (D21).
- The type check trusts the extension and the client-declared mimetype (`docs/audit/crm/API-INTEGRATIONS.md § 5`).
- Paths are stored as text in `client_requirements` and `daily_payment_collection_summaries` (`docs/audit/crm/DATABASE.md § 2.2, 2.5`).
- Retention rules are UNKNOWN (`docs/audit/crm/MIGRATION-READINESS.md § 11` Q7).

**Inventory.**
- JO, usage and pull-out attachments are saved under the **client's original file name** in one shared folder, with no type or size check. Two JOs uploading `photo.jpg` share one file (`docs/audit/inventory/TECHNICAL-DEBT.md § P1-8`).
- Files are deleted before the DB commit (P1-13).
- Delivery and tool-declaration attachments use generated names and type/size rules (`docs/audit/inventory/API-INTEGRATIONS.md § 5`).
- All reads go through authenticated controllers (`docs/audit/inventory/API-INTEGRATIONS.md § 5`).
- SAR signatures are base64 text in the DB (`docs/audit/inventory/DATABASE.md § 8` #12).

## Options

1. **Private Docker volume + authenticated streaming endpoint.** No new service. Single API instance only.
2. **S3-compatible object storage** (MinIO in docker-compose, any S3 in production) + authenticated endpoint that streams or redirects to a short-lived signed URL. Works with several API instances. One more container.

## Decision

Option 2, behind one small storage interface (`put`, `get stream`, `delete`). MinIO in `docker-compose.yml`. The bucket is private. No public bucket policy, ever.

**Metadata table `files`**: `id` (UUID), `tenant_id`, `owner_type` + `owner_id` (e.g. `JOB_ORDER`, `CUSTOMER_KYC`, `DAILY_COLLECTION`), `kind` (e.g. `ID_FRONT`, `SAF_BACK`, `SIGNATURE_CUSTOMER`), `original_name` (display only), `mime_type`, `size_bytes`, `sha256`, `storage_key`, audit columns, `deleted_at`.

**Upload rules (server)**
- `storage_key` = `{tenant_id}/{file id}`. The client's file name is never used as a path.
- MIME type is detected from the file's magic bytes, not from the extension or the request header.
- Allow-list per `kind`. KYC and JO evidence: JPEG, PNG, PDF. Delivery documents: add XLSX, DOCX, CSV. IBAS exports (`IBAS_EXPORT`): CSV or XLSX, 20 MB, read from the workbook's first worksheet. Tenant logos (`TENANT_LOGO`, 2026-12-02): PNG or JPEG only, 2 MB (no SVG: it can carry script); readable by every signed-in user of the tenant, since the shell shows it to all roles.
- Limit 10 MB per file (legacy limit, `docs/audit/crm/API-INTEGRATIONS.md § 5`).
- The upload endpoint checks the caller may update the owner record (same rule as the owner's module in [0003](0003-roles-and-permissions.md)).

**Download**
- `GET /files/:id`: global JWT guard, tenant scope check, and module read permission on the owner record.
- Response headers: `Content-Disposition: attachment` (inline only for images and PDF), `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.

**Delete**
- Soft delete only (`deleted_at`). The object stays in the bucket until a retention purge.
- The purge runs after the DB transaction commits, never before (fixes `docs/audit/inventory/TECHNICAL-DEBT.md § P1-13`).

**Signatures**
- Stored as PNG files (`kind = SIGNATURE_*`), not base64 columns.

**Import**
- Every legacy file is copied into the bucket and gets a `files` row.
- Legacy path columns are not carried. Missing files and orphaned files are listed in the import report.

## Consequences

- No file is reachable without a logged-in user who can see its owner record.
- Inventory JO attachments that were overwritten by a same-name upload are already lost. Import can only flag JOs whose attachment rows point to the same file.
- One more service in docker-compose (MinIO).

## Questions for you

- **Q0006-1:** How long must KYC documents (IDs, billing proofs, SAFs) and finance attachments be kept after the customer leaves or the deal is cancelled? Is there a regulatory requirement (e.g. the Philippine Data Privacy Act)? Until answered: keep everything, purge nothing.
- **Q0006-2:** Must KYC files be encrypted at rest beyond the storage provider's default?
