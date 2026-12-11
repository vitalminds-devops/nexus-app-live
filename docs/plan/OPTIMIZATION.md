# Workflow and data optimization

How Nexus simplifies the legacy CRM and Inventory workflows and data, without dropping business rules or history.

Citation shorthand: `[C:FILE §x]` = `docs/audit/crm/FILE.md § x`, `[I:FILE §x]` = `docs/audit/inventory/FILE.md § x`.
This file builds on the decisions in `docs/decisions/` and on DATA-MODEL.md. It does not repeat them.

## 1. Workflow optimizations

Each row lists the legacy steps, the Nexus steps, and the steps removed. Business rules that must survive are in §2.

### 1.1 Sale to activation (the main path)

**Legacy (9 hand-offs, 2 apps, 3 databases)**
1. The agent creates a call card (CRM).
2. Sales verifies, then OMD validates, then CX confirms, all through one generic `PUT` [C:WORKFLOWS §1.3]. The queue pages load up to 1,000 cards and filter them in the browser [C:TECHNICAL-DEBT §P2 D16].
3. CX "For Installation" creates **or reuses** a CRM job order [C:WORKFLOWS §1.4].
4. An Inventory dispatcher opens "For Dispatch (CRM)". The browser posts the CRM row back to Inventory [I:API-INTEGRATIONS §3].
5. Inventory creates a **second copy** of the JO and finds or creates a **second copy** of the subscriber by name [I:WORKFLOWS §W5].
6. Inventory writes status, dates and partner back into the CRM DB [I:WORKFLOWS §W5].
7. The dispatcher edits the JO in Inventory. Each save mirrors about 15 fields into CRM `job_orders` and `call_card_tracker` [I:WORKFLOWS §W6].
8. At Activated, Inventory requires the subscriber account number [I:WORKFLOWS §W6].
9. Sales staff then type the **same account number** again on the CRM "Sales Client" page [C:FEATURES §F7].

**Nexus (one record, one app)**
1. The close deal creates the job order immediately, in `FOR_VERIFICATION` ([0002](../decisions/0002-job-order-lifecycle.md)).
2. Verify, validate and confirm are named actions on that JO. Each queue is a server-side, paginated query on `status`.
3. The confirmed JO is already in the Dispatch queue. Dispatch assigns a crew to the **same** row. No copy, no subscriber matching: the customer is already linked.
4. Activation records the account number on the customer, once ([0007](../decisions/0007-customer-identity.md)).

**Removed:** the JO copy, the subscriber copy, the browser round-trip of CRM data, the write-back mirror, the "reuse latest JO" logic, and the separate Sales Client entry step. Account number entry is no longer duplicated.

### 1.2 Field execution, SAR and materials

| | Legacy | Nexus |
|---|---|---|
| Serials | Typed as text on the JO [C:DATABASE §2.3], then picked again when usage is encoded [I:WORKFLOWS §W7] | Picked once at activation from the crew's stock location. The JO references the `serials` row (Phase 4). |
| SAR → usage | The technician lists materials on the SAR. A dispatcher re-encodes them as usage and types the SAR number as free text [I:WORKFLOWS §W11] | The latest signed SAR prefills editable lines for Dispatch and Warehouse. Staff confirm the entries before posting stock movements. Jobs without a signed SAR use manual encoding. |
| Materials done | Separate `system_status = Done`; re-encoding a Done JO not blocked [I:TECHNICAL-DEBT §P1-10] | `materials_encoded_at` on the JO. One usage per JO (unique). Reversal by movement, not delete. |
| Modem pull-out | The CRM creates an MP job order and a pull-out record [C:WORKFLOWS §4]. Inventory later encodes a second pull-out record and writes the serial back to the CRM [I:WORKFLOWS §W8] | One `modem_pull_outs` row on the `MODEM_PULL_OUT` JO. Completed in the `RESOLVED` transition with the serial. The stock movement is in the same transaction. |
| Call logs | The CRM modal posts `user_id` from the browser [C:WORKFLOWS §2.4]. Inventory inserts into the CRM table plus a local pointer row [I:DATABASE §2.2] | One `job_order_contact_attempts` table, used from both the Dispatch and CX screens. Actor from the session. |

### 1.3 Business center

