# Migration Readiness — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Purpose: input for consolidating CRM, Inventory and Verifi into one platform. Answers to the CRM audit's questions are in [Appendix A](#appendix-a--answers-to-the-crm-audit-questions).

## 1. Readiness summary

| Dimension | Rating | Why | Label |
|---|---|---|---|
| Schema knowledge | Low | Core tables have no DDL in repo; live DB must be introspected | CONFIRMED |
| Coupling to CRM | Very high | Inventory reads ~10 CRM tables and **writes/deletes** CRM `job_orders` and others over a direct DB connection | CONFIRMED |
| Coupling to PMS | High | Reads/writes PMS JOs, NAP ports, usage tables; PMS stores Inventory JO ids | CONFIRMED |
| Coupling to Verifi | None found | No reference anywhere | CONFIRMED |
| Business logic isolation | Low | Rules live in large controllers, duplicated | CONFIRMED |
| Identity | Separate | Own `users` + `technicians`; no SSO; manual `crm_user_id` link | CONFIRMED |
| Test safety net | Very low | One e2e spec (technician declarations) | CONFIRMED |
| Data quality | Medium-low | Pipe strings, name-matched subscribers, mixed-type location column, free-text statuses | CONFIRMED |

Overall: Inventory is not a separate system from the CRM at the data level. It is a second writer of CRM job orders. Consolidation must treat job-order dispatch as one shared domain first.

## 2. Features to preserve

