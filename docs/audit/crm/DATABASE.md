# Database

[← Back to README](README.md)

**Abbreviations**

| Short form | Meaning |
|---|---|
| `S` | `server/db/migrations/msp_crm_schema.sql`, a `pg_dump --schema-only` baseline of 4,894 lines |
| `M15` | `20260915_role_permissions.sql` |
| `M16` | `20260916_user_partners.sql` |
| `M18a` | `20260918_job_orders_partner_id.sql` |
| `M18b` | `20260918_backfill_job_order_partners.sql` |

**Scope**

- **Excluded:** the `ibas_data` table.
- **Mentioned only as a dependency:** `subscribers`.
- **Source:** this document describes the DDL in the repository. Live database drift is **UNKNOWN**.

## 1. Engine and connections

| Connection | Driver | Target | Pool | Used by |
|---|---|---|---|---|
| `server/config/database.js` | `pg` Pool | CRM PostgreSQL (`DB_*`, default db `msp_crm`), session `timezone=Asia/Manila` | max 10, idle 60s | all modules via `database-factory.js` |
| `server/config/database-factory.js` | wraps the pool above | — | `query()` retries network errors up to 2 times; `beginTransaction/commitTransaction/rollbackTransaction` helpers | all controllers |
| `server/config/inventory-database.js` | `mysql2/promise` | **Inventory MySQL** (`INVENTORY_DB_*`, default db `myfi_inventory_db`) | 5 connections, `dateStrings: true` | `server/routes/inventoryMonitoringRoutes.js` only |
| `server/config/supabase-database.js` | `pg` Pool + SSL (`rejectUnauthorized:false`) | Supabase | — | **never imported** (dead) |

All of the above is CONFIRMED.

**Risk:** `pool.on('error')` calls `process.exit(-1)`, so any idle-client error kills the API process (`database.js:36-39`). CONFIRMED

## 2. Table inventory

The schema has 31 tables: 30 in the baseline (29 excluding `ibas_data`) plus 2 added by dated migrations. All primary keys are surrogate integers (`serial`), except `inquiries` (bigint), `partners` (bigint identity), and `role_permissions` (varchar `role`).

### 2.1 Identity and access

| Table | Key columns | PK / UK / FK / CHECK | Ref |
|---|---|---|---|
| **users** | id, username, email, password (bcrypt), first_name, last_name, position, department, role, is_active, destinations, employment_type, step, team_id, partner_id, created_at, updated_at | PK id. **No UNIQUE on email or username.** FK team_id→teams (SET NULL), partner_id→partners (RESTRICT, M16). CHECK role ∈ {Admin, Sales Agent, Sales Admin, OMD, CX, BC Officer, Dispatch}. CHECK destinations ∈ 4 Oriental Mindoro offices. CHECK employment_type ∈ {Full Time Agent, Freelance Agent, Others}. CHECK step ∈ {TL, Step 1–3}. | `S:2698-2720` |
| **partners** | id (bigint identity), name, created_by, updated_by, timestamps | UNIQUE lower(name). created_by and updated_by have no FK. Seeded with fixed IDs 1=JK2L2, 2=MYFI, 3=ICE, 4=Optimus. | `M16:2-49` |
| **role_permissions** | role (PK), denied_modules text[], version, updated_by, updated_at | CHECK: Admin must have an empty deny-list. No FK to users.role. | `M15` |
| **sso_tokens** | id, user_id, token (plaintext JWT), expires_at, used_at, created_at | UNIQUE(user_id). FK user_id→users CASCADE. | `S:2124-2131` |
| **teams** | id, team_name, created_by, updated_by, timestamps | UNIQUE team_name. Sales teams, not technician crews. | `S:2438-2445` |
| **freelance_agents** | id, first_name, last_name, step, team_id, status (active/inactive), created_by, updated_by | FK team_id→teams (SET NULL). Cannot log in. | `S:1064-1077` |

### 2.2 Sales