| | Legacy | Nexus |
|---|---|---|
| Inbound log "For JO" | Creates a JO. The log stays "For JO" forever, so resolution is visible only on the JO [C:WORKFLOWS §3.2]. The update path creates JOs without a plan. | The log references the JO. The log list shows the JO's live status through the relation, not a copy. JO creation always goes through the same create rules as any JO. |
| Survey call-outs | Eligibility computed on read but not enforced; duplicates allowed [C:WORKFLOWS §6] | The eligible queue is a query (ACTIVATED/FOC_INSTALLED activation JOs, RESOLVED repair JOs, with no survey of that type yet). Server enforces it. Unique per JO per type. |
| Outbound ADS/PDS | Page shows only the 50 latest rows [C:FEATURES §F9] | Paginated, date filter applied on the server |
| Daily collections | Verify/approve enforced only in the UI [C:WORKFLOWS §5.2] | Same steps, enforced on the server ([0003](../decisions/0003-roles-and-permissions.md)) |

### 1.4 Navigation and communication between modules

- **One login, one app.** No SSO hop and no second session realm for technicians ([0005](../decisions/0005-auth.md)).
- **Landing page by role.** Each role lands on its own queue: Sales → verification, OMD → validation, CX → confirmation, Dispatch → for-dispatch / today, Technician → today's JOs, Inventory → stock. This replaces Inventory's "any user with a partner lands on Monitoring" [I:TECHNICAL-DEBT §P2-2].
- **Job order page as the hub.** One page shows the customer, status history, dispatches and crew, contact attempts, SAR, materials and files. Today that information is split across two apps and about six pages.
- **Queue counts instead of notifications.** Neither legacy system notifies anyone [C:WORKFLOWS intro]. Nexus shows a count badge per role queue from the same status queries. No email/SMS infrastructure is needed. Real notifications stay "Later".
- **Allowed actions come from the server.** `GET /job-orders/:id/transitions` returns what the current user may do next, so the UI never shows a button the API would reject.

## 2. Business rules preserved (checklist)

Every rule below is kept, and is enforced on the server even where the legacy app only checked it in the UI.

| Rule | Source | Where in Nexus |
|---|---|---|
| Call cards only within a daily time window (08:00–22:00) | [C:FEATURES §F1–F4] | Tenant setting, checked on create |
| Close deal needs plan, installation type, source, closed-deal time; plan type unless S2S | [C:FEATURES §F1–F4] | 0002 create |
| BC Officer limited to 3 sources; agent source subset (UI-only before) | [C:FEATURES §F1–F4] | Server check per role |
| KYC files required unless Admin or S2S (UI-only before) | [C:FEATURES §F1–F4] | Server check |
| Agents see and edit only their own records; cannot set workflow fields | [C:AUTH-PERMISSIONS §3.2] | Own-record scope + transition roles |
| OMD cancel → back to sales; CX cancel → back to OMD | [C:WORKFLOWS §1.3] | 0002 |
| Inbound service-type / concern / action / status matrix | [C:WORKFLOWS §3.1] | Ported as a validation table (Phase 5) |
| Outbound call type must match the subscriber status | [C:WORKFLOWS §7] | Phase 5 |
| Survey: nine 1–5 ratings when Contacted | [C:WORKFLOWS §6] | Phase 5 |
| Net payment = amount − round(amount/1.12 × EWT%, 2); bank required for Check; allowed banks, IBAS codes, EWT 2/7 | [C:WORKFLOWS §5.1] | Phase 6 |
| Account number unique | [C:FEATURES §F7] | Unique per tenant |
| Future dispatch date forces Dispatched; crew required when dispatch date ≤ today | [I:WORKFLOWS §W6] | 0002 |
| Date order JO ≤ dispatch ≤ completion ≤ activation | [I:WORKFLOWS §W6] | 0002 |
| Activated needs NAP, port, modem SN, box SN, activation date, Converge no.; Activated/Resolved need account number | [I:WORKFLOWS §W6] | 0002 |
| Quality evaluation for FOC/Activated; substandard items if Substandard | [I:WORKFLOWS §W6] | 0002 |
| Pending + new schedule → For Dispatch | [I:WORKFLOWS §W6] | 0002 |
| Only active technicians kept as crew members | [I:WORKFLOWS §W6] | Phase 3 |
| Usage needs crew location, customer, JO number, status FOC/Activated/Resolved | [I:WORKFLOWS §W7] | Phase 4, plus a stock check |
| Pull-out needs a Resolved JO | [I:WORKFLOWS §W8] | `RESOLVED` transition |
| Transfer: from ≠ to, remarks required, stock check with locks | [I:WORKFLOWS §W3] | Phase 4 |
| Delivery rejects duplicate serials and reels | [I:WORKFLOWS §W1] | Unique constraints |
| One SAR per JO, numbered | [I:WORKFLOWS §W11] | Unique `job_order_id`, locked sequence |
| Tool declaration: category list, ≥1 item, ≥1 attachment, counts ≥ 0 | [I:WORKFLOWS §W11] | Phase 4 |
| Delete blocked once materials are encoded | [I:WORKFLOWS §W6] | No hard delete at all; cancel instead |

