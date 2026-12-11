# Legacy → Nexus data mapping

Citation shorthand in this file:
- `[C:FILE §x]` = `docs/audit/crm/FILE.md § x`
- `[I:FILE §x]` = `docs/audit/inventory/FILE.md § x`

**Coverage.**
- Phase 1 tables (identity, customers, job orders) are mapped column by column.
- Later-phase tables are mapped table → entity with their key columns. Their column-level mapping is written at the start of each phase, against the live schema.
- Neither legacy repo holds the full live DDL [C:DATABASE §9] [I:DATABASE §1 provenance warning]. Every column below must be checked against an introspection of production before the import is coded.

Every import step writes a `legacy_id_map` row per imported record ([0010](../decisions/0010-keys-time-and-import-crosswalk.md)). Every rule that drops, merges or guesses writes a line to the import reconciliation report.

## 1. Identity

### 1.1 Partners (not imported, see [0004](../decisions/0004-tenancy.md))

Nexus has no partners. CRM and Inventory `partners` tables are not imported. They are read only to tell the home organization's rows from other partners' rows:
- **Home organization:** the legacy partner row of the organization being migrated (one CRM id and one Inventory id, linked by `crm_partner_id`), plus `partner_id` NULL. Its rows are imported.
- **Any other partner:** its users, technicians, teams and job orders are **not** imported. Counts per table go to the reconciliation report.

### 1.2 Users → `users`

| Legacy column | Nexus field | Transform | Notes |
|---|---|---|---|
| CRM `users.id` | `legacy_id_map` | — | ~35 FKs point here [C:AUTH-PERMISSIONS §2.5] |
| CRM `users.email` | `email` | lower(trim); blank → NULL | Not unique in legacy [C:DATABASE §2.1] |
| CRM `users.username` | `username` | lower(trim); blank → NULL | Not unique; seeded admin has none [C:AUTH-PERMISSIONS §2.5] |
| CRM `users.password` | `password_hash` | as is (bcrypt `$2a`/`$2b`) | `must_change_password = true` ([0005](../decisions/0005-auth.md)) |
| CRM `users.first_name/last_name/position/department` | same | trim | |
| CRM `users.role` | `role` | per [0003](../decisions/0003-roles-and-permissions.md) | Sales Agent → `SALES_AGENT` |
| CRM `users.partner_id` | — | filter only: other partners' users are skipped (§1.1) | |
| CRM `users.is_active` | `is_active` | — | |
| CRM `users.team_id`, `employment_type`, `step`, `destinations` | `sales_team_id`, `employment_type`, `sales_step`, `office` | enum mapping | Phase 2 columns |
| CRM `users.created_at/updated_at` | same | Asia/Manila → UTC | |
| Inventory `users.*` | merged into the CRM user, or a new user | see §1.4 | |
| Inventory `users.role` | `role` | Warehouse → `INVENTORY_STAFF`; CX → `BC_OFFICER`; Partner → not imported; Viewer → `VIEWER` | |
| Inventory `users.status` | `is_active` | `Inactive` → false | [I:AUTH-PERMISSIONS §2.1] |
| Inventory `users.partner_id` | — | filter only: other partners' users are skipped (§1.1) | Every UI-created user has one [I:FEATURES §F2] |
| Inventory `users.password` | `password_hash` | `$2y$` → as is (Node bcrypt accepts it) | Used only if the user has no CRM match |
| Inventory `users.email_verified_at`, `remember_token` | — | dropped | Framework columns |
| Inventory `technicians.*` | `users` with `role = TECHNICIAN` | username/email per §1.4 | Separate table [I:DATABASE §2.1] |
| Inventory `technicians.status` | `is_active` | — | Legacy ignores it at login [I:AUTH-PERMISSIONS §2.2] |
| Inventory `technicians.area`, `position` | `position` (area dropped; it lives on the crew) | | |
| Inventory `technicians.is_creating_adjustment` | — | dropped | UI flag |

### 1.3 Roles, permissions, tokens (dropped)

