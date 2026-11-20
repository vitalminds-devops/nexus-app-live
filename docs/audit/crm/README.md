# MyFiNet CRM: System Audit

| | |
|---|---|
| **Repository** | `myfinet-crm` (CRM) |
| **Revision audited** | `6b29bdc69a1b6f7d0b1aa3538ee34b2620b2320f` (branch `main`, last commit 2026-10-29) |
| **Audit date** | 2026-11-11 |
| **Audit type** | Read-only static review of source, schema, and configuration. No application code was run, no database was queried, and no services were started or stopped. |
| **Purpose** | Input for consolidating CRM, Inventory, and Verifi into one unified platform |

## Scope exclusions (by request)

These areas are intentionally **not documented**. They appear only where an in-scope module depends on them:

- The `ibas_data` table, its import process, and its pages (`/ibas-data`, `/ibas-data-summary`, the Churn dashboard data).
- The **Main Dashboard** ("KPI Overview": `src/app/dashboard/MainDashboardPage.tsx`, `src/app/dashboard/main/**`, `/api/dashboard/main/*`).
- **Subscriber management** (`/subscribers/**`, `subscribersController.js`). The `subscribers` table is mentioned only as a foreign-key dependency.

## Finding labels

| Label | Meaning |
|---|---|
| **CONFIRMED** | Seen directly in source, schema, or config. A `file:line` reference is given. |
| **INFERRED** | Reasoned from code paths or naming, but not executed or verified at runtime. |
| **UNKNOWN** | Cannot be determined from this repository (for example, production DB state or the other applications). |

The Inventory and Verifi repositories were **not** available. Statements about them are limited to what this CRM's code reveals.

---

## Executive summary

The CRM is a **Next.js 15 / React 19 (TypeScript)** frontend and a separate **Express 4 (Node.js ESM, JavaScript)** REST API on **PostgreSQL**. It is deployed as two Docker containers. It supports an ISP's (MyFi) sales-to-installation pipeline and its Business Center operations, mainly for Oriental Mindoro (Philippines):

- **Sales pipeline:** lead/close-deal capture (Call Card Tracker), then sales verification, then OMD validation, then CX confirmation, then a Job Order for dispatch.
- **Call center:** inbound communication logs (which can spawn Job Orders), outbound ADS/PDS call-outs, post-install/post-repair surveys, customer-experience logs, and inquiries.
- **Collections:** payment logs, IBAS audit-trail CSV import, and daily reconciliation with verify/approve sign-off.
- **Field and network:** modem pull-outs, NAP port registry with map, and outage logs.
- **Management:** sales, business-center, and dispatch dashboards; 15+ Excel reports; activation targets; plan points.
- **Administration:** users, partners (tenants), teams, freelance agents, and per-role module permissions.

The application is **coupled to the Inventory system (MSP-IVS)** in four ways:

1. A direct read-only **MySQL** connection to the Inventory database.
2. An **API-key** endpoint that Inventory calls to update CRM job orders.
3. An outbound **SSO token** mechanism.
4. An **implicit, undocumented write path**: dispatch/activation status on CRM `job_orders` is never written by CRM code, so it must come from outside the CRM.

No Verifi integration exists in the code.

## Documentation index

| Document | Contents |
|---|---|
| [SYSTEM-OVERVIEW.md](SYSTEM-OVERVIEW.md) | Stack, architecture diagram, repo layout, entry points, configuration, deployment, tests |
| [FEATURES.md](FEATURES.md) | Feature inventory: pages, endpoints, tables, roles, limitations per module |
| [DATABASE.md](DATABASE.md) | Tables, keys, constraints, relationships (ER), identifiers, ownership, deletion, migrations |
| [API-INTEGRATIONS.md](API-INTEGRATIONS.md) | Full endpoint catalogue, external integrations, file storage, cross-app dependencies |
| [AUTH-PERMISSIONS.md](AUTH-PERMISSIONS.md) | Login/session, user model, roles, permission layers, route protection, security risks |
| [WORKFLOWS.md](WORKFLOWS.md) | End-to-end business workflows with Mermaid diagrams and status transitions |
| [DEPENDENCIES.md](DEPENDENCIES.md) | npm packages and versions, runtime/infra dependencies, unused packages |
| [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md) | Prioritized defects, risks, and dead code |
| [MIGRATION-READINESS.md](MIGRATION-READINESS.md) | Integration assessment, overlap, reuse, risks, recommended migration order |

## Key findings

1. **One record drives the sales workflow.** A single `call_card_tracker` row moves through `current_stage` = Sales Agent → OMD → CX → Dispatch. All transitions go through one endpoint, `PUT /api/call-card-tracker/:id` (`server/services/callCardService.js:641-874`). CONFIRMED
2. **The CRM does not own the dispatch lifecycle.** No CRM UI or code path writes `dispatch_status` progress (Dispatched / FOC Installed / Activated) or `datetime_of_dispatch/completion/activation` on existing job orders. The data is consumed by reports and dashboards, so it is written by another system, most likely Inventory. The mechanism is UNKNOWN.
3. **Identity is CRM-local.**
   - There is one `users` table with a CHECK-constrained `role` (7 roles) and a single `partner_id` tenant.
   - The "MYFI" super-tenant is recognized **by partner name** (`server/utils/accessPolicy.js:4`).
   - About 35 foreign keys reference `users.id`.
   - There is no UNIQUE constraint on `users.email` or `users.username` in the schema dump. CONFIRMED