## 3. Redundant data removed (single source of truth)

| Duplicated today | Where | Single source in Nexus |
|---|---|---|
| Job order in two databases, linked by unvalidated `cct_jo_id` | [I:WORKFLOWS §W5] | `job_orders` |
| Customer as CRM `clients` + CRM `subscribers` + Inventory `subscribers` | [I:DATABASE §10] | `customers` ([0007](../decisions/0007-customer-identity.md)) |
| Account number on `clients` and `subscribers` | [C:MIGRATION-READINESS §6] | `customers.account_number` |
| Partners in two tables with two id sequences | [I:MIGRATION-READINESS §Appendix A Q4] | Dropped ([0004](../decisions/0004-tenancy.md)) |
| Staff in two `users` tables + `technicians` table | [I:MIGRATION-READINESS §5] | `users` |
| Freelance agents as a table **and** as users | [C:AUTH-PERMISSIONS §2.5] | `external_agents` (or users, Q0011-1) |
| Partner as id **and** name text on JO (`partners`) | [C:DATABASE §3] | Dropped |
| `subscriber_name`, plan text and location text copied onto the JO | [C:DATABASE §8] | References to customer and plan; service address only when it differs |
| Plan on `call_card_tracker` **and** on the JO, both written by Inventory | [I:WORKFLOWS §W6] | `job_orders.plan` |
| `current_stage`, `workflow_status`, four stage statuses, two dispatch statuses, `system_status` | [C:WORKFLOWS §1.2], [I:WORKFLOWS §W6] | `status` + `hold_reason`; stage is derived |
| Crew members per JO **and** per dispatch log; remarks per JO **and** per log (6 pivot tables) | [I:DATABASE §2.2] | `job_order_dispatch_members`, `job_order_remarks` |
| `usages` copies JO fields (subscriber, description, plan) | [I:DATABASE §2.3] | `usages.job_order_id` |
| SAR number typed as text on usage | [I:WORKFLOWS §W11] | The usage form finds the signed SAR through the job order when prefilling. |
| Serial typed as text on JO + `serials` table | [C:DATABASE §2.3], [I:DATABASE §2.3] | FK to `serials` (Phase 4) |
| Three stock counters + mixed-type location column | [I:WORKFLOWS §W2] | Movement ledger + balances ([0008](../decisions/0008-inventory-stock-model.md)) |
| `teams.driver` text + `driver_id` | [I:DATABASE §2.1] | `crews.driver_id` |
| Dispatch call logs in both databases | [I:DATABASE §2.2] | `job_order_contact_attempts` |
| Modem pull-out in both databases | [I:DATABASE §10] | `modem_pull_outs` |
| `technical_logs` + legacy `non_technical_logs` | [C:DATABASE §2.4] | `communication_logs` |
| NAP registry in CRM `nap_ports` + Inventory `naps` | [C:FEATURES §F18], [I:DATABASE §2.2] | `nap_ports` |
| `activation_targets` + undefined `activation_targets_settings`; one column per product | [C:DATABASE §2.6, §2.8] | `activation_targets` rows |
| Plan points by string + frontend SKU list + DB CHECK | [C:DATABASE §3] | `plans` |
| Roles defined in six places; status lists in CHECKs, JS and the UI | [C:TECHNICAL-DEBT §P3 D29, D31] | Enums in `packages/shared` + Prisma |

Every removed copy is still read by the importer and checked against the surviving value. Differences go to the reconciliation report, not the bin (DATA-MAPPING).

## 4. Normalization and consistency

- **Foreign keys everywhere.** Legacy gaps that become real FKs: `call_card_tracker` actor columns and `existing_isp_id` [C:DATABASE §2.2]; NAP code columns [C:DATABASE §3]; `cct_jo_id`, `crm_user_id` [I:DATABASE §3]; all Inventory "soft FKs" [I:DATABASE §2].
- **Enums or reference tables for every status and code list.** No free-text status columns.
- **CHECK constraints for cross-field rules:**
  - `hold_reason` only with its statuses;
  - `role = SUPER_ADMIN` ⇔ `tenant_id IS NULL`;
  - balances, reel meters and amounts ≥ 0;
  - outage resolved after started.
