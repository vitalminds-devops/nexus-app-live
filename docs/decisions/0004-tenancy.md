# 0004: Tenancy

**Status:** ACCEPTED (2026-11-21)

## Context

**Legacy partners.** Both legacy systems have a `partners` table. Users and job orders carry a `partner_id`, and the home organization is recognized by name in code (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2`; `docs/audit/inventory/DATABASE.md § 2.1`). The CRM and Inventory partner IDs do not match (`docs/audit/inventory/MIGRATION-READINESS.md § Appendix A` Q4).

**Nexus is a product, not one company's system.** No legacy company, and no legacy partner, has a special place in Nexus.

## Decision

- **Tenant:** one row per MSP. Name, branding, service area, timezone and plan catalogue are data on the tenant (`CLAUDE.md § Core data model`). No company name appears in code, seeds or docs.
- **No partners.** Nexus has no `partners` table, no `partner_id` column and no partner scope. A tenant's users see the tenant's data, limited only by their role (0003).
- **Scoping, in the API layer:**
  - `SUPER_ADMIN`: no tenant filter.
  - Everyone else: `WHERE tenant_id = :caller_tenant`.
  - The tenant comes from the authenticated user row, never from the request.
  - Implemented once as a Prisma query helper used by every tenant-owned repository. No SQL rewriting.
- **`SUPER_ADMIN`** is held only by the platform operator's staff. A tenant's own administrators are `ADMIN` of that tenant.

## Consequences

- **Legacy import.** Only the legacy home organization's data is imported, into one tenant created for it at import. Users, technicians, teams and job orders that belong to any other legacy partner are **not** imported; their count is listed in the reconciliation report. Legacy partner tables and columns are dropped (DATA-MAPPING).
- Legacy partner-scoping defects (scoping in 2 of 4 lists, ID mismatch, JOs without partner) disappear with the concept.
- If a tenant later needs subcontractor crews with limited visibility, that is a new decision, not a revival of legacy partners.

## Amendments

- 2026-11-23: on warehouse reads (stock, serials, reels, movements, deliveries, recoveries, warehouse reference lists, serial lookup) a `SUPER_ADMIN` names the tenant with `tenantId`, which is required; other roles' `tenantId` is ignored. Collection days already work this way. Other reads are unchanged.