4. **Authorization is layered but inconsistent.**
   - Six mechanisms are involved: JWT, URL policy, module deny-lists, per-route roles, row-access checks, and SQL-rewriting tenant scoping.
   - Role definitions live in at least 6 places.
   - Several write endpoints have no role check: teams, freelance agents, plan points, dispatch call logs, survey logs, and payment-summary uploads. CONFIRMED
5. **Two databases, plus one more written externally.** The CRM uses PostgreSQL (its own) and the Inventory MySQL (direct read). CRM partner IDs are **assumed identical** to Inventory partner IDs (`server/routes/inventoryMonitoringRoutes.js:67`).
6. **There is no audit history.** Status changes overwrite in place, records are hard-deleted, and deleting a subscriber cascades to payment and call logs. CONFIRMED
7. **There are no notifications, background jobs, queues, or webhooks.** Everything is request-driven. CONFIRMED
8. **Migration tooling is ad hoc.**
   - The schema is a `pg_dump` snapshot plus 4 hand-applied SQL files.
   - No migration-tracking table is in use.
   - 4 tables queried by the code have no DDL in the repo (`provinces`, `cities`, `barangays`, `activation_targets_settings`). CONFIRMED

## High-risk integration concerns

| # | Concern | Evidence | Label |
|---|---|---|---|
| H1 | Uploaded KYC documents (IDs, billing proofs, SAFs) and finance attachments are served **publicly without authentication** at `/uploads` | `server/server.js:94-95` | CONFIRMED |
| H2 | Path traversal in file delete: `DELETE /api/client-requirements/upload/:filename` joins a URL parameter into a filesystem path without sanitizing it | `server/controllers/clientRequirementsController.js:345-357` | INFERRED (high confidence) |
| H3 | Every new user's initial password equals their username (`firstname+lastname`). It is returned in plaintext and no change is forced. Login rate limiting is disabled. | `server/controllers/userController.js:211-260`; `server/routes/authRoutes.js:4` | CONFIRMED |
| H4 | Unknown external writer for job-order dispatch status and timestamps. Consolidation must identify and preserve or replace this channel. | absence of writers; `server/controllers/jobOrdersController.js:444,536` comments | CONFIRMED absence / UNKNOWN mechanism |
| H5 | The DB trigger and the API apply **conflicting** call-card transitions when a job order is Cancelled, Full Nap, or Rescheduled. The trigger is registered twice. | `server/db/migrations/msp_crm_schema.sql:4309,4390`; `jobOrdersController.js:462-491` | CONFIRMED |
| H6 | Cross-database coupling: the Inventory `job_orders.cct_jo_id` points back to the CRM, and partner IDs must match across both DBs | `server/routes/inventoryMonitoringRoutes.js:18,67` | CONFIRMED |
| H7 | Hardcoded fallback secrets for the JWT (Next middleware), SSO, and the DB password. The SSO token-validation endpoint is unauthenticated. | `middleware.ts:30`; `server/controllers/ssoController.js:10`; `server/config/database.js:15`; `server/routes/sso.js:16` | CONFIRMED |
| H8 | Integer serial IDs start at 1 in every table. They will collide when merged with other applications' data. | `msp_crm_schema.sql` sequences | INFERRED |
| H9 | The finance sign-off (verify, then approve) is enforced **only in the UI** | `server/controllers/dailyPaymentSummaryController.js:822-929` | CONFIRMED |
| H10 | The frontend imports backend modules directly (`server/utils/accessPolicy.js`, `roleRoutes.json`), which couples the tiers | `src/lib/rbac.ts:1-2`, `src/components/layout/RouteProtection.tsx:8` | CONFIRMED |

## Open questions (summary)

The full prioritized list is in [MIGRATION-READINESS.md § Unresolved questions](MIGRATION-READINESS.md#11-unresolved-architecture-questions).

1. Which system writes `job_orders.dispatch_status` and the dispatch, completion, and activation timestamps into the CRM database, and by what channel (direct DB access, a service, or manual)?
2. Is the CRM or Inventory the system of record for job orders, partners, teams, and subscribers?
3. Does MSP-IVS actually use `/api/sso/validate-token`? The CRM UI never initiates SSO.
4. Do the live database's constraints match the dump? Specifically: unique `users.email`, unique `payment_logs.or_number`, the existence of the location tables, and the duplicate trigger.
5. Should the CX role have access to the `/cx-confirmation` page? Today `roleRoutes.json` excludes it.
6. What is the retention and privacy requirement for uploaded KYC documents?
7. Where does Verifi fit relative to OMD validation and client requirements? No Verifi code reference exists.

## Audit gaps

- The live database schema and data were not inspected. Drift from `msp_crm_schema.sql` is UNKNOWN.
- No code was executed. Runtime behaviour marked INFERRED was not reproduced.
- `dashboardController.js` (11.5k lines) and `reportsController.js` (4.8k lines) were mapped by route and table, not line-by-line.
- The `port_utilization` table has no backend references, and its purpose was not audited.
- Reverse proxy, TLS, backup, and hosting configuration are not in the repository.