- **Money:** `numeric(12,2)`. Never varchar [C:DATABASE §8].
- **Multi-values:** child tables, never pipe strings [I:DATABASE §8].
- **Transactions:** every command is one DB transaction, covering the status, its side effects, history and stock movements.
- **No cascading deletes on business data.** Soft delete only ([0010](../decisions/0010-keys-time-and-import-crosswalk.md)).

## 5. Indexing and query performance

**Indexes.** Driven by the queries each screen runs. Unique constraints already create an index, so we don't add a second one (the CRM has eight such duplicates [C:DATABASE §8]).

| Table | Index | Serves |
|---|---|---|
| job_orders | (tenant_id, status, type, jo_at) | Every role queue and its count badge |
| job_orders | (tenant_id, status) | Status queues |
| job_orders | (agent_id, status) | "My deals" (was missing on `call_card_tracker.agent` [C:DATABASE §8]) |
| job_orders | (customer_id) | Customer page (was missing on `subscriber_id`) |
| job_orders | (tenant_id, converge_jo_number) | Lookup by telco number |
| job_order_status_history | (job_order_id, created_at) | JO timeline |
| job_order_dispatches | (tenant_id, dispatch_date, crew_id), (job_order_id) | Daily monitoring, technician "today" |
| job_order_contact_attempts, survey_call_logs, communication_logs | (job_order_id), (customer_id, created_at) | Were missing [C:DATABASE §8] |
| customers | (tenant_id, last_name, first_name); trigram on full name | Customer search |
| users | unique email/username (citext) | Login (was unindexed) |
| serials | unique (tenant_id, material_id, serial_no); (location_id, status) | Stock pickers |
| stock_movements | (material_id, location_id, created_at) | Stock card, audits |
| payments | unique (tenant_id, or_number); (customer_id, collected_at); (tenant_id, collected_at) | Daily reconciliation |

**Query rules.**
- Lists are paginated on the server. Large or append-only lists (JOs, logs, movements) use keyset pagination. Legacy loaded 1,000–5,000 rows and filtered in the browser [C:FEATURES §F6].
- Every filter in the UI is a query parameter applied in SQL. None run on the client.
- No cross-database queries. All data is in one PostgreSQL database.
- Dashboards use aggregate queries on the indexes above. Heavy reports and imports run as background jobs (Phase 7), not inside the HTTP request [I:TECHNICAL-DEBT §P3-8].
- Every new query on a hot table is checked with `EXPLAIN ANALYZE` on production-sized data (the Phase 1 import rehearsal) before release.

## 6. Preserving history and safe migrations

**Legacy databases are never modified.** They are read-only sources for the importer. Nothing is migrated "in place", so legacy history cannot be damaged.

**Import**
- The importer is idempotent. It is re-run nightly against production snapshots during Phases 1–3 ([0012](../decisions/0012-cutover-strategy.md)).
- Every row keeps its legacy id in `legacy_id_map`.
- Every legacy history source is imported. Inventory `jo_dispatched_logs` becomes status history and dispatch records. Legacy created/updated timestamps are kept as they are.
- The CRM has no history to import [C:DATABASE §6]. Each imported JO gets one `LEGACY_IMPORT` history row with its current status, so the timeline has a starting point.

**Cutover**
- Full backup of both legacy databases and the file folders before the freeze.
- Legacy apps stay read-only for 30 days.

**Nexus schema changes**
- Only through `prisma migrate` (`CLAUDE.md`). Every migration is reviewed as SQL.
- Once Nexus is live, breaking changes use expand → migrate → contract across separate releases:
  - add the new column or table;
  - backfill;
  - switch reads and writes;
  - drop the old one in a later release.
- Never drop or rename a column holding data in the same release that stops using it.
- Large indexes on live tables: `CREATE INDEX CONCURRENTLY`, in a hand-edited migration.
- `NOT NULL` on a live table: add a `CHECK … NOT VALID`, backfill, validate, then set `NOT NULL`.

## 7. Open questions this document depends on

All of these are already listed in the decisions:
- Q0002-1…4: return paths;
- Q0007-1: subscriber schema;
- Q0011-1: freelance agents.

Nothing new is open here.
