# Nexus migration plan

The first Nexus launch starts with a clean tenant. Use the [Nexus progress report](PROGRESS-REPORT.md) for current launch readiness and next steps. The legacy migration details below document the earlier rollout plan.

## Foundation, Sales and Dispatch remediation rollout

1. Deploy Prisma migration `20261213010000_prospect_intent_hash` before starting the new API. It adds a nullable field and preserves the existing tenant/creator/submission uniqueness constraint. Earlier quick-add records retain their original submission ID and are recoverable through the scoped GET. Their POST replays return 409 because the original intent cannot be verified.
2. Drain old API writers before enabling quick-add or field outcomes on the new release. Roll out the API and web together, update direct field-outcome callers, and refresh open field forms. Requests from old clients that omit the attempt ID will receive 400 when submitting a valid outcome from Dispatched. For a Dispatched record with no consistent open attempt, verify its roster and schedule through the existing dispatch workflow before recording an outcome.
3. Rehearse on a synthetic tenant. Check session rotation and revocation after reactivation, prospect recovery and distinct submission, and stale attempt refusal with persisted history. Run all seven Compose rehearsals with private MinIO on the pinned candidate and record independent verification separately from launch acceptance.

Citation shorthand: `[C:FILE §x]` = `docs/audit/crm/FILE.md § x`, `[I:FILE §x]` = `docs/audit/inventory/FILE.md § x`.
Feature IDs: **C-F#** = CRM feature [C:FEATURES], **I-F#** = Inventory feature [I:FEATURES].

The web UI for every phase is planned in [WEB-UI.md](WEB-UI.md) (screens, build order, API gaps), with the visual language in [DESIGN-SYSTEM.md](../design/DESIGN-SYSTEM.md). It is built before Phase 7 because Cutover A needs the Phase 1–3 screens.

How and when users switch to Nexus is set in [0012](../decisions/0012-cutover-strategy.md) (proposed): Phases 1–2 run only as rehearsal imports; Phases 1–3 go live together at Cutover A; later phases go live one by one.

## Phase overview

```mermaid
flowchart LR
  P1["1. Foundation<br/>identity + job orders"] --> P2["2. Sales pipeline"]
  P2 --> P3["3. Dispatch & field"]
  P3 --> CA(["Cutover A"])
  P3 --> P4["4. Warehouse"]
  P3 --> P5["5. Business center & network"]
  P5 --> P6["6. Collections"]
  P4 --> P7["7. Dashboards & reports"]
  P5 --> P7
  P6 --> P7
```

## Phase 1: Foundation (identity + central job orders)

