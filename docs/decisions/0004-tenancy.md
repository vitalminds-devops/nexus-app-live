# 0004: Tenancy

**Status:** PROPOSED (what a legacy "partner" is must be confirmed)

## Context

**CRM partners.** Table `partners`, seeded with fixed IDs 1=JK2L2, 2=MYFI, 3=ICE, 4=Optimus (`docs/audit/crm/DATABASE.md § 2.1`). Each user has one `partner_id` (`docs/audit/crm/AUTH-PERMISSIONS.md § 2.5`).
- Only `users` and `job_orders` carry a partner. Call cards and clients inherit it through `call_card_tracker.agent → users.partner_id` (`docs/audit/crm/DATABASE.md § 6`).
- "MYFI" is the privileged home organization, recognized **by name** (`partner_name.trim().toLowerCase() === 'myfi'`). A NULL partner is also organization-wide (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2`).
- Non-MYFI users may only be Sales Admin or Sales Agent and see a reduced sidebar (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.3`).
- JOs created by CX and by modem pull-out get no `partner_id` (`docs/audit/crm/TECHNICAL-DEBT.md § P2` D13).
- Scoping is done by regex-rewriting SQL (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2`).

**Inventory partners.** Own `partners` table with its own auto-increment IDs. `MYFI` was seeded as id 1 and backfilled into all technicians, teams, JOs and logs (`docs/audit/inventory/DATABASE.md § 8` #10). The CRM id lives in `crm_partner_id`: nullable, not unique, validated against CRM on write (`docs/audit/inventory/DATABASE.md § 2.1`). Users, technicians, teams, JOs and dispatch logs carry an Inventory `partner_id` (`docs/audit/inventory/DATABASE.md § 3`). Partner scoping exists in only 2 of 4 Monitoring lists (`docs/audit/inventory/TECHNICAL-DEBT.md § P1-5`).

**Do the IDs match?** No.
- The CRM code assumes CRM and Inventory partner IDs are identical (`docs/audit/crm/DATABASE.md § 3` implicit relationships; `inventoryMonitoringRoutes.js:67`).
- The Inventory audit refutes this. IDs are independent and translated through `crm_partner_id` on every CRM write (`docs/audit/inventory/MIGRATION-READINESS.md § Appendix A` Q4).
- MYFI is CRM id 2 and Inventory id 1. So the CRM Dispatch Monitoring page, which filters Inventory rows by the CRM `partner_id`, very likely shows partner users the wrong partner's rows (INFERRED from the two audits together).

**What a partner is.** Both audits show partners acting as companies that work **inside** MyFi's operation:
- MyFi dispatchers assign MyFi's job orders to partner teams (`docs/audit/inventory/WORKFLOWS.md § W5`).
- Partner technicians and teams belong to a partner (`docs/audit/inventory/DATABASE.md § 2.1`).
- MyFi staff see all partners' data (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2`).
- Partner staff are limited to sales roles (CRM) or a Monitoring view (Inventory).

That looks like subcontractors and resellers of one ISP, not separate MSPs. The audits do not state this outright. INFERRED.

`CLAUDE.md` defines a tenant as "one row per MSP" with Super Administrators "platform-wide (no tenant)".

## Options

A. **Each legacy partner becomes a tenant. MYFI users become `SUPER_ADMIN`.**
- Breaks the daily workflow: a MyFi dispatcher would have to assign a job order to another tenant's team, which tenant isolation forbids.
- Makes every MyFi staff member (agents, dispatchers) a platform super-user.

B. **MyFi becomes one tenant. Legacy partners become `partners` rows inside that tenant.**
- A user with `partner_id = NULL` sees the whole tenant (today's MYFI behaviour, without the name check).
- A user with `partner_id` set sees only rows of that partner (today's partner scoping).
- `SUPER_ADMIN` is reserved for the platform operator, who runs Nexus for several MSPs.

C. **Option B, plus a tenant flag allowing a tenant to see other tenants.** Not needed by anything in the audits.

## Decision (proposed)

Option B.

- **Tenant:** one row per MSP. The first tenant is MyFi. Name, branding, service area, timezone (`Asia/Manila`) and plan catalogue are data on the tenant (`CLAUDE.md § Core data model`).
- **Partner:** table `partners` (`tenant_id`, `name` unique per tenant, `legacy_crm_id`, `legacy_inventory_id`). One partner per legacy CRM partner. Inventory partners are merged into it through `crm_partner_id`.
- The legacy MYFI partner row is **not** imported as a partner. Its users get `partner_id = NULL`. Its JOs get `partner_id = NULL` (MyFi's own crews). Nexus has no "MYFI" special case anywhere in code.
- **Scoping, in the API layer:**
  - `SUPER_ADMIN`: no tenant filter.
  - Everyone else: `WHERE tenant_id = :caller_tenant`.
  - If the caller has `partner_id`: also `AND partner_id = :caller_partner` on partner-owned tables (`job_orders`, crews, technicians, leads via agent).
  - The tenant and partner come from the authenticated user row, never from the request.
  - Implemented once as a Prisma query helper used by every tenant-owned repository. No SQL rewriting.
- **Partner on every JO.** `job_orders.partner_id` is set when the JO is assigned (dispatch) or created by a partner user. It is never silently NULL for a partner's work.

## Consequences

- No ID crosswalk survives cutover. Both legacy partner IDs are kept only in `legacy_id_map` for import and audit.
- Partner users get correct scoping in every list, report and export, not 2 of 4.
- Renaming a partner changes nothing about privileges.
- If you choose Option A instead, `partners` disappears from the data model, `job_orders.partner_id` becomes `tenant_id`, and cross-tenant dispatch needs its own design.

## Questions for you

- **Q0004-1:** Are JK2L2, ICE and Optimus independent MSPs that should each get their own white-label tenant, or subcontractors/resellers working inside MyFi's operation? Proposed: subcontractors (Option B).
- **Q0004-2:** Who holds `SUPER_ADMIN`? Proposed: only the platform operator's own staff, not MyFi employees. MyFi's CRM Admins become `ADMIN` of the MyFi tenant.
- **Q0004-3:** Inventory partners with `crm_partner_id` NULL, or two Inventory partners pointing to the same CRM partner: merge, or keep separate? (Needs a look at live data.)
- **Q0004-4:** Is the CRM Dispatch Monitoring page actually showing partner users the wrong partner's rows today (ID mismatch above)? Not needed for Nexus, but it tells us whether reports built on that page are trustworthy.