| Table | Key columns | Constraints / notes | Ref |
|---|---|---|---|
| **clients** | id, first/middle/last_name, birthday, email, contact_number, street, province, city, barangay (free text), account_number, order_number | Partial UNIQUE account_number (WHERE NOT NULL). No owner or partner column. Ownership is derived through call_card_tracker.agent. | `S:572-588`, `S:3485` |
| **call_card_tracker** | id, client_id, plan, plan_type, installation_type, source_of_sales, existing_isp_id, agent, freelance_id, agent_status/remarks, sales_status/remarks/verified_at/by, omd_status/remarks/validated_at/by, cx_status/remarks/call_start/end/called_by/at, installation_schedule, instant_installation, current_stage, workflow_status, datetime_of_closed_deal, completed_at, client_requirements_id, created_by, updated_by, timestamps | FK client_id, agent→users, freelance_id, client_requirements_id. **No FK** on existing_isp_id, sales_verified_by, omd_validated_by, cx_called_by, created_by, updated_by. CHECKs on all status columns (see [WORKFLOWS.md](WORKFLOWS.md#1-sales-pipeline-lead-to-job-order)), on plan (4 values), and on source_of_sales (12 values). | `S:351-397` |
| **client_requirements** | id, client_id, front_id, back_id, proof_of_billing, property_picture, front_saf, back_saf, budget_allocation (file paths), created_by, updated_by | UNIQUE(client_id). FK→clients CASCADE. | `S:455-469` |
| **isp_providers** | id, name, is_active | No UNIQUE on name. Referenced implicitly. | `S:1224-1228` |

### 2.3 Job orders and field operations

| Table | Key columns | Constraints / notes | Ref |
|---|---|---|---|
| **job_orders** | id, jo_number, client_id, call_card_tracker_id, subscriber_id, jo_description, datetime_of_jo, dispatch_status, dispatch_remarks, jo_source, datetime_of_dispatch/completion/activation, remarks_classification, nap_code, actual_nap_code, converge_jo_number, modem_serial_number, bundle_box_serial_number, subscriber_name, plan, plan_type, is_complementary, province, city, barangay, partners (text), partner_id, created_by, created_at | UNIQUE jo_number. FK client_id, call_card_tracker_id, subscriber_id (SET NULL), created_by, partner_id (M18a). CHECK jo_source ∈ {Internal, External Client, From Main Office (Converge)}. **No CHECK on dispatch_status.** Its 11 values exist only in JS (`jobOrdersController.js:370-382`). **No updated_at or updated_by.** | `S:1259-1290` |
| **dispatch_call_logs** | id, job_order_id, call_status, remarks, user_id, start_time, end_time (time only) | FK job_order_id CASCADE, user_id RESTRICT. CHECK on the 6 call statuses. | `S:959-970` |
| **modem_pull_out** | id, subscriber_id, status_of_modem (free text), date_visited, serial_number, special_instruction, remarks, job_order_id, user_id | FK subscriber_id RESTRICT, job_order_id SET NULL, user_id RESTRICT | `S:1465-1477` |
| **nap_ports** | id, region, province, municipality, barangay, subdivision, olt_code, lcp_id, poi_name, np_longitude, np_latitude, rfs_date, deployed_ports, imported_by | No natural-key UNIQUE | `S:1508-1525` |
| **outages** | id, date_started, time_started, area, affected_nap (text), date_resolved, time_resolved, type_of_outage (`outage_type` enum), created_by, updated_by | CHECK resolved date and time are both set or both null, and resolved is after started | `S:1618-1633` |

### 2.4 Call center (all keyed to `subscribers`)

| Table | Key columns | Constraints / notes | Ref |
|---|---|---|---|
| **technical_logs** | id, subscriber_id, date, time_started, time_ended, channel, service_type, main_concern, action, status, concern, remarks, user_id, job_order_id, transaction_type, wo_number, sa_number, bandwidth, modem_serial_no, modem_mac_address, lcp_nap_code, ibas_bss_status, date_installed, landmark, other_contact, special_instructions, date_endorsed, is_upgrade/downgrade, old/new_plan(_type), transfer_to_* | CHECKs on channel (9 values), service_type, main_concern (20), action, status, transaction_type, ibas_bss_status. FK subscriber_id **CASCADE**. | `S:2485-2532` |
| **non_technical_logs** | id, subscriber_id, date, times, channel, concern, remarks, user_id | Legacy. FK subscriber CASCADE. | `S:1556-1569` |
| **outbound_call_logs** | id, subscriber_id, call_type (ADS/PDS), date_called, times, call_out_status, remarks, user_id | FK subscriber CASCADE | `S:1781-1795` |
| **survey_call_logs** | id, subscriber_id, job_order_id, call_out_type (PIS/PRS), call_out_status, date_called, times, 9 rating ints (1–5), client_remarks, remarks, user_id | FK subscriber CASCADE, job_order SET NULL | `S:2355-2389` |
| **customer_experience_logs** | id, subscriber_id, datetime, customer_experience (13 values), survey_type, remarks, encoded_by | **No indexes** beyond the PK | `S:871-883` |
| **inquiries** | id (bigint), type_of_inquiry (Client/Non Client), subscriber_id (bigint), names, account_number, concern, occurred_at (timestamptz), encoded_by (bigint) | Different style from the rest of the schema (bigint, text, timestamptz) | `S:1180-1194` |

### 2.5 Collections

| Table | Key columns | Constraints / notes | Ref |
|---|---|---|---|
| **payment_logs** | id, subscriber_id, datetime_collected, or_number, amount numeric(10,2), payment_type, bank, ibas (191/189/162), ewt_rate (2/7), collector_name (**integer FK to users**), remarks | **or_number is not UNIQUE** in the dump (code expects 23505). FK subscriber **CASCADE**. | `S:1907-1924` |
| **daily_payment_collection_summaries** | id, summary_date (UNIQUE), manual_total, notes, unverified_attachment, verified_attachment, created_by, verified_by/at, approved_by/at | FK on created_by, verified_by, approved_by → users | `S:914-928` |
| **audit_trail_collections** | id, acctno, complete_acctno, receipt_no, cash (**varchar**), dated (**varchar**), date_collected, collector_name (text), subscriber_name, province_name, municipality_name, vat_group, payment_method, pdc, credit_card, withholding_tax(_vat), total_* numerics, division_code/name | No FK. Joined to `subscribers.acctno` by text. No natural-key uniqueness. | `S:275-302` |

### 2.6 Targets and points

| Table | Key columns | Notes | Ref |
|---|---|---|---|
| **activation_targets** | id, month, year, fiberx_internal/converge_target, bida_internal/converge_target, sme_target, updated_by | UNIQUE(month, year). Product-specific columns, so adding a product requires DDL. | `S:230-244` |
| **plan_points** | id, name (UNIQUE), points (>0), updated_by | Matched to `call_card_tracker.plan_type` by string | `S:1991-1999` |

### 2.7 Unused or orphaned tables (no backend references, CONFIRMED by grep)

`collection_data` (`S:637`), `collection_monthly_report` (`S:677`), `port_utilization` (`S:2066`), `migration_log` (`S:1429`).

### 2.8 Tables referenced in code but missing from all DDL (UNKNOWN schema)

| Table | Referenced at | Notes |
|---|---|---|
| provinces, cities, barangays | `server/controllers/locationController.js:5,41,79` | Removed from the schema in October 2025 (git commit "removing table based locations"). `/api/locations` will fail on a fresh DB. Whether production still has these tables is UNKNOWN. |
| activation_targets_settings | `server/controllers/dashboardController.js:9314-9400` | Never had DDL. The handlers are not routed. |

The `seed:locations` npm script points to the non-existent file `server/db/clean-and-seed-locations.js`. CONFIRMED

## 3. Entity relationships

The diagram covers the main entities and omits audit FKs to `users` for readability. `subscribers` is shown only as a dependency.

```mermaid
erDiagram
  partners ||--o{ users : "partner_id"
  teams ||--o{ users : "team_id"
  teams ||--o{ freelance_agents : "team_id"
  users ||--o| sso_tokens : "user_id"
  clients ||--o{ call_card_tracker : "client_id"
  users ||--o{ call_card_tracker : "agent"
  freelance_agents ||--o{ call_card_tracker : "freelance_id"
  clients ||--o| client_requirements : "client_id"
  client_requirements ||--o{ call_card_tracker : "client_requirements_id"
  call_card_tracker ||--o{ job_orders : "call_card_tracker_id"
  clients ||--o{ job_orders : "client_id"
  partners ||--o{ job_orders : "partner_id"
  subscribers ||--o{ job_orders : "subscriber_id"
  job_orders ||--o{ dispatch_call_logs : "job_order_id"
  job_orders ||--o{ modem_pull_out : "job_order_id"
  job_orders ||--o{ technical_logs : "job_order_id"
  job_orders ||--o{ survey_call_logs : "job_order_id"
  subscribers ||--o{ technical_logs : "CASCADE"
  subscribers ||--o{ outbound_call_logs : "CASCADE"
  subscribers ||--o{ survey_call_logs : "CASCADE"
  subscribers ||--o{ payment_logs : "CASCADE"
  subscribers ||--o{ customer_experience_logs : "subscriber_id"
  subscribers ||--o{ modem_pull_out : "subscriber_id"
  subscribers ||--o{ inquiries : "subscriber_id"
  users ||--o{ payment_logs : "collector_name"
  users ||--o{ daily_payment_collection_summaries : "created/verified/approved_by"
```

### Implicit relationships (no FK)

| From | To | Evidence | Label |
|---|---|---|---|
| call_card_tracker.existing_isp_id | isp_providers.id | `callCardService.js:66,345` | CONFIRMED |
| call_card_tracker.sales_verified_by / omd_validated_by / cx_called_by | users.id | joins in callCardService | CONFIRMED |
| job_orders.client_id ↔ call_card_tracker.client_id | fallback link when call_card_tracker_id is NULL (JOs "created from Inventory System") | `jobOrdersController.js:444-458`; trigger `S:63-69` | CONFIRMED |
| job_orders.partners (text) | partners.name | M18b backfill; dual-write `inboundLogsController.js:989-990` | CONFIRMED |
| job_orders.plan_type / call_card_tracker.plan_type | plan_points.name | `reportsController.js:3036-3041` | CONFIRMED |
| audit_trail_collections.acctno | subscribers.acctno | `auditTrailCollectionsController.js:47` | CONFIRMED |
| NAP code columns (job_orders.nap_code, actual_nap_code, technical_logs.lcp_nap_code, outages.affected_nap) | nap_ports.lcp_id | naming | INFERRED |
| Serial and MAC columns (job_orders, modem_pull_out, technical_logs) | Inventory equipment records | naming | INFERRED |
| freelance_agents ↔ users | matched by the "LAST, FIRST" string in reports | `reportsController.js:3051-3065` | CONFIRMED |
| CRM partners.id ↔ Inventory partners.id | assumed identical | `inventoryMonitoringRoutes.js:67` | CONFIRMED (assumption in code) |
| Inventory job_orders.cct_jo_id → CRM | back-reference from Inventory | `inventoryMonitoringRoutes.js:18` | CONFIRMED (column exists) / INFERRED (target) |

## 4. Views, functions, triggers, enums

- **Views:** none.
- **Enums:** `outage_type ('reported','unreported')` (`S:15-18`).
- **Functions and triggers:**

| Function | Behaviour | Trigger(s) |
|---|---|---|
| `set_datetime_of_closed_deal()` (`S:26-42`) | Sets `datetime_of_closed_deal` when `agent_status` becomes Close Deal or BC Close Deal, and clears it otherwise | BEFORE INSERT OR UPDATE OF agent_status ON call_card_tracker (`S:4326`) |
| `update_call_card_tracker_on_dispatch_status_change()` (`S:50-106`) | On a `dispatch_status` change to Cancelled, Full Nap, or Rescheduled, sets the call card `current_stage='OMD'`. Its comment (`S:115`) describes different behaviour. | **Registered twice**: `job_order_dispatch_status_trigger` (`S:4309`) and `update_call_card_tracker_on_dispatch_status_change` (`S:4390`) |
| `update_*_updated_at()` ×7 | Sets `updated_at` | non_technical_logs, outages, outbound_call_logs, payment_logs, subscribers, survey_call_logs, technical_logs |

The API applies **different** call-card side effects for the same JO statuses (`jobOrdersController.js:462-491`). See [WORKFLOWS.md §2](WORKFLOWS.md#2-job-order-dispatch-lifecycle-and-the-external-writer).

## 5. Business identifiers

| Identifier | Column | Format / generation | Unique? |
|---|---|---|---|
| CRM JO number (CX scheduled) | job_orders.jo_number | `YYYYMMDD-NNNN`, MAX+1 with retry (`callCardService.js:939-1016`) | Yes |
| CRM JO number (instant install) | same | `INST-YYYYMMDD-NNN` (`callCardService.js:1051-1080`) | Yes |
| CRM JO number (inbound log) | same | `AYYYYMMDD-NNN` auto, or manual for Repair (`inboundLogsController.js:269-302`) | Yes |
| CRM JO number (modem pull-out) | same | `MPYYYYMMDD-NNN` (`modemPullOutController.js`) | Yes |
| Converge JO number | job_orders.converge_jo_number | external telco reference | No |
| Account number | clients.account_number, subscribers.account_number | assigned after installation | Partial unique / unique |
| IBAS account number | subscribers.acctno, audit_trail_collections.acctno | from the IBAS billing system | Unique on subscribers only |
| OR (official receipt) number | payment_logs.or_number, audit_trail_collections.receipt_no | manual | **No** |
| WO / SA numbers | technical_logs.wo_number, sa_number | manual (Repair) | No |
| NAP / LCP / OLT codes | nap_ports.lcp_id, olt_code | import | No |
| Partner name "MYFI" | partners.name | Has a privileged meaning in code | UNIQUE lower(name) |

JO numbers use MAX+1 generation and are race-prone. The UNIQUE constraint prevents duplicates, but the retry inside an open transaction cannot recover (see [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md)).

## 6. Ownership, audit, history

- **Tenant ownership:** only `users.partner_id` and `job_orders.partner_id` carry a partner. Call cards and clients inherit tenancy through `call_card_tracker.agent → users.partner_id`. This is enforced by SQL rewriting in `server/services/tenantQuery.js`, not by FKs. CONFIRMED
- **Actor columns:**
  - `created_by` / `updated_by`: most master tables.
  - `user_id`: log tables.
  - `encoded_by`: CX logs and inquiries.
  - `collector_name`: payment logs.
  - `imported_by`: NAP ports and the orphan tables.
- **Actor columns taken from the request body:**
  - `technical_logs.user_id`
  - `payment_logs.collector_name`
  - `modem_pull_out.user_id`
  - `dispatch_call_logs.user_id` (for MYFI users)
- **Audit and history tables:** **none**.
  - Workflow history is lost on each update. The comment "status_history table has been dropped" is at `callCardService.js:368`.
  - `audit_trail_collections` is imported finance data, not a change log. CONFIRMED
- **Timestamps:**
  - Most columns are `timestamp without time zone`, interpreted as Asia/Manila by the session setting.
  - Seven tables use `timestamptz`.
  - Logs and outages split date and time into separate columns.
  - `job_orders`, `isp_providers`, and `sso_tokens` have no `updated_at`.

## 7. Soft deletion and archival

- **No `deleted_at` columns, no archive tables, no partitioning.** CONFIRMED
- `is_active` and `status` flags exist on `users`, `isp_providers`, and `freelance_agents`, but the same tables are also **hard-deleted** by controllers.
- **Hard deletes exist** for: call_card_tracker, client_requirements, dispatch_call_logs, freelance_agents, isp_providers, job_orders, nap_ports, outages, payment_logs, subscribers, teams, users. The user delete route is disabled.
- **Cascades:** deleting a `subscribers` row removes its technical, non-technical, outbound, survey, and **payment** logs. Deleting a JO removes its dispatch call logs.

## 8. Data-quality concerns relevant to migration

1. **Names stored instead of IDs:**
   - `job_orders.partners`, `subscriber_name`, plan and location text.
   - `audit_trail_collections.collector_name`.
   - All location columns are free text, after the lookup tables were dropped.
2. **Missing FKs:**
   - call_card_tracker user columns and `existing_isp_id`.
   - partners audit columns.
   - NAP code references.
   - `users.role` → `role_permissions`.
3. **Missing indexes on hot paths:**
   - `call_card_tracker.agent` (used in every partner-scoped query), `current_stage`, `workflow_status`.
   - `job_orders.subscriber_id`, `created_by`, `datetime_of_jo`.
   - `technical_logs.job_order_id`, `survey_call_logs.job_order_id`.
   - `customer_experience_logs.*`.
   - `users.email` and `users.username`.
4. **Redundant indexes** that duplicate unique constraints: clients account_number, job_orders jo_number, teams team_name, plan_points name, activation_targets month/year, daily summaries date, sso_tokens user_id, client_requirements client_id.
5. **Varchar used for amounts and dates:** `audit_trail_collections.cash` and `dated`.
6. **Vocabularies duplicated** between CHECK constraints and JS or frontend lists:
   - call statuses (in 3 tables)
   - channels
   - PIS/PRS
   - subscriber status codes
   - steps
   - roles (in 6 places)
   - dispatch status and jo_description, which exist **only** in JS and conflict ("For Activation" vs "Activation")
7. **Type mismatches:** `inquiries.subscriber_id` and `encoded_by` are bigint, but they reference integer primary keys.
8. **Baseline taken mid-migration:** `users.partner_id` is in the dump before `partners` exists; M16 completes it.
9. **Hardcoded fallbacks** for the DB password and the Inventory host. Remove them before cutover.

## 9. Migration process

```mermaid
flowchart LR
  A["Empty database"] -->|"npm run migrate<br/>(server/db/migrate.js)"| B["Single transaction:<br/>msp_crm_schema.sql → M15 → M16 → M18a → M18b"]
  C["Existing database"] -->|"npm run migrate:permissions"| D["M15"]
  C -->|"npm run migrate:partners"| E["M16 (maps users.company → partner_id, drops company)"]
  C -->|"npm run migrate:job-order-partners"| F["M18a + M18b"]
```

- `migrate.js` refuses to run unless the `public` schema is empty (`server/db/migrate.js:19-28`). CONFIRMED
- The incremental scripts are idempotent (`IF NOT EXISTS`, `ON CONFLICT`). Each runs in a transaction with `lock_timeout='10s'`. CONFIRMED
- **No migration tracking.** There is no `schema_migrations` table, and `migration_log` exists but is never written. Which scripts have run in each environment is UNKNOWN.
- **History:**
  - Numbered migrations `013_*` to `033_*` and several dated files were **deleted** and squashed into the pg_dump baseline (git history). CONFIRMED
  - The baseline appears to be regenerated by dumping a live DB. INFERRED
- **Seeding:** `npm run seed:admin` creates the first Admin, in development only. There is no reference-data seed for plan_points, isp_providers, or locations. CONFIRMED

## 10. Entities likely to overlap with Inventory and Verifi

The other repositories were not available. Rows below are INFERRED unless a CRM code reference proves the overlap.

| CRM entity | Overlap | Evidence | Label |
|---|---|---|---|
| partners | Inventory has `partners` with the **same IDs** | `inventoryMonitoringRoutes.js:49,67` | CONFIRMED (code assumption) |
| job_orders | Inventory has its own `job_orders` (with `cct_jo_id`, `partner_id`, `jo_number`, `dispatch_status` via logs). Inventory updates the CRM `jo_description` via API. | `inventoryMonitoringRoutes.js:18-20`; `jobOrdersRoutes.js:24` | CONFIRMED both exist |
| subscribers | Inventory has `subscribers(id, name, account_number)` | `inventoryMonitoringRoutes.js:21` | CONFIRMED both exist |
| teams | Inventory `teams` are **technician crews**. CRM `teams` are **sales teams**. Same name, different meaning. | `inventoryMonitoringRoutes.js:22`; `S:2438` | CONFIRMED name collision |
| users / technicians | Inventory has `technicians`. Each app likely has its own user store. | SSO payload | INFERRED |
| Equipment (modem serials, MAC, bundle box) | Inventory is likely the system of record | column naming | INFERRED |
| NAP ports / LCP / OLT | Inventory JOs carry `nap_code` and `actual_nap_code` | `inventoryMonitoringRoutes.js:19` | INFERRED |
| Plans | Inventory JOs carry `plan` | same | INFERRED |
| clients, client_requirements, OMD validation | Possible overlap with Verifi (verification) | naming only | INFERRED |
| Location reference data | Free text in the CRM; Inventory has municipality, barangay, street | same | INFERRED |

All tables start their integer IDs at 1, so merging datasets **will cause primary-key collisions** without remapping. INFERRED

[← Back to README](README.md)
