# 0003: Roles and permissions

**Status:** PROPOSED (three legacy roles do not fit the 7 Nexus roles)

## Context

**CRM roles.** `Admin`, `Sales Agent`, `Sales Admin`, `OMD`, `CX`, `BC Officer`, `Dispatch`, held in a DB CHECK and defined in at least six places (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.1`). Two role-like strings exist only in code: `'Agent'` and `'System'` (API-key principal) (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.1`).
- `authorize()` silently treats CX and BC Officer as equivalent (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.1`).
- Admin, Sales Admin and OMD can all do sales verification, OMD validation and CX confirmation. CX itself is excluded from the CX page (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.3`; `docs/audit/crm/TECHNICAL-DEBT.md § P2` D14).
- Sales Agents are limited to their own cards and cannot set workflow fields (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2` row access).
- Non-MYFI partner users may only be Sales Admin or Sales Agent (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.3`).
- Admins can narrow each role at runtime with per-role module deny-lists (`role_permissions`, 18 modules) (`docs/audit/crm/AUTH-PERMISSIONS.md § 3.2`).

**Inventory roles.** Staff: `Admin`, `Warehouse`, `Dispatch`, `BC Officer`, `CX`, `Partner`, `Viewer`. Technicians log in through a separate guard and table (`docs/audit/inventory/AUTH-PERMISSIONS.md § 3.1`). The effective role × module matrix is in `docs/audit/inventory/AUTH-PERMISSIONS.md § 3.3`. CX and Partner see only Monitoring (`docs/audit/inventory/SYSTEM-OVERVIEW.md § 4.3`). Many writes have no role check at all (`docs/audit/inventory/AUTH-PERMISSIONS.md § 3.4`).

**Nexus roles** are fixed in `CLAUDE.md § Roles`: `SUPER_ADMIN`, `ADMIN`, `SALES_SUPPORT`, `DISPATCH`, `BC_OFFICER`, `TECHNICIAN`, `INVENTORY_STAFF`.

## Options

A. **Squeeze every legacy role into the 7.** Sales Agent → `SALES_SUPPORT` would give agents verify/validate power they never had. Partner and Viewer have no home.
B. **Add the missing roles** (`SALES_AGENT`, and `VIEWER` if still needed). Treat Inventory "Partner" as a partner scope on a normal role, not a role. Requires a `CLAUDE.md` change.
C. **Keep 7 roles, add per-user permission grants.** Most flexible. Brings back the layered, hard-to-audit model the CRM audit warns about (`docs/audit/crm/TECHNICAL-DEBT.md § P3` D29).

## Decision (proposed)

Option B. Roles stay coarse. Partner restriction is a data scope (`users.partner_id`, see [0004](0004-tenancy.md)), not a role.

### Legacy role → Nexus role

| System | Legacy role | Nexus role | Fit | Notes |
|---|---|---|---|---|
| CRM | Admin | `ADMIN` | Good | Admin of the MyFi tenant. Not `SUPER_ADMIN` (see 0004). |
| CRM | Sales Admin | `SALES_SUPPORT` | Good | Loses user and partner management (now `ADMIN` only). |
| CRM | OMD | `SALES_SUPPORT` | Good | Legacy already let Sales Admin and OMD do the same steps. Loses user and partner management. |
| CRM | Sales Agent | **`SALES_AGENT` (new)** | **Does not fit** | Own records only, no workflow fields. `SALES_SUPPORT` would be a privilege escalation. |
| CRM | CX | `BC_OFFICER` | Good | Matches the legacy `authorize()` equivalence and module access. Gets the CX confirmation step it was denied by the page map. |
| CRM | BC Officer | `BC_OFFICER` | Good | |
| CRM | Dispatch | `DISPATCH` | Good | |
| CRM | `'Agent'` (code only) | — | Drop | Not a valid DB value. |
| CRM | `'System'` (API key) | — | Drop | API key retired ([0005](0005-auth.md)). |
| Inventory | Admin | `ADMIN` | Good | |
| Inventory | Warehouse | `INVENTORY_STAFF` | Good | |
| Inventory | Dispatch | `DISPATCH` | Good | Loses partner create/edit (now `ADMIN` only). |
| Inventory | BC Officer | `BC_OFFICER` | Good | |
| Inventory | CX | `BC_OFFICER` | Good | Same as CRM CX. |
| Inventory | Partner | **— (scope)** | **Does not fit** | Becomes the user's operational role (usually `DISPATCH`) with `partner_id` set, so they see only their partner's rows. |
| Inventory | Viewer | **`VIEWER` (new) or drop** | **Does not fit** | Read-only dashboards and reports. |
| Inventory | Technician (separate guard) | `TECHNICIAN` | Good | Becomes a normal user row. |
| — | — | `SUPER_ADMIN` | New | No legacy equivalent. Platform operator accounts. |