| Feature | Why it matters | Ref | Label |
|---|---|---|---|
| JO dispatch state machine and its validation rules | Core operations; complex conditional rules | [WORKFLOWS W6](WORKFLOWS.md#w6-job-order-execution-state-machine) | CONFIRMED |
| Per-day dispatch history (`jo_dispatched_logs`) with manual sequencing and municipality grouping | Daily dispatch planning | `MonitoringController.php:257-331,782` | CONFIRMED |
| Inventory movement engine (delivery, transfer, usage, pull-out, termination) and serial/reel lifecycle | Stock accuracy | [WORKFLOWS W1-W3, W7-W8](WORKFLOWS.md) | CONFIRMED |
| Team point system and dashboards | Partner/team performance | `WarehouseDashboardController.php:1341`; `MonitoringController.php:381` | CONFIRMED |
| Eight operational Excel reports + inventory summary | Used by operations (per `PRODUCT.md`) | `ReportController.php` | CONFIRMED |
| NAP audit (8-port) and NAP port assignment on activation | Network inventory accuracy (PMS) | `PmsNapPortController.php` | CONFIRMED |
| Technician portal: daily JOs, SAR with signatures + PDF, tool declarations | Field proof of work | F15-F17 | CONFIRMED |
| Model side-effects: allocation backfill on material/location create; SAR numbering | Silent behaviour that must be reimplemented | `Location.php:31`; `Material.php:70`; `ServiceAcceptanceReport.php:19` | CONFIRMED |

## 3. Features overlapping with CRM / Verifi

| Inventory feature | CRM overlap (seen from here) | Verifi | Label |
|---|---|---|---|
| For Dispatch (CRM) queue | CRM JO list filtered by `For Dispatch` | UNKNOWN | CONFIRMED |
| JO status/dates/serials editing | CRM `job_orders` same fields | UNKNOWN | CONFIRMED |
| Call logs in Monitoring | CRM `dispatch_call_logs` (Inventory inserts there) | UNKNOWN | CONFIRMED |
| Subscriber search/add | CRM `subscribers`, `clients` | UNKNOWN | CONFIRMED |
| Modem pull-out | CRM `modem_pull_out` + `job_orders.modem_serial_number` | UNKNOWN | CONFIRMED |
| Survey ratings on dashboard | CRM `survey_call_logs` | UNKNOWN | CONFIRMED |
| Partner management | CRM `partners` (validated against) | UNKNOWN | CONFIRMED |
| User management | CRM `users` (picker only) | UNKNOWN | CONFIRMED |
| Plan / installation schedule | CRM `call_card_tracker` (Inventory updates) | UNKNOWN | CONFIRMED |
| Activation verification (Converge JO no., modem SN) | Possibly what Verifi does | UNKNOWN | INFERRED (name only) |

## 4. Reusable services and components

There is no service layer, so reuse means extracting logic.

| Candidate | Source | Reuse value | Label |
|---|---|---|---|
| JO validation rule set | `JobOrderController.php:206-392` | High — can become a shared JO domain validator | CONFIRMED |
| Inventory movement operations | `UsageController.php`, `TransferController.php`, `DeliveryController.php`, `PullOutController.php`, `TerminatedSubscriberController.php` | High | CONFIRMED |
| Sequence-number generators (OSP, NA, SAR) | `JobOrderController.php:1317-1340`; `PmsNapPortController.php:288-315`; `ServiceAcceptanceReport.php:19-35` | Medium | CONFIRMED |
| Excel exports | `app/Exports/*`, `ReportController.php` | Medium | CONFIRMED |
| SAR PDF template | `resources/views/pdf/digital-sar.blade.php` | Medium | CONFIRMED |
| UI: design tokens, `Modal`, `StrandLabel`, chart theme | `tailwind.config.js`; `resources/js/Components/*` | Medium | CONFIRMED |
| Technician declaration feature + e2e tests | `TechDeclarationController.php`; `tests/e2e/declarations.spec.ts` | High — self-contained, tested | CONFIRMED |

## 5. Shared user and identity requirements

| Requirement | Current state | Evidence | Label |
|---|---|---|---|
| One staff identity across apps | Separate `users` table; link to CRM is manual `crm_user_id` | `UserController.php:26-39,54` | CONFIRMED |
| Field technician identity | Separate `technicians` table and guard; no CRM equivalent seen | `config/auth.php` | CONFIRMED |
| Roles | 7 staff roles, strings in `users.role` | `UserController.php:51` | CONFIRMED |
| Partner membership | `users.partner_id`, `technicians.partner_id` (Inventory partner ids) | migrations | CONFIRMED |
| Login identifier | email **or** username | `LoginRequest.php:45` | CONFIRMED |
| Password hashes | bcrypt `$2y$` (portable) | `User.php:51` | CONFIRMED |
| SSO | None | [AUTH-PERMISSIONS §4](AUTH-PERMISSIONS.md#4-sso) | CONFIRMED |
| Partner-scoped data access | Partial, inline | `MonitoringController.php:87,427` | CONFIRMED |

## 6. Potential common database entities

| Entity | Inventory | CRM | Proposed owner in platform | Label |
|---|---|---|---|---|
| Job order | `job_orders` (+ logs, members, attachments, SAR) | `job_orders` | One shared JO aggregate; CRM sales fields + Inventory dispatch fields | INFERRED (recommendation) |
| Partner | `partners` (own ids + `crm_partner_id`) | `partners` | Single table; keep a crosswalk during migration | INFERRED |
| Staff user | `users` | `users` | Single identity | INFERRED |
| Subscriber / client | `subscribers` (name, account no.) | `subscribers`, `clients` | CRM-owned; Inventory references by id | INFERRED |
| Call log | `dispatch_call_logs` (pointer) | `dispatch_call_logs` | CRM-owned | CONFIRMED (CRM already the store) |
| Modem pull-out | `modem_pull_out` | `modem_pull_out` | Merge | INFERRED |
| Technician / team | `technicians`, `teams`, `team_members` | not seen | Inventory/dispatch-owned | CONFIRMED (not seen in CRM queries) |
| Material, serial, reel, location | Inventory tables | not seen | Inventory-owned | CONFIRMED |
| NAP / NAP port | `naps` + PMS `nap_ports` | text fields on JO | PMS or network module | CONFIRMED |

## 7. Modules that should stay isolated

| Module | Reason | Label |
|---|---|---|
| Warehouse stock engine (materials, allocations, serials, reels, deliveries, transfers, adjustments) | No CRM overlap; self-contained counters | CONFIRMED |
| Tools & technician declarations | Self-contained; tested | CONFIRMED |
| Reports (Excel) | Read-only; can move later | CONFIRMED |
| PMS integration (NAP, PMS usage) | Third system; scope separately | CONFIRMED |

## 8. Breaking-change risks

| # | Risk | Evidence | Label |
|---|---|---|---|
| B1 | Any CRM change to `job_orders` columns or status vocabulary breaks Inventory writes | [API-INTEGRATIONS §7](API-INTEGRATIONS.md#7-cross-application-dependencies-summary) | CONFIRMED |
| B2 | Two writers of CRM JO status: during migration both CRM and Inventory may update the same row (last write wins) | `JobOrderController.php:756-775` | CONFIRMED (code) / INFERRED (race) |
| B3 | Inventory deletes CRM JOs; a new platform must decide whether delete is allowed | `JobOrderController.php:1203,1769` | CONFIRMED |
| B4 | PMS holds Inventory JO ids (`nap_audits.ims_job_order_id`); renumbering Inventory JOs breaks PMS links | `JobOrderController.php:542` | CONFIRMED |
| B5 | CRM reads Inventory MySQL (per CRM audit); renaming Inventory tables breaks CRM | Appendix A Q8 | UNKNOWN |
| B6 | Ziggy route names are the frontend contract | `resources/views/app.blade.php:16` | CONFIRMED |
| B7 | Behaviour depends on `Asia/Manila` server time ("today", "tomorrow", aging) | `config/app.php:74`; `TechDailyJoController.php:16` | CONFIRMED |

## 9. Data migration challenges

| Challenge | Detail | Evidence | Label |
|---|---|---|---|
| ID collisions — job orders | Inventory `job_orders.id` and CRM `job_orders.id` are independent sequences; linked by `cct_jo_id`. PMS JOs linked by `pms_jo_id`. OSP/NAP-audit JOs exist only in Inventory (+ CRM/PMS copies) | `ForDispatchCrmController.php:321`; `JobOrderController.php:1481` | CONFIRMED |
| ID collisions — partners | Inventory `partners.id` ≠ CRM `partners.id`; crosswalk `crm_partner_id` (nullable, not unique). `job_orders.partner_id` uses Inventory ids; CRM `job_orders.partner_id` receives CRM ids | `2026_09_18_112854_…:15`; `ForDispatchCrmController.php:590` | CONFIRMED |
| ID collisions — users | Independent; crosswalk `crm_user_id` (manual, optional) | `UserController.php:54` | CONFIRMED |
| Subscribers | Local subscribers have no CRM id; matched by name/account no. Expect duplicates | `ForDispatchCrmController.php:301-318` | CONFIRMED (code) / INFERRED (data) |
| Mismatched keys | `materials.code` string PK; `serials.location` mixed id/literal; `job_orders.nap_port_id` → PMS | DATABASE §3 | CONFIRMED |
| Mismatched vocab | CRM `For Activation` vs Inventory `Activation`, etc. | `ForDispatchCrmController.php:286-293` | CONFIRMED |
| Encodings / collation | Inventory/PMS `utf8mb4_unicode_ci`; CRM PostgreSQL `utf8` | `config/database.php:55-56,94` | CONFIRMED (config); server settings UNKNOWN |
| Date quality | Past zero dates; mixed date/datetime/time columns; times stored separately from dates | `2026_07_15_004836_…:15-19`; `2026_09_24_191345_add_pms_columns…:17-20` | CONFIRMED |
| Multi-values in strings | `plan` (`plan|type`), `transferred_materials.serials`, legacy `attachments` | DATABASE §8 | CONFIRMED |
| Files | Attachments on local disk with name collisions; base64 signatures in DB | API-INTEGRATIONS §5 | CONFIRMED |
| Divergence | Non-atomic cross-DB writes mean CRM and Inventory JO fields may already disagree; reconcile before cutover | API-INTEGRATIONS §4.1 | INFERRED |

## 10. Recommended migration order

1. **Freeze and observe.** Introspect live Inventory, CRM and PMS schemas. Run a reconciliation of `job_orders` (Inventory vs CRM by `cct_jo_id`) and `partners` (by `crm_partner_id`). INFERRED.
2. **Identity first.** Build the shared user/partner model; backfill `crm_user_id`/`crm_partner_id` crosswalks; decide technician identity. INFERRED.
3. **Fix the write path to CRM.** Replace direct CRM writes with one owned interface (API or shared module), so there is a single writer per JO field. This also answers how the CRM API-key endpoint should be used. INFERRED.
4. **Job-order domain.** Merge CRM and Inventory JO models; port the W6 rules with tests; move `jo_dispatched_logs` as history. INFERRED.
5. **Technician portal** (self-contained; has tests). INFERRED.
6. **Warehouse stock engine** (keep isolated; port with reconciliation tests). INFERRED.
7. **PMS/NAP integration.** INFERRED.
8. **Dashboards and reports** last (read-only). INFERRED.

## 11. Unresolved architecture questions

Prioritized. P0 = blocks design.

| # | Priority | Question | Why | Label |
|---|---|---|---|---|
| Q1 | P0 | Which Inventory tables/columns does the CRM read over MySQL? | Needed to avoid breaking CRM (Appendix A Q8). Not visible in this repo | UNKNOWN |
| Q2 | P0 | Which system is the master for each JO field (status, dates, NAP, serials, partner, plan)? Today both write | B2 | UNKNOWN |
| Q3 | P0 | Does the production `PGSQL_USERNAME` really have write/delete rights on CRM tables? | P1-1 | UNKNOWN |
| Q4 | P0 | What is Verifi, and does it touch Inventory data indirectly (via CRM or PMS)? | No reference here | UNKNOWN |
| Q5 | P1 | Should Inventory be allowed to delete CRM JOs? | `JobOrderController.php:1203,1769` | UNKNOWN |
| Q6 | P1 | Are CRM partner ids and Inventory partner ids expected to converge, or will a crosswalk stay? | Appendix A Q4 | UNKNOWN |
| Q7 | P1 | Is the `sso_tokens` table in the live Inventory DB used by any other app? | `docs/system-reference.md:174` | UNKNOWN |
| Q8 | P1 | Is the CRM's API-key job-order endpoint meant to replace Inventory's direct writes? | Appendix A Q2 | UNKNOWN |
| Q9 | P1 | Production hosting, PHP/MySQL/PostgreSQL versions, backup and cron setup (e.g. `sync:missing-pms-jo`)? | Not in repo | UNKNOWN |
| Q10 | P2 | Are technicians also CRM users anywhere? | Identity design | UNKNOWN |
| Q11 | P2 | Which PMS tables are owned by PMS vs written only by Inventory? | PMS scope | UNKNOWN |
| Q12 | P2 | Is the report-role bug (all staff can export) known or relied on? | P1-4 | UNKNOWN |
| Q13 | P2 | Should scope exclusions apply to this audit (e.g. PMS, reports)? | Audit instructions | UNKNOWN (written as "None") |

---

## Appendix A — Answers to the CRM audit questions

| # | Question | Answer | Evidence | Label |
|---|---|---|---|---|
| 1 | Who writes CRM `job_orders.dispatch_status` (Dispatched / FOC Installed / Activated) and `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation`? | **Inventory does, directly over PostgreSQL** (connection `pgsql`, env `PGSQL_*`). No HTTP. Writers: `JobOrderController::updateDispatchedJO` (all four fields + NAP/serials/Converge no./partner), `bulkUpdateJO` (status, dispatch, completion), `ForDispatchCrmController::syncFromCrm` (status, dispatch date), OSP create/update (status, dispatch, completion; create inserts the row). Activation date only from `updateDispatchedJO` | `JobOrderController.php:756-775,1089-1099,1431-1443,1617-1627`; `ForDispatchCrmController.php:580-591`; `config/database.php:86-99` | CONFIRMED |
| 2 | Does Inventory call the CRM's API-key-protected endpoint? | **No.** No HTTP client code, no API-key env var or header anywhere. Inventory bypasses the CRM API and writes the CRM DB | grep `Http::`, `Guzzle`, `curl_`, `api_key`, `x-api-key` in `app/ routes/ config/` → none | CONFIRMED |
| 3 | How is `job_orders.cct_jo_id` set; is it validated? | (a) CRM sync: set from `crm_data['id']` posted by the browser and used as the upsert key — **not validated** (no existence, status, or uniqueness check; no DB unique index in repo). (b) OSP: set to the id returned by inserting a new CRM row. (c) NAP-audit and PMS JOs: not set | `ForDispatchCrmController.php:271,295,321`; `JobOrderController.php:1431,1481`; `PmsNapPortController.php:344-364` | CONFIRMED |
| 4 | Are CRM partner ids identical to Inventory partner ids? | **Refuted.** Inventory creates partners in its own `partners` table with its own auto-increment id (seed `MYFI` = 1). The CRM id is stored separately in `partners.crm_partner_id`, required to exist in CRM `partners` but not unique. When writing to CRM, Inventory translates: `partner_id = $jo->partner->crm_partner_id`. When reading CRM rows it maps back via `crm_partner_id`. How CRM creates its partners is not visible here | `2026_07_15_004836_…:23-38`; `2026_09_18_112854_…:15`; `PartnerController.php:29-43`; `ForDispatchCrmController.php:241-252,590` | CONFIRMED (Inventory side); CRM creation UNKNOWN |
| 5 | SSO: does Inventory call `/api/sso/validate-token` or issue/accept tokens? | **No.** Two session guards with local credentials only. No SSO code. Only identity link is `users.crm_user_id` for call-log attribution. An `sso_tokens` table may exist in the live DB but no code references it | `config/auth.php`; `CallLogController.php:24,39`; `docs/system-reference.md:174` | CONFIRMED (code); live table UNKNOWN |
| 6 | System of record per entity | **Job orders:** shared. CRM creates customer JOs; Inventory copies them (keyed by `cct_jo_id`) and becomes the editor of dispatch/execution fields, writing them back. Inventory is the creator of OSP JOs (pushes to CRM) and NAP-audit JOs (pushes to PMS). PMS owns PMS JOs; Inventory copies and writes dispatch fields back. **Partners:** both keep their own table; Inventory's is a mapped copy (must reference an existing CRM partner). **Teams & technicians:** Inventory owns; not seen in CRM. **Subscribers:** CRM owns; Inventory keeps a thin local copy (name, account no.) with no CRM id, and writes CRM subscriber address on resolved Site Transfers. **Users:** each app owns its own; manual link `crm_user_id` | §6 above; `ForDispatchCrmController.php:301-321,598-605`; `JobOrderController.php:828-835` | CONFIRMED |
| 7 | Any reference to Verifi? | **None** in code, config, env, routes, tests, migrations or docs | grep `-w verifi` | CONFIRMED |
| 8 | Which Inventory tables would break CRM if renamed/changed (CRM reads Inventory MySQL)? | **Cannot be determined from this repo** — the reading code is in the CRM. Most likely candidates are tables that carry cross-system keys or dispatch results: `job_orders` (`cct_jo_id`, dispatch/team fields), `jo_dispatched_logs`, `partners` (`crm_partner_id`), `teams`, `technicians`, `jo_members`/`jo_logs_members`, `users` (`crm_user_id`), `usages`/`used_materials`, `serials`, `subscribers`. Confirm against the CRM audit's query list | — | UNKNOWN (candidates INFERRED) |