| | |
|---|---|
| **Modules** | Monorepo scaffold (`apps/web`, `apps/api`, `packages/shared`). `docker-compose.yml` (PostgreSQL, MinIO, api, web). Prisma + first migrations. Auth ([0005](../decisions/0005-auth.md)): login, refresh, logout, change password, first-login change, lockout, rate limits. Global JWT guard + `@Roles()` + `@Public()`. Tenant scoping helper ([0004](../decisions/0004-tenancy.md)). Tenants (`SUPER_ADMIN`). Users (`ADMIN`). Role enum + permission matrix in `packages/shared`, plus per-tenant role restrictions (`ADMIN`) ([0003](../decisions/0003-roles-and-permissions.md)). Customers (minimal). Job orders: create, list, detail, transitions, status history ([0002](../decisions/0002-job-order-lifecycle.md)). Number generator ([0009](../decisions/0009-business-numbers.md)). `legacy_id_map` + importer skeleton + reconciliation report. |
| **Depends on** | Q0003-1, Q0004-1 and Q0004-2 answered 2026-11-21. 0002 and 0009 accepted 2026-11-21. |
| **Data import** | Rehearsal only, from production snapshots, home organization only (other legacy partners' rows are skipped, [0004](../decisions/0004-tenancy.md)): users, technicians, customers (CRM `clients` + Inventory subscribers; CRM `subscribers` once Q0007-1 is answered), job orders + mapped status + `jo_dispatched_logs` as history. See DATA-MAPPING §1–3. |
| **Replaces** | C-F26 Users, C-F27 Roles (static matrix + narrow-only tenant restrictions), C-F28 Partners (dropped), C-F30 Account, C-F31 Auth and SSO. I-F1 Staff auth, I-F2 User admin, I-F3 (partners part, dropped). Job-order status core of C-F6 and I-F9. Retires the CRM API key, SSO, and the DB trigger. |
| **Tests required** | Auth (login, lockout, refresh rotation, reuse detection, forced change). Every transition in 0002 (allowed, wrong role → 403, wrong from-state → 409). Tenant isolation on every Phase 1 endpoint. Number generator under concurrency. |

## Phase 2: Sales pipeline

| | |
|---|---|
| **Modules** | Leads (call cards that are not close deals). Close deal → JO. Verification, OMD and CX queues (status queries). KYC uploads with private storage ([0006](../decisions/0006-file-storage.md)). Customers full ([0007](../decisions/0007-customer-identity.md)), account-number entry after activation. Sales teams, external agents ([0011](../decisions/0011-teams-and-workforce.md)). ISP providers. Plan catalogue. |
| **Depends on** | Phase 1. Q0007-1 (CRM `subscribers` DDL), Q0011-1, Q0006-1 (retention; until answered nothing is purged). |
| **Status** | 2026-11-21: built on the proposed defaults (external agents without login, purge nothing): plans, sales sources, ISP providers, sales teams, external agents, user workforce fields, leads + close deal, KYC upload/download/soft delete, queue filters (`status`, `holdReason`). **Open:** full customers and account-number entry (wait on Q0007-1, Q0007-2); the Phase 1 importer (waits on production schema introspection); web UI. |
| **Data import** | Rehearsal: call cards → leads/JOs, `client_requirements` files → bucket, teams, freelance agents, ISP providers, plans. |
| **Replaces** | C-F1 Call Card Tracker, C-F2 Sales verification, C-F3 OMD validation, C-F4 CX confirmation and JO creation, C-F5 Client requirements, C-F7 Sales Client, C-F29 Teams and freelance agents, C-F32 Reference data (ISP providers; locations as PSGC table). |

## Phase 3: Dispatch and field execution → Cutover A

| | |
|---|---|
| **Modules** | Crews and technicians. For-dispatch queue and crew assignment. Daily dispatch records with sequencing and municipality grouping (Monitoring). Contact attempts (call logs). Execution rules on transitions (crew, dates, NAP, serials as text). JO attachments. OSP job orders. Technician portal: today's JOs (leader or member), SAR form + PDF + signatures as files. Modem pull-out records (JO side). Remarks classifications. |
| **Depends on** | Phase 2. 0002 questions answered. Q0012-1. |
| **Implementation status** | Complete for the agreed Cutover A scope and verified locally. Dispatch, crews, monitoring, contact attempts, attachments, modem pull-out, and technician Today are implemented in the API and UI-3. Cutover A uses the tenant-named Nexus folio SAR with private signatures and current-crew scoping. The latest signed SAR prefills usage for authorized staff. Manual encoding remains available without a signed SAR. OSP job orders use the standard create flow, and `osp_task_1..11` are deferred beyond Cutover A. |
| **Production cutover** | Pending. The legacy migration rehearsal was excluded from this implementation task. Before go-live, profile the remaining legacy value lists and complete the final Phase 1–3 data import and production switchover. Freeze the legacy apps read-only and revoke Inventory's CRM database credentials as part of cutover. |
| **Replaces** | C-F6 Job orders / Dispatch workspace, C-F17 Modem pull-out (record). I-F3 Technicians and teams, I-F7 For Dispatch (CRM), I-F9 Dispatched JOs, I-F10 Monitoring, I-F12 Modem pull-out (JO side), I-F16 Technician portal, I-F17 SAR, I-F20 Local subscribers. |

## Phase 4: Warehouse

| | |
|---|---|
| **Modules** | Units, categories, materials, stock locations. Ledger + balances ([0008](../decisions/0008-inventory-stock-model.md)). Deliveries, transfers, usage encoding (with stock checks), pull-out and terminated-subscriber stock movements, adjustments. Tools and technician declarations. Inventory summary. Job-order serial fields become FKs to `serials`. |
| **Depends on** | Phase 3. Warehouse targets Cutover A (Q0012-2 answered 2026-12-11). |
| **Status** | 2026-11-21: core built: units, categories, materials (SERIALIZED / REEL / BULK), stock locations, ledger + non-negative balances, deliveries, transfers, usage with stock checks and reversal (sets/clears `materials_encoded_at`), BULK adjustments, balance / movement / serial / reel views, crew stock location. 2026-11-21 (later): modem pull-out receipt, terminated-subscriber recoveries, tools and technician declarations (multipart, ≥ 1 attachment, 20 MB). Later the same day: delivery documents (images, PDF, XLSX/XLS, DOCX, CSV, type checked from the bytes), JO `modem_serial_id` / `bundle_box_serial_id` linked at usage when the installed serial matches the JO text (cleared on reversal), inventory summary `GET /stock/summary` (usable stock by location type + non-usable serials by status; legacy columns were UNKNOWN). **Open:** legacy `sn_status` values to profile at import (data, not code); declaration idempotency token (legacy 30-minute cache) not ported; summary Excel export (Phase 7 background reports). 2026-11-23: web UI built (UI-4); usage encoding, pull-out receipt and technician declarations come with UI-3. New API routes for it: `POST /serials/lookup` (batch exact match by serial or MAC), transfers by number (`serialNos` / `reelNos` on `POST /transfers` items, with per-number 409 rejections), and `tenantId` on warehouse reads for SUPER_ADMIN. Browser verification done 2026-11-23 against `nexus_test`; it found and fixed four web bugs (stock adjustment and recovery customer search sent a `tenantId` the API rejects, delivery location picker offered non-warehouse locations, filter selects rendered full width). Final review fixes the same day: serial search ignores case, JSON body limit 1 MB (2,000-serial deliveries). **Decided:** 2026-11-23: BC officers keep no Warehouse access (user decision). They hold TERMINATED_SUBSCRIBERS RC, so their way to record recoveries is a Business center entry in UI-5; until then admins and inventory staff record them in Warehouse → Recoveries. **Open:** Rate limits: `POST /serials/lookup` has its own 600/min limit (global default 120/min). Signed-in callers are tracked per user, so a proxy does not merge them; login is tracked per `req.ip` + login name, and `trust proxy` is not set, so behind a reverse proxy every login shares the proxy's IP part. Decide the proxy setting at deployment. 2026-11-24: Usage tab with undo, `GET /usages`, reversal reason. |
| **Data import** | Materials, locations, serials, reels, opening-balance movements from frozen legacy counters, tools and declarations. See [Warehouse cutover checks](WAREHOUSE-CUTOVER.md) for confirmed rules, unresolved mappings and reconciliation. |
| **Replaces** | I-F4 Master data, I-F5 Deliveries, I-F6 Transfers, I-F11 Usage, I-F12 Modem pull-out (stock side), I-F13 Terminated subscribers, I-F15 Tools and declarations, I-F19 Inventory summary. |

## Phase 5: Business center and network

| | |
|---|---|
| **Modules** | Communication logs (inbound) with the service-type/concern/action/status matrix and JO spawning. Outbound ADS/PDS logs. Survey logs (PIS/PRS, eligibility checked on the server, one per JO per type). CX logs (all 13 categories). Inquiries. ADS/PDS lists. NAP port registry + map (geocode proxy behind auth). Outages. |
| **Depends on** | Phase 3 (JOs), Phase 2 (customers). Subscriber status codes (Q0007-1). |
| **Status** | 2026-11-22: built on the proposed defaults (customer status gains `ADS` / `PDS` per 0007; the full subscriber code list still waits on Q0007-1). Per-tenant log options (channels, concerns, actions, CX categories) carry the inbound matrix as data: a concern lists allowed actions per service type, an action may force `FOR_JO`. Communication logs (create, update, `FOR_JO` opens a JO in the same transaction via the JO service; a log that opened a JO cannot leave `FOR_JO`). Outbound ADS/PDS call-outs (call type must equal the customer status), surveys (eligibility on the server, ratings iff contacted, one per JO per type), CX logs, inquiries (client = customer, non-client = name); these four are append-only. ADS/PDS lists = `GET /customers?status=`. Outages (BC and admins write; resolved = `resolved_at`; area is free text). Dispatch creates inbound logs only. **Deferred by request (2026-11-22):** the NAP port registry, map and geocode proxy (C-F18) are not built; outages have no NAP link. **Open:** the legacy value lists (9 channels, 20 concerns, actions, 13 CX categories, outbound outcomes) to load per tenant from production; survey rating labels (stored as a 9-int array); outage delete not ported (resolve instead); web UI. |
| **Data import** | `technical_logs`, `non_technical_logs`, outbound, survey, CX logs, inquiries, NAP ports (CRM + Inventory `naps`), outages. |
| **Replaces** | C-F8 Inbound logs, C-F9 Outbound, C-F10 Survey, C-F11 CX logs, C-F12 Inquiries, C-F16 Car Crew lists, C-F18 NAP ports, C-F19 Outages. |

UI-5 now covers the seven requested Business Center and Outages workflows. The [Phase 5 cutover checks](BUSINESS-CENTER-CUTOVER.md) record values confirmed from the workspace schema and the decisions still needed before import.

## Phase 6: Collections

| | |
|---|---|
| **Modules** | Payments (collector from the session, OR number unique per tenant). IBAS audit-trail import, CSV or XLSX (row-hash de-duplication, one transaction). Daily reconciliation with server-enforced verify → approve, approver ≠ verifier, reset on edit, lock after approval. |
| **Depends on** | Phase 2 (customers). Q0006-1. CRM Q12 (meaning of IBAS codes 191/189/162) [C:MIGRATION-READINESS §11]. |
| **Status** | 2026-11-22: built. Payment types (with `requires_bank`), banks and IBAS codes are per-tenant `log_options` (lists and code meanings not in the audit; Q12 open). Payments: collector from the session and kept on edit, net of EWT computed on write (2 % / 7 % on the VAT-exclusive base), OR number unique per tenant among live payments, soft delete by admins. IBAS import: CSV, and since 28 December 2026 the first worksheet of an XLSX (legacy accepted XLSX but parsed it as CSV), header aliases from the legacy columns, all rows in one transaction, `row_hash` unique per tenant so a re-import adds nothing, source file kept privately, whole source row kept as JSON. Daily reconciliation `/collection-days/:date`: system (net), IBAS and manual totals with match flags (no tally gate, legacy did not block either); verify then approve by a different user (server + CHECK); any change to the day (payments, IBAS rows, manual total, evidence) clears verification; an approved day is locked until an admin reopens it (clears both, audited). Fixed on the way: the DB session is pinned to UTC (the pg adapter sent timestamps without an offset). **Open:** confirm the IBAS export headers against a real file; XLSX import and a background job runner (Phase 7); manual CRUD of audit-trail rows (legacy had it; not ported); Excel export of a day (Phase 7 reports); web UI. |
| **Data import** | Payments (duplicate OR numbers resolved first), audit-trail rows (parsed, de-duplicated), daily summaries + attachments. |
| **Replaces** | C-F13 Payment logs, C-F14 IBAS audit trail, C-F15 Daily collection logs. |

UI-6 now closes the web UI item above. See the [Collections cutover checks](COLLECTIONS-CUTOVER.md) for the remaining legacy reference checks and staging rehearsal.

## Phase 7: Dashboards, reports, targets

| | |
|---|---|
| **Modules** | Sales, business-center and dispatch dashboards on Nexus data (no cross-DB reads). Excel reports generated by a background job, role-checked and tenant-scoped. Activation targets (rows per product). Plan points on the plan catalogue. |
| **Depends on** | Phase 3–6 data for staging reconciliation. CRM `ibas_data` and the churn dashboard have a separate audit and decision. |
| **Status** | API built. Dashboards aggregate Nexus data by business day in the tenant timezone and follow module permissions. `POST /reports` queues a job. An in-process worker (Postgres `FOR UPDATE SKIP LOCKED`, stale jobs requeued) builds and privately stores the Excel workbook, with a 200,000-row cap. Each of the 18 report types needs read access to its source module. Date-based reports accept up to 366 inclusive days. Activation targets are rows by month, plan family and source. Sales Support creates rows and administrators can update counts. Plan points are `plans.points` (Phase 2). See [Reporting cutover](REPORTING-CUTOVER.md) for legacy workbook differences and deferred reports. |
| **Web UI** | Dashboard, Reports and Settings → Activation targets are built. Plan points already live in Settings → Reference data → Plans. See [Reporting cutover](REPORTING-CUTOVER.md) for workbook and staging acceptance. |
| **Data import** | Activation targets. Confirm the authoritative legacy store, SME source, and crosswalk for the expanded rows before staging rehearsal. |
| **Replaces** | C-F20 Sales dashboard, C-F21 Business Center dashboard, C-F22 Dispatch Monitoring dashboard, C-F23 Reports, C-F24 Activation targets, C-F25 Plan points. I-F18 Dashboard, I-F19 Reports (rest). |

## Not planned

| Item | Why |
|---|---|
| I-F8, I-F14 | Out of scope by request |
| CRM `ibas_data`, Main Dashboard, Churn dashboard, Subscriber management pages | Excluded from the CRM audit [C:README §Scope exclusions]. Need their own audit before planning. |
| Verifi | Out of scope (`CLAUDE.md`) |
| Email notifications, self-service password reset, MFA | Neither legacy system has them [C:WORKFLOWS intro], [C:AUTH-PERMISSIONS §1]. Later. |

## Legacy defects not to carry over

Each row: legacy defect → what Nexus does instead.

### From the CRM [C:TECHNICAL-DEBT]

| ID | Defect | Nexus |
|---|---|---|
| D1 | `/uploads` served publicly (KYC, finance) | Private bucket, authenticated `GET /files/:id` (0006) |
| D2 | Path traversal in file delete | Files addressed by UUID; no client path ever touches storage |
| D3 | Initial password = username, returned in plaintext; no login rate limit; password change without current password | Random temp password, forced change, throttling + lockout, current password required (0005) |
| D4 | Hardcoded fallback secrets | Required env vars, fail at startup |
| D5 | Fake transactions through the pool; inbound JO creation not atomic | Prisma interactive transactions; one transaction per command |
| D6 | Trigger and API disagree on side effects; trigger registered twice | No triggers; one transition table (0002) |
| D7 | Subscriber delete cascades to payments; hard deletes; no history | Soft delete; no cascades on business data; status history |
| D8 | Daily sign-off enforced only in UI | Server-side ordering and segregation of duties (Phase 6) |
| D9 | Actor fields from request body | Actor always from the session |
| D10 | Write APIs without role check | Every method has `@Roles()`; global guard |
| D11 | No UNIQUE on email, username, OR number | Unique constraints (citext; per tenant for OR) |
| D12 | MAX+1 JO numbers with a retry that can never succeed | Locked sequence (0009) |
| D13 | JOs without partner | Partners dropped ([0004](../decisions/0004-tenancy.md)) |
| D14 | CX excluded from CX Confirmation | Matrix grants it (0003) |
| D15 | CX save erases remarks | Remarks are a note on each history row, never overwritten |
| D16, D17 | Lists capped at 1,000/50/100 rows, filtered in the browser | Server-side pagination and filtering |
| D18 | Duplicate JO when a card re-enters For Installation | One JO per deal; it moves back instead (0002) |
| D19 | Survey ratings survive a switch to Uncontacted | Ratings required iff Contacted, cleared otherwise |
| D20 | Audit-trail import: no dedup, no transaction, xlsx parsed as CSV | Row hash, one transaction, real parsers |
| D21 | KYC delete uses wrong columns, orphans files | `files` table with owner reference |
| D22 | Dead locations API, missing seed, missing tables | PSGC table seeded by migration |
| D23 | Page access and API access disagree | One matrix in `packages/shared` read by both |
| D24 | Status vocabulary drift | Enums in `packages/shared` + Prisma |
| D25 | Workflow never reaches Completed | Terminal statuses defined (0002) |
| D26 | Reports ignore date range | Report parameters validated and tested |
| D27 | Idle pool error kills the process | Prisma connection handling; health check |
| D29 | Roles defined in six places; frontend imports backend | One definition in `packages/shared`; web talks to API over HTTP only |
| D30 | Tenant scoping by regex SQL rewrite | Scoping helper on Prisma queries (0004) |
| D31 | `dispatch_status` without DB constraint | Prisma enum |
| D32 | No migration tracking | `prisma migrate` only |
| D33 | No CI, backend not linted, thin tests | CI with lint, typecheck, tests from Phase 1 |
| D34 | Inconsistent envelopes, `error.message` leaked | One error filter; no internals in responses |
| D35 | Locations hardcoded to Oriental Mindoro | Tenant `service_area` + PSGC table |
| — | Tokens in `localStorage`, no revocation [C:AUTH-PERMISSIONS §7 S8] | Memory access token + HttpOnly refresh cookie (0005) |
| — | Broad CORS with credentials [C:AUTH-PERMISSIONS §7 S11] | Single allowed origin |
| — | Unauthenticated `GET /api/isp-providers` and geocode proxy [C:AUTH-PERMISSIONS §7 S12] | Behind the global guard |
| — | Security logger writes request bodies (passwords) [C:AUTH-PERMISSIONS §6] | Redact secrets in logs |

### From Inventory [I:TECHNICAL-DEBT]

| ID | Defect | Nexus |
|---|---|---|
| P1-1 | Writes, inserts and deletes rows in another app's database | One database; no cross-app DB access |
| P1-2 | Non-atomic cross-DB writes | Single DB transaction per command |
| P1-3 | Write endpoints with no role check (including delete any JO) | `@Roles()` on every method; no JO hard delete |
| P1-4 | Reports role middleware never applied | Guard per method; tested |
| P1-5 | Partner scoping in 2 of 4 lists | Partners dropped; tenant scoping helper used by every repository, tested |
| P1-6 | Technician password = username, no throttle, inactive can log in | Same auth as staff (0005) |
| P1-7 | Any technician can overwrite any SAR | SAR only for JOs where the technician is leader or member of today's dispatch |
| P1-8 | Attachments saved under the client file name, no type/size check | UUID keys, magic-byte check, size limit (0006) |
| P1-9 | No server validation on sync/bulk update; browser-supplied CRM data trusted | DTO validation on every endpoint; server reads its own data |
| P1-10 | Usage decrements stock without checks or locks | Row-locked balances with CHECK ≥ 0 (0008) |
| P1-11 | Exception text, file and line returned to client | One error filter |
| P1-12 | One `DATABASE_URL` overrides every DB connection | One database |
| P1-13 | Files deleted before DB commit | Soft delete; purge after commit |
| P1-14 | Subscriber auto-match by name | No auto-create by name; explicit customer pick |
| P2-1 | Free-text status typo broke a delete branch | Enums |
| P2-2 | Every user with a partner lands on Monitoring | Landing page by role |
| P2-3 | Null partner crashes CRM write | No translation layer; no partners |
| P2-4 | `deployed_ports` silently dropped | DTO validation rejects unknown fields |
| P2-5 | Routes to missing controller methods | Typed Nest controllers; tests |
| P2-6 | Tests target disabled routes | CI runs all tests |
| P2-7 | Technician logout ends staff session | One login realm |
| P2-8 | SAR number without lock | Locked sequence (0009) |
| P2-10, P2-11 | Broken timestamp constant; broken relation | Prisma schema, typed relations |
| P2-12 | Menu vs route mismatches | One matrix |
| P3-1, P3-2 | No baseline schema; god controllers | `prisma migrate`; one Nest module per domain, service layer |
| P3-3, P3-4 | CRM mirror and log upsert duplicated in 4–6 handlers | One transition service |
| P3-5, P3-6 | Free-text statuses; pipe-delimited values | Enums; child tables |
| P3-7, P3-12 | One tested feature; no CI or Docker | CI + docker-compose from Phase 1 |
| P3-8 | Synchronous 2 GB reports | Background report jobs (Phase 7) |
| P3-9, P3-10 | Incomplete `.env.example`; hardcoded Windows paths | Validated env schema; no path fallbacks |
| — | Anyone can self-delete their account [I:AUTH-PERMISSIONS §2.4] | No self-delete; admins deactivate |
| — | Trusted proxies `*` [I:AUTH-PERMISSIONS §6] | Explicit proxy list |