| Legacy table | Fate | Reason |
|---|---|---|
| CRM `role_permissions` | Dropped | Legacy roles merge into different Nexus roles, so deny-lists don't carry over. Admins set `role_module_restrictions` after go-live (Q0003-3). |
| CRM `sso_tokens` | Dropped | SSO retired ([0005](../decisions/0005-auth.md)) |
| Inventory `sso_tokens` (live only, unreferenced) | Dropped | [I:AUTH-PERMISSIONS §4] |
| Inventory `password_reset_tokens`, `personal_access_tokens`, `failed_jobs` | Dropped | Framework tables |

### 1.4 Duplicate users across and within the two systems

Matching order. A step only runs on users still unmatched.

1. **Inventory `crm_user_id`.** Accept when the CRM user exists **and** its normalized email or full name agrees. `crm_user_id` is picked by hand and never validated, so a bare match is not trusted [I:AUTH-PERMISSIONS §2.3].
2. **Normalized email.** `lower(trim(email))`, equal across systems.
3. **Inside the CRM.** Two CRM users with the same normalized email or username are a duplicate group. Legacy has no unique constraint, and the code expects one [C:TECHNICAL-DEBT §P1 D11]. Proposed: keep the most recently active, map the others to it in `legacy_id_map` (so their FK rows follow), mark them for review.
4. **Technicians.** Matched to a staff user by email only.
   - Technician usernames are `lower(first+last)`, the same rule as CRM usernames [I:AUTH-PERMISSIONS §2.3] [C:AUTH-PERMISSIONS §2.5]. So equal usernames often mean different people with similar names.
   - Username collisions get a numeric suffix and are reported.
5. **Name only.** Never auto-merged. Reported.

Conflicts the report lists:
- different role in each system (resolved by hand, one role per user);
- active in one system, inactive in the other.

## 2. Customers → `customers` (see [0007](../decisions/0007-customer-identity.md))

| Legacy column | Nexus field | Transform | Notes |
|---|---|---|---|
| CRM `subscribers.*` | `customers` | DDL and status codes available in the workspace schema dump | Confirm outstanding lifecycle mappings and profile account links under Q0007-1 and Q0007-2. |
| CRM `subscribers.acctno` | `ibas_account_number` | trim | Unique on subscribers [C:DATABASE §5] |
| CRM `clients.first/middle/last_name` | same | trim, collapse spaces | |
| CRM `clients.birthday`, `email`, `contact_number` | `birthday`, `email`, `mobile_number` | normalize PH mobile to `+639…` | |
| CRM `clients.province/city/barangay/street` | same | trim | Free text since the lookup tables were dropped [C:DATABASE §8] |
| CRM `clients.account_number`, `order_number` | same | match key to subscribers | Partial unique [C:DATABASE §2.2] |
| CRM `clients` (no account) | `status = PROSPECT` | | |
| Inventory `subscribers.account_number` | match key | | App-level uniqueness only [I:FEATURES §F20] |
| Inventory `subscribers.name` | match key (exact normalized) | no match → new customer, `needs_review = true` | Single name field; split on last space |
| Inventory `subscribers.status` | compare only | | |