One user has one role. A person who held different roles in the two systems (for example CRM CX and Inventory Warehouse) is resolved by hand at import. See DATA-MAPPING § Duplicate users.

### Role × module matrix

R = read, C = create, U = update, A = approve (verify, validate, confirm, sign off). "own" = only records the user created or is assigned to. Every role is also limited to its tenant (except `SUPER_ADMIN`) and, if `partner_id` is set, to its partner. Job-order status changes follow the transition table in [0002](0002-job-order-lifecycle.md).

| Module | SUPER_ADMIN | ADMIN | SALES_SUPPORT | SALES_AGENT* | DISPATCH | BC_OFFICER | TECHNICIAN | INVENTORY_STAFF | VIEWER* |
|---|---|---|---|---|---|---|---|---|---|
| Tenants and branding | RCU | R, U own | — | — | — | — | — | — | — |
| Users | RCU | RCU | R self | R self | R self | R self | R self | R self | R self |
| Partners | RCU | RCU | R | R | R | R | — | R | R |
| Job orders (core) | RCUA | RCUA | RCU | R own, C | RCU | RCU | R own | R | R |
| Sales pipeline (leads, verify, validate, confirm) | RCUA | RCUA | RCUA | R own, C, U own | R own, C | RCUA (confirm only) | — | — | R |
| KYC files | RCU | RCU | RCU | R own, C | R | RC | — | — | — |
| Dispatch, crews, technicians | RCU | RCU | R | — | RCU | R | R own | R | R |
| Contact attempts (dispatch call logs) | RCU | RCU | R | — | RC | RC | — | — | R |
| Technician portal (daily JOs, SAR, tool declarations) | R | R | — | — | R | — | R own, C, U own | R | — |
| Warehouse stock (materials, deliveries, transfers) | RCU | RCU | — | — | R | — | — | RCU | R |
| Usage encoding, modem pull-out | RCU | RCU | — | — | RCU | — | — | RCU | R |
| Terminated subscribers | RCU | RCU | — | — | — | RC | — | — | R |
| Business center logs (inbound, outbound, survey, CX, inquiries) | RCU | RCU | R | — | RC (inbound) | RCU | — | — | R |
| Collections (payments, IBAS audit trail, daily summary) | RCUA | RCUA | — | — | — | RCUA | — | — | R |
| NAP ports, outages | RCU | RCU | RCU (NAP) | — | RCU (NAP) | RCU | — | — | R |
| Dashboards, reports | R | R | R | R own | R | R | — | R | R |
| Settings (targets, plan points, reference data) | RCU | RCU | RC (targets) | — | — | — | — | — | — |

\* Only if Q0003-1 / Q0003-2 are answered yes.

Rules the server enforces in addition to the matrix:
- Collections: the approver must differ from the verifier, approval requires prior verification, and an edit after approval resets both (`docs/audit/crm/WORKFLOWS.md § 5.2`).
- Actor columns (`created_by`, `collector`, `user_id`) always come from the session, never from the request body (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D9).

Where it lives: role enum in `packages/shared` and as a Prisma enum (per `CLAUDE.md`). The matrix is one constant map in `packages/shared` (module → action → roles). The API's `@Roles()` decorators read from it. The web reads the same map to hide buttons. No per-tenant deny-lists in Phase 1 (see Q0003-3).

## Consequences

- Some users lose access they rely on today: Sales Admin/OMD user and partner admin; Inventory Dispatch partner admin; every Inventory staff user who could export reports or write data through unprotected routes (`docs/audit/inventory/AUTH-PERMISSIONS.md § 3.4`). The business must confirm before go-live (`docs/audit/crm/MIGRATION-READINESS.md § 8`).
- CX users gain the CX confirmation step that the CRM page map denied them.
- Role definitions exist once instead of six times.

## Questions for you

- **Q0003-1:** Add a `SALES_AGENT` role? Without it, agents must become `SALES_SUPPORT` and can verify their own deals. Proposed: yes.
- **Q0003-2:** Is Inventory's read-only `Viewer` role still used? If yes, add `VIEWER`. If no, drop it and convert those users by hand.
- **Q0003-3:** Do tenant admins need to narrow module access per role at runtime, like CRM `role_permissions` (CRM F27)? Proposed: no for Phase 1, fixed matrix.
- **Q0003-4:** Should one user be able to hold more than one role? Proposed: no.
- **Q0003-5:** Confirm the access losses listed under Consequences are acceptable.