The local CRM schema dump supplies the subscriber DDL and documents status codes. See the [Phase 5 subscriber mapping decisions](BUSINESS-CENTER-CUTOVER.md#subscriber-identity-and-status) and [log reference values](BUSINESS-CENTER-CUTOVER.md#legacy-reference-data).

## 3. Job orders → `job_orders` + `job_order_status_history`

### 3.1 Joining the two copies

- Inventory `job_orders.cct_jo_id` = CRM `job_orders.id`. Unvalidated, no unique index [I:WORKFLOWS §W5]. Two Inventory rows pointing at the same CRM row → keep the most recently updated one, report the other.
- Inventory OSP JOs with no `cct_jo_id` (CRM insert failed) [I:MIGRATION-READINESS §Appendix A Q3]: imported from Inventory only. Other Inventory-only JOs (Nap Audit and similar) are out of scope: not imported, listed in the report.
- CRM JOs with no Inventory copy: never dispatched. Imported from CRM only.
- Per field group, the winner is set in [0001](../decisions/0001-system-of-record.md).

### 3.2 Column mapping

| Legacy column | Nexus field | Transform | Notes |
|---|---|---|---|
| CRM `job_orders.id` | `legacy_crm_id`, `legacy_id_map` | | |
| Inventory `job_orders.id` | `legacy_inventory_id`, `legacy_id_map` | | |
| CRM `jo_number` (Inventory copy for OSP/NA) | `jo_number` | as is | [0009](../decisions/0009-business-numbers.md) collision rule |
| CRM `jo_description` / Inventory `jo_description` | `type` | table §3.3 | Vocabularies differ [I:WORKFLOWS §W5] |
| CRM `dispatch_status` + call card stage, Inventory `dispatch_status` + `system_status` | `status`, `hold_reason` | table §3.4 | |
| CRM `jo_source` | `source` | Internal → `INTERNAL`; External Client → `EXTERNAL_CLIENT`; From Main Office (Converge) → `CONVERGE` | CHECK values [C:DATABASE §2.3] |
| CRM `datetime_of_jo` | `jo_at` | Manila → UTC | |
| CRM `client_id`, `subscriber_id` | `customer_id` | via customer map; subscriber wins if both | |
| CRM `partner_id` / Inventory `partner_id` | — | filter only: JOs of other partners are skipped (§1.1); Inventory value wins | CRM is NULL on CX and MP JOs [C:TECHNICAL-DEBT §P2 D13] |
| CRM `partners` (text) | — | dropped | Legacy dual-write [C:DATABASE §3] |
| CRM `call_card_tracker.agent` | `agent_id` | via user map | |
| CRM `call_card_tracker.freelance_id` | `external_agent_id` | Phase 2 | |
| CRM `call_card_tracker.plan`, `plan_type` | `plan_id` (via `plans` by family + name) | Inventory value wins if it later edited them [I:WORKFLOWS §W6]; unmatched names reported | Inventory stores `plan|type` pipe strings [I:DATABASE §8 #2] → split |
| CRM `call_card_tracker.source_of_sales` | `sales_source_id` (via `sales_sources` by name) | | Unmatched names reported |
| CRM `call_card_tracker.installation_type`, `is_complementary`, `installation_schedule`, `instant_installation`, `datetime_of_closed_deal` | `installation_type`, `is_complementary`, `installation_schedule`, `instant_install`, `closed_deal_at` | Manila → UTC | |
| CRM `sales_verified_by/at`, `omd_validated_by/at`, `cx_called_by/at` | `verified_*`, `validated_*`, `confirmed_*` | via user map | No FK in legacy [C:DATABASE §2.2] |
| CRM `province/city/barangay` / Inventory address fields | `service_*` | Inventory wins when set | |
| CRM / Inventory `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation` | `dispatched_at`, `completed_at`, `activated_at` | Inventory wins; zero dates → NULL | [I:DATABASE §8 #1] |
| `dispatch_remarks`, `nap_code`, `actual_nap_code`, `modem_serial_number`, `bundle_box_serial_number`, `converge_jo_number` | same | Inventory wins | |
| Inventory `port_number` | `nap_port_number` | int | |
| Inventory `quality_evaluation` | `quality_evaluation` | Standard / Substandard | |
| Inventory `system_status = Done` | `materials_encoded_at` | = date of the linked `usages` row | |
| Inventory `team_id`, `leader_id`, `driver_id`, `jo_members` | Phase 3 `job_order_dispatches` | | |
| Inventory `remarks_classification` pivots | Phase 3 `job_order_remarks` | | |
| Inventory `osp_task_1..11` | Phase 3 (OSP detail) | | UNKNOWN meaning |
| Inventory `attachments` (legacy pipe string), `jo_attachments` | `files` | [0006](../decisions/0006-file-storage.md) | Name collisions [I:TECHNICAL-DEBT §P1-8] |
| Inventory `initial_crm_partner_id`, `updated_fields`, `old_plan`, `new_plan` | — | dropped / kept in report | `updated_fields` has no writer [I:DATABASE §6] |
| CRM `created_by`, `created_at` | same | via user map | CRM JOs have no `updated_at` [C:DATABASE §2.3] |

### 3.3 `jo_description` → `type`

| CRM value | Inventory value | Nexus `type` |
|---|---|---|
| For Activation | Activation | `ACTIVATION` |
| For Repair | Repair | `REPAIR` |
| For Site Transfer | Site Transfer | `SITE_TRANSFER` |
| For Relocation | Relocation | `RELOCATION` |
| For Visit | For Visit | `VISIT` |
| For Modem Pull Out | Modem Pull Out (and the typo "Modem Pull Outs") | `MODEM_PULL_OUT` |
| OSP | OSP | `OSP` |
| — | Nap Audit and other Inventory-only values | Out of scope; not imported, reported |
| rewiring, IPTV, others | ? | Exact strings UNKNOWN [C:FEATURES §F6]; found by profiling |

### 3.4 Status mapping

**JOs** (use the Inventory `dispatch_status` when the JO has an Inventory copy, else the CRM one):

| Legacy `dispatch_status` | Nexus `status` |
|---|---|
| For Dispatch | `FOR_DISPATCH` |
| Dispatched | `DISPATCHED` |
| Pending | `PENDING` |
| Rescheduled | `RESCHEDULED` |
| Full Nap | `FULL_NAP` |
| Overspan | `OVERSPAN` |
| Cancelled | `CANCELLED` |
| FOC Installed | `FOC_INSTALLED` |
| Activated | `ACTIVATED` |
| Resolved | `RESOLVED` |
| Done (CRM only) | `ACTIVATED` if type `ACTIVATION`, else `RESOLVED`. Reported. |
| NULL or other | Reported. Not imported until resolved. |

**Close deals without a JO** (from `call_card_tracker`; `agent_status` ∈ Close Deal, BC Close Deal):

| `current_stage` | Stage status | Nexus `status` | `hold_reason` |
|---|---|---|---|
| Sales Agent / Sales Admin | `sales_status` For Verification | `FOR_VERIFICATION` | — |
| Sales Agent / Sales Admin | For Compliance | `FOR_VERIFICATION` | `FOR_COMPLIANCE` |
| OMD | `omd_status` For Validation | `FOR_VALIDATION` | — |
| OMD | For Compliance | `FOR_VALIDATION` | `FOR_COMPLIANCE` |
| OMD | Blacklisted | `BLACKLISTED` | — |
| CX | `cx_status` For Confirmation | `FOR_CONFIRMATION` | — |
| CX | For Payment / For Callback / Rescheduled / Unreachable | `FOR_CONFIRMATION` | `FOR_PAYMENT` / `FOR_CALLBACK` / `CUSTOMER_RESCHEDULED` / `UNREACHABLE` |
| any other combination | | Reported | |

**Close deals with a JO:** the JO status wins. The stage columns are ignored. They may be stale: the trigger moves cards to OMD while `omd_status` still says Validated [C:WORKFLOWS §2.3]. If a card has several JOs (reuse or duplicate, [C:TECHNICAL-DEBT §P2 D18]), the newest is the card's JO and the older ones are imported as separate, reported JOs.

**Leads** (other `agent_status` values) → Phase 2 `leads`. No JO.

### 3.5 History → `job_order_status_history`

| Legacy source | Nexus | Notes |
|---|---|---|
| Inventory `jo_dispatched_logs` (one row per JO per dispatch date) | One history row per log row: `to_status` = mapped `dispatch_status`, `created_at` = `datetime_of_dispatch`, `origin = LEGACY_IMPORT` | Future-dated rows were deleted on edit, so history has gaps [I:DATABASE §6]. Rows also feed Phase 3 `job_order_dispatches`. |
| CRM | Nothing to import | No history exists [C:DATABASE §6] |
| Every imported JO | One final row: `from_status = NULL`, `to_status` = current status, `origin = LEGACY_IMPORT` | Gives every JO a starting point |

## 4. Later-phase tables (table level)

| Legacy table | Nexus entity | Phase | Key notes |
|---|---|---|---|
| CRM `call_card_tracker` (non close deals) | `leads` | 2 | |
| CRM `client_requirements` | `files` (`CUSTOMER_KYC`) | 2 | Paths → bucket objects. Wrong-column delete left orphans [C:TECHNICAL-DEBT §P2 D21] |
| CRM `teams` | `sales_teams` | 2 | |
| CRM `freelance_agents` | `external_agents` | 2 | Q0011-1 |
| CRM `isp_providers` | `isp_providers` | 2 | Name not unique in legacy → dedupe |
| CRM `plan_points` + frontend plan list | `plans` | 2 | Matched by string today [C:DATABASE §3] |
| Inventory `teams`, `team_members` | `crews`, `crew_members` | 3 | Other partners' teams skipped (§1.1) |
| Inventory `jo_dispatched_logs`, `jo_logs_members`, `jo_logs_remarks_*` | `job_order_dispatches`, `job_order_dispatch_members`, `job_order_remarks` | 3 | |
| Inventory `jo_members`, `jo_remarks_*` | snapshot on the latest dispatch, `job_order_remarks` | 3 | |
| Inventory `jo_sub_standard_evaluations` | `job_order_quality_items` | 3 | |
| CRM `dispatch_call_logs` | `job_order_contact_attempts` | 3 | `start/end_time` are time-only → combine with the log date [C:DATABASE §2.3] |
| Inventory local `dispatch_call_logs` | Dropped | 3 | Pointer copy of the CRM row [I:DATABASE §2.2] |
| Inventory `service_acceptance_reports`, `sar_materials` | same | 3 | Base64 signatures → PNG files |
| CRM `modem_pull_out` + Inventory `modem_pull_out` | `modem_pull_outs` | 3 | Merge on JO |
| Inventory `units`, `categories`, `materials`, `locations`, `allocations`, `serials`, `reels` | same / `stock_locations`, `stock_balances` | 4 | Literal `main`/`installed` → location row / status [I:DATABASE §8 #3]. See [Warehouse cutover checks](WAREHOUSE-CUTOVER.md) for status mappings and opening-balance reconciliation. |
| Inventory `deliveries`, `delivered_materials`, `delivery_attachments` | `deliveries`, `delivery_lines`, `files` | 4 | Pipe-string attachments [I:DATABASE §8 #2] |
| Inventory `transfers`, `transferred_materials` | `transfers`, `transfer_lines`, `transfer_serials` | 4 | Pipe-string serials split |
| Inventory `usages`, `used_materials` | `usages`, `usage_lines` | 4 | |
| Inventory `terminated_subscribers` | `terminated_subscriber_recoveries` | 4 | |
| Inventory `adjustments`, `activation_error` | `stock_adjustments` | 4 | |
| Inventory `tools`, `tech_declarations`, `tech_declared_items`, `tech_declarations_attachments` | `tools`, `tool_declarations`, `tool_declaration_items`, `files` | 4 | |
| CRM `technical_logs`, `non_technical_logs` | `communication_logs` | 5 | Subscriber cascade not carried |
| CRM `outbound_call_logs`, `survey_call_logs`, `customer_experience_logs`, `inquiries` | same | 5 | Survey: one per JO per type → duplicates reported |
| CRM `nap_ports` + Inventory `naps` | `nap_ports` | 5 | No natural key in CRM [C:DATABASE §2.3] |
| CRM `outages` | `outages` | 5 | Split date/time → `timestamptz` |
| CRM `payment_logs` | `payments` | 6 | `collector_name` is an integer user id [C:DATABASE §2.5]. Duplicate OR numbers reported before the unique constraint |
| CRM `audit_trail_collections` | `ibas_audit_rows` | 6 | Varchar amounts and dates parsed [C:DATABASE §8]. Double imports reported. See the [Collections cutover checks](COLLECTIONS-CUTOVER.md). |
| CRM `daily_payment_collection_summaries` | `daily_collection_summaries` + `files` | 6 | |
| CRM `activation_targets` | `activation_targets` (rows) | 7 | One row per tenant, month, plan family and job order source. See [candidate mappings and open decisions](REPORTING-CUTOVER.md#activation-target-import-review). |

## 5. Dropped legacy tables

| Table | System | Why |
|---|---|---|
| `role_permissions`, `sso_tokens` | CRM | See §1.3 |
| `migration_log`, `collection_data`, `collection_monthly_report`, `port_utilization` | CRM | No code references [C:DATABASE §2.7]. Confirm they are not fed by another process (CRM Q15) |
| `provinces`, `cities`, `barangays` | CRM | No DDL. Replaced by `psgc_locations` [C:DATABASE §2.8] |
| `activation_targets_settings` | CRM | No DDL, handlers unrouted [C:DATABASE §2.8]. Confirm (CRM Q11) |
| `ibas_data` | CRM | **Not dropped, not mapped.** Excluded from the CRM audit. Needs its own audit and decision before use in reports. |
| `sso_tokens`, `requests`, `requested_materials`, `returns`, `returned_materials`, `tool_adjustments`, `tools_technicians_allocations` | Inventory | Live-only, no code reference [I:DATABASE §2.6]. Confirm empty or unused |
| `tools_technician_requests`, `…_request_items`, `…_surrenders`, `…_surrender_items` | Inventory | Already migrated into `tech_declarations` by a command [I:DATABASE §2.5] |
| `dispatch_call_logs` (local pointer) | Inventory | Duplicate of the CRM row |
| `password_reset_tokens`, `failed_jobs`, `personal_access_tokens` | Inventory | Framework |

## 6. ID collisions

| Area | Problem | Handling |
|---|---|---|
| All CRM tables | Serial ids start at 1 [C:README §High-risk H8] | UUIDs + `legacy_id_map`. Never reuse legacy ids as keys. |
| Job orders | CRM and Inventory ids are independent sequences linked by `cct_jo_id` [I:MIGRATION-READINESS §9] | Join on `cct_jo_id`; one Nexus JO per pair |
| Partners | CRM id ≠ Inventory id [I:MIGRATION-READINESS §Appendix A Q4] | Used only to find the home organization (§1.1) |
| Users | Independent ids; optional `crm_user_id` [I:MIGRATION-READINESS §9] | §1.4 |
| Job-order numbers | Inventory copies CRM numbers without uniqueness [I:DATABASE §5] | Unique per tenant; collisions suffixed and reported |

## 7. Data-quality issues to clean during import

| # | Issue | Source | Import handling |
|---|---|---|---|
| 1 | No UNIQUE on `users.email`, `users.username`, `payment_logs.or_number` | [C:TECHNICAL-DEBT §P1 D11] | Duplicate groups reported, merged by hand |
| 2 | Names stored instead of ids: `subscriber_name`, plan, location, `audit_trail_collections.collector_name`, freelance agents matched by "LAST, FIRST" | [C:DATABASE §8] | Resolved to ids; unresolved reported |
| 3 | Free-text locations, hardcoded to Oriental Mindoro | [C:DATABASE §8], [C:TECHNICAL-DEBT §P3 D35] | Kept as text in Phase 1. Matched to PSGC later. |
| 4 | Varchar amounts and dates in `audit_trail_collections` | [C:DATABASE §8] | Parsed; failures reported |
| 5 | Audit-trail CSV imported twice doubles totals | [C:WORKFLOWS §5.1] | Row hash de-duplication |
| 6 | Status vocabularies duplicated and drifting (For Activation vs Activation, "Completed" that does not exist, 10 of 13 CX categories) | [C:TECHNICAL-DEBT §P2 D24] | Mapping tables §3.3–3.4 |
| 7 | Zero dates, split date/time columns | [I:DATABASE §8 #1], [C:DATABASE §6] | NULL + report; merged into `timestamptz` |
| 8 | Pipe-delimited values (`plan`, attachments, transferred serials) | [I:DATABASE §8 #2] | Split |
| 9 | `serials.location` mixes ids and literals | [I:DATABASE §8 #3] | Location rows + status |
| 10 | Subscribers matched by name, duplicated across apps without a shared key | [I:DATABASE §8 #4–5] | §2, never auto-merged by name |
| 11 | JO, plan and subscriber fields may disagree between CRM and Inventory after non-atomic writes | [I:DATABASE §8 #8] | Field-group winner + report |
| 12 | Attachments overwritten by same-name uploads | [I:DATABASE §8 #7] | Flag JOs sharing a file |
| 13 | `inquiries.subscriber_id`, `encoded_by` are bigint referencing int keys | [C:DATABASE §8] | Cast |
| 14 | Live schema may differ from the repo (CRM dump is mid-migration; Inventory has no DDL for core tables) | [C:DATABASE §8 #8], [I:DATABASE §1] | Introspect production before coding the import |
| 15 | CX and modem pull-out JOs have no partner | [C:TECHNICAL-DEBT §P2 D13] | Take the Inventory partner if dispatched; else treated as home organization |
| 16 | Negative or inconsistent stock counters possible | [I:TECHNICAL-DEBT §P1-10] | Reconciled before opening balances |
