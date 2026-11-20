# Database — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. No database was queried. Everything here comes from migrations, models, and query code.

> **Schema provenance warning (CONFIRMED).** The repo has no create-migration for the core tables (`users`, `job_orders`, `materials`, `serials`, `subscribers`, `teams`, `technicians`, …). The 25 custom migrations only add tables or columns to an existing legacy schema (e.g. `database/migrations/2026_07_15_004836_create_partners_table.php:15-19` runs `UPDATE job_orders …`). Column lists below for those tables come from model `$fillable` arrays and queries. The live DDL is UNKNOWN.

## 1. Engine and connections

| Connection | Driver | Env prefix | Local DB name (`.env`) | Role | Evidence | Label |
|---|---|---|---|---|---|---|
| `mysql` (default) | MySQL, `utf8mb4_unicode_ci`, strict | `DB_*` | `myfi_inventory_db` | Inventory system of record | `config/database.php:18,46-64` | CONFIRMED |
| `myfi_pms` | MySQL, `utf8mb4_unicode_ci` | `PMS_DB_*` | `myfinet_pms_db_09_29_2026` | PMS: JOs, NAP ports, material usage, projects | `config/database.php:66-84` | CONFIRMED |
| `pgsql` | PostgreSQL, `public` schema, `sslmode=prefer` | `PGSQL_*` | `crm-local` | **CRM database** — read, written, and rows deleted | `config/database.php:86-99` | CONFIRMED |
| `sqlite`, `sqlsrv` | — | — | — | Framework defaults; unused | `config/database.php:38-44,101-114` | CONFIRMED |

The CRM PostgreSQL is accessed with the **same credentials for reads and writes**. Whether the production user is read-only is UNKNOWN. The code needs write access (see §10 and [API-INTEGRATIONS §4](API-INTEGRATIONS.md#4-external-integrations)).

## 2. Table inventory

PK is `id` (auto-increment integer) unless stated. "FK (DDL)" means declared in a migration. "Soft FK" means only used in code.

### 2.1 Identity and organisation

| Table | Columns of note | PK | FKs | Source | Label |
|---|---|---|---|---|---|
| `users` | `username`, `email`, `password` (bcrypt), `first_name`, `last_name`, `position`, `department`, `role`, `status`, `partner_id`, `crm_user_id`, `email_verified_at`, `remember_token` | `id` | `partner_id → partners.id` (DDL, null on delete); `crm_user_id` → CRM `users.id` (soft) | `app/Models/User.php:20-32`; `2026_09_12_195121_add_partner_id_to_users_table.php:15-19`; `2026_06_18_033714_…:15-16` | CONFIRMED (create DDL missing) |
| `technicians` | `username`, `email`, `password`, `first_name`, `last_name`, `position`, `area`, `role`, `partner_id`, `status`, `is_creating_adjustment` | `id` | `partner_id → partners.id` (DDL) | `app/Models/Technician.php:14-26`; `2026_07_15_004836_…:41-47` | CONFIRMED (create DDL missing) |
| `partners` | `name`, `crm_partner_id`, `created_by`, `updated_by` | `id` (bigint) | `created_by/updated_by → users.id` (DDL); `crm_partner_id` → CRM `partners.id` (soft, validated on write) | `2026_07_15_004836_…:23-31`; `2026_09_18_112854_…:15`; `PartnerController.php:33,54` | CONFIRMED |
| `teams` | `name`, `location_id`, `leader_id`, `driver_id`, `driver` (legacy text), `area`, `partner_id`, `status`, `user_id` | `id` | `leader_id/driver_id → technicians.id`, `partner_id → partners.id` (DDL) | `app/Models/Team.php`; `2026_07_15_025615_…:15-19` | CONFIRMED (create DDL missing) |
| `team_members` | `team_id`, `technician_id` | `id` | → `teams` (cascade), → `technicians` | `2026_07_15_005921_…:14-20` | CONFIRMED |
| `locations` | `name`, `description`, `status` | `id` | — | `app/Models/Location.php` | CONFIRMED (DDL missing) |
| `password_reset_tokens`, `failed_jobs`, `personal_access_tokens` | Framework | | | `database/migrations/2014_*`, `2019_*` | CONFIRMED |

### 2.2 Job orders and dispatch

| Table | Columns of note | PK | FKs | Source | Label |
|---|---|---|---|---|---|
| `job_orders` | ~75 columns. Keys: `jo_number`, `jo_description`, `dispatch_status`, `system_status`, `cct_jo_id` (→ CRM), `pms_jo_id` (→ PMS), `partner_id`, `initial_crm_partner_id`, `team_id`, `leader_id`, `driver_id`, `subscriber_id`, `nap_id`, `nap_port_id` (→ PMS), `port_number`, `datetime_of_jo/dispatch/completion/activation`, `modem_serial_number`, `bundle_box_serial_number`, `converge_jo_number`, `plan` (pipe `plan|type`), `old_plan`, `new_plan`, address fields, `osp_task_1..11`, `attachments` (legacy), `created_by`, `updated_by`, `updated_fields` | `id` | `partner_id → partners`, `leader_id/driver_id → technicians` (DDL); rest soft | `app/Models/JobOrder.php` fillable; `2026_07_15_004836_…:59-65`; `2026_07_18_192144_…:21-25`; `2026_09_24_191345_add_pms_columns…:15-20`; `2026_09_24_191345_add_nap_port_id…:15-16`; `2026_09_18_143208_…:15` | CONFIRMED (create DDL missing) |
| `jo_members` | `job_order_id`, `technician_id` | `id` | → `job_orders` (cascade), → `technicians` | `2026_07_18_191928_…:14-20` | CONFIRMED |
| `jo_remarks_classifications` | `job_order_id`, `classification` | `id` | → `job_orders` (cascade) | `2026_07_18_193409_…` | CONFIRMED |
| `jo_remarks_sub_classifications` | `job_order_id`, `sub_classification` | `id` | → `job_orders` (cascade) | `2026_07_18_194034_…` | CONFIRMED |
| `jo_sub_standard_evaluations` | `job_order_id`, `item_name`; no timestamps | `id` | soft | `app/Models/JoSubstandardEvaluation.php` | CONFIRMED (DDL missing) |
| `jo_attachments` | `job_order_id`, `file_name` | `id` | → `job_orders` (cascade) | `2026_07_18_194212_…` | CONFIRMED |
| `jo_dispatched_logs` | `jo_id`, `datetime_of_dispatch`, `datetime_of_completion`, `team_started/ended`, `dispatch_status`, `dispatch_remarks`, `isVisited`, `partner_id`, `team_id`, `leader_id`, `driver_id`, `sequence_forTomorrowJO`, `sequence_dispatchedJO`, `municipality_groupings`, `created_by`, `updated_by` | `id` | `partner_id`, `leader_id`, `driver_id` (DDL); `jo_id` soft | `app/Models/JoDispatchedLog.php`; `2026_07_18_211516_…` | CONFIRMED (create DDL missing) |
| `jo_logs_members` | `jo_logs_id`, `technician_id` | `id` | → `jo_dispatched_logs` (cascade), → `technicians` | `2026_07_18_211347_…` | CONFIRMED |
| `jo_logs_remarks_classifications`, `jo_logs_remarks_sub_classifications` | `jo_logs_id`, value | `id` | → `jo_dispatched_logs` (cascade) | `2026_07_18_211708_…`, `2026_07_18_211917_…` | CONFIRMED |
| `dispatch_call_logs` (local) | `crm_dispatch_call_logs_id`, `username`, `created_by`, `created_at` | UNKNOWN | soft → CRM `dispatch_call_logs.id` | `app/Http/Controllers/CallLogController.php:46-51` | CONFIRMED (no model, no DDL) |
| `subscribers` (local) | `account_number`, `name`, `status` | `id` | — | `app/Models/Subscriber.php`; `SubscriberController.php:220-224` | CONFIRMED (DDL missing) |
| `naps` | `nap_code`, `latitude`, `longitude`, address, `created_by`, `updated_by` | `id` | — | `app/Models/Nap.php` | CONFIRMED (table name INFERRED from Laravel convention) |
| `service_acceptance_reports` | `job_order_id`, `sar_number` (unique), ~60 test/signature fields; signatures as `longText` | `id` | → `job_orders` (cascade) | `2026_10_10_165357_…:11-87` | CONFIRMED |
| `sar_materials` | `sar_id`, `material_code`, `quantity`, serial/reel fields | `id` | → `service_acceptance_reports` (cascade). `material_code` uses `->constrained()` on a string column, which does not create a FK | `2026_10_13_150201_…:16-17` | CONFIRMED |

### 2.3 Inventory

| Table | Columns of note | PK | FKs | Source | Label |
|---|---|---|---|---|---|
| `materials` | `code`, `description`, `unit_id`, `unit_price`, `category_id`, `beginning_inventory`, `system_inventory`, `available_for_request`, `type`, `status`, `newly_uploaded_serials`, `user_id` | **`code` (string, non-incrementing)** | soft → `units`, `categories` | `app/Models/Material.php` (`$primaryKey='code'`) | CONFIRMED (DDL missing) |
| `categories` | `name`, `description`, `status`, `user_id` | `id` | — | `app/Models/Category.php` | CONFIRMED |
| `units` | `unit`, `description`, `status`, `user_id` | `id` | — | `app/Models/Unit.php` | CONFIRMED |
| `allocations` | `location_id`, `material_code`, `quantity` (stock per location) | `id` | soft | `app/Models/Allocation.php` | CONFIRMED |
| `serials` | `material_code`, `delivery_id`, `serial_no`, `mac_address`, `status`, `location` (`main`/`installed`/location id as string), `user_id`, `date_created` | `id` | soft | `app/Models/Serial.php` (`CREATED_AT='date_created'`) | CONFIRMED |
| `reels` | `material_code`, `delivery_id`, `serial_no`, `reel_no`, `total_meter`, `remaining_meter`, `location` | `id` | soft | `app/Models/Reel.php` | CONFIRMED |
| `deliveries` | `delivery_date`, `mrf_number`, `shipping_number`, `attachments` (legacy pipe string), `user_id` | `id` | — | `app/Models/Delivery.php`; `2026_08_29_133743_…:22-25` | CONFIRMED |
| `delivered_materials` | `delivery_id`, `material_code`, `quantity`, `balance`, `for_request` | `id` | soft | `app/Models/DeliveredMaterial.php` | CONFIRMED |
| `delivery_attachments` | `delivery_id`, `file_name` | `id` | → `deliveries` (cascade) | `2026_08_29_133743_…:14-20` | CONFIRMED |
| `transfers` | `date_transferred`, `location_id_from`, `location_id_to`, `remarks`, `user_id` | `id` | soft | `app/Models/Transfer.php` | CONFIRMED |
| `transferred_materials` | `transfer_id`, `material_code`, `quantity_transferred`, `balance`, `for_request`, `serials` (pipe string) | `id` | soft | `app/Models/TransferredMaterial.php` | CONFIRMED |
| `usages` | `job_order_id`, `subscriber_id`, `location_id_from`, `ticket_number`, `sar_number`, `status`, `jo_description`, `plan`, dates, `attachments` (pipe string), `user_id` | `id` | soft | `app/Models/Usage.php` | CONFIRMED |
| `used_materials` | `usage_id`, `material_code`, `material_code_old_sn`, `modem_old_serial_no`, `modem_new_serial_no`, reel meters, `quantity`, `oldSN_status`, `newSN_status`, snapshot fields | `id` | soft | `app/Models/UsedMaterial.php` | CONFIRMED |
| `modem_pull_out` (local) | `job_order_id`, `subscriber_id`, `material_code`, `actual_serial_no`, `existing_serial_no`, `sn_status` | `id` | soft | `app/Models/ModemPullOut.php` | CONFIRMED |
| `terminated_subscribers` | `subscriber_id`, `material_code`, `serial_no`, `date_pulled_out`, `car_crew_name`, `nap`, `address`, plans, `sn_status`, `user_id` | `id` | soft | `app/Models/TerminatedSubscriber.php` | CONFIRMED |
| `adjustments` | per-material count reconciliation (`north`, `defective`, `variance`, …) | `id` | soft | `app/Models/Adjustment.php` (read only in `InventorySummaryController`) | CONFIRMED |
| `activation_error` | `location_id_from`, `material_code`, `serial_no`, `date_pulled_out`, `user_id` | `id` | soft | `app/Models/ActivationError.php` | CONFIRMED |

### 2.4 Tools and technician declarations

| Table | Columns of note | FKs | Source | Label |
|---|---|---|---|---|
| `tools` | `name`, `total_qty`, `available_qty`, `defective_qty` | — | `app/Models/Tool.php` | CONFIRMED (DDL missing) |
| `tech_declarations` | `technician_id`, `category` (`SLI/SLR`, `OSP`, `Facilities`), `remarks`, `issue_date`, `declared_date`, `created_by`, `updated_by` | all → `technicians` | `2026_09_21_152446_…`; `2026_11_18_090000_…`; `app/Models/TechDeclaration.php:12` | CONFIRMED |
| `tech_declared_items` | `tech_declaration_id`, `tool_id`, `good`, `defective`, `missing`, `returned` | → `tech_declarations`, → `tools` | `2026_09_21_152814_…` | CONFIRMED |
| `tech_declarations_attachments` | `tech_declaration_id`, `file_name` | → `tech_declarations` | `2026_09_21_153100_…` | CONFIRMED |

### 2.5 Tables referenced in code but missing from DDL

All of these exist only as model or query references: `users`, `technicians`, `teams`, `locations`, `job_orders`, `jo_dispatched_logs`, `jo_sub_standard_evaluations`, `dispatch_call_logs`, `subscribers`, `naps`, `materials`, `categories`, `units`, `allocations`, `serials`, `reels`, `deliveries`, `delivered_materials`, `transfers`, `transferred_materials`, `usages`, `used_materials`, `modem_pull_out`, `terminated_subscribers`, `adjustments`, `activation_error`, `tools`. CONFIRMED.

Legacy tool tables read only by `tools:migrate-declarations`: `tools_technician_requests`, `tools_technician_request_items`, `tools_technician_surrenders`, `tools_technician_surrender_items` (`app/Console/Commands/MigrateToolsToTechDeclaration.php:28,44,66,82`). CONFIRMED.

### 2.6 Possibly unused tables

`docs/system-reference.md:173-177` lists live tables with no model (`requests`, `requested_materials`, `returns`, `returned_materials`, `sso_tokens`, `tool_adjustments`, `tools_technicians_allocations`, …). This audit could not query the DB. UNKNOWN. A grep of `app/` finds no reference to `sso_tokens`, `requests`, or `returns`. CONFIRMED (no code reference).

### 2.7 External tables used by this app

| DB | Table | Access | Evidence | Label |
|---|---|---|---|---|
| CRM | `job_orders` | read, **update**, **insert**, **delete** | `ForDispatchCrmController.php:206-223,580-591`; `JobOrderController.php:756-775,1089-1099,1203-1205,1431-1443,1617-1627,1769`; `PullOutController.php:174-178` | CONFIRMED |
| CRM | `subscribers` | read, **update** (address) | `ForDispatchCrmController.php:598-605`; `JobOrderController.php:828-835`; `CrmSubscriber` model | CONFIRMED |
| CRM | `call_card_tracker` | read, **update** (`plan`, `plan_type`, `installation_schedule`) | `JobOrderController.php:820-822` | CONFIRMED |
| CRM | `technical_logs` | read, **update** (`job_order_id = null`) | `JobOrderController.php:1197-1199` | CONFIRMED |
| CRM | `modem_pull_out` | read, **delete** (dead branch, see TECHNICAL-DEBT) | `JobOrderController.php:1190-1193` | CONFIRMED |
| CRM | `dispatch_call_logs` | read, **insert** | `CallLogController.php:33-43`; `MonitoringController.php:116-128` | CONFIRMED |
| CRM | `clients`, `users`, `partners`, `survey_call_logs` | read | `ForDispatchCrmController.php:63-70`; `UserController.php:29-33`; `CrmPartner` model; `WarehouseDashboardController.php:1098-1099` | CONFIRMED |
| PMS | `job_orders` | read, insert, update, delete | `PmsJobOrder` model; `ForDispatchPmsController.php:153-161`; `PmsNapPortController.php:320-339,627-629` | CONFIRMED |
| PMS | `nap_ports`, `nap_port_details`, `nap_audits` | read, insert, update, delete | `PmsNapPortController.php`; `JobOrderController.php:510-544` | CONFIRMED |
| PMS | `jo_material_usages`, `material_usages`, `sco_material_usage` | read, insert | `UsageController.php:545-577`; `MonitoringController.php:622-628` | CONFIRMED |
| PMS | `project_materials`, `project_material_quantities`, `sco_material_cost` | read, increment | `UsageController.php:583-603` | CONFIRMED |
| PMS | `service_types`, `issue_types`, `maintenance_activity_types`, `site_projects`, `sco_projects`, `materials` | read | `TechDailyJoController.php:33-38`; `MaterialController.php:181` | CONFIRMED |

## 3. Entity relationships

```mermaid
erDiagram
    partners ||--o{ users : "partner_id"
    partners ||--o{ technicians : "partner_id"
    partners ||--o{ teams : "partner_id"
    partners ||--o{ job_orders : "partner_id"
    partners ||--o{ jo_dispatched_logs : "partner_id"
    teams ||--o{ team_members : ""
    technicians ||--o{ team_members : ""
    technicians ||--o{ teams : "leader_id/driver_id"
    locations ||--o{ teams : "location_id (soft)"
    job_orders ||--o{ jo_members : ""
    job_orders ||--o{ jo_remarks_classifications : ""
    job_orders ||--o{ jo_remarks_sub_classifications : ""
    job_orders ||--o{ jo_sub_standard_evaluations : "soft"
    job_orders ||--o{ jo_attachments : ""
    job_orders ||--o{ jo_dispatched_logs : "jo_id (soft)"
    jo_dispatched_logs ||--o{ jo_logs_members : ""
    jo_dispatched_logs ||--o{ jo_logs_remarks_classifications : ""
    job_orders ||--o| service_acceptance_reports : ""
    service_acceptance_reports ||--o{ sar_materials : ""
    subscribers ||--o{ job_orders : "subscriber_id (soft)"
    job_orders ||--o| usages : "job_order_id (soft)"
    usages ||--o{ used_materials : "soft"
    materials ||--o{ allocations : "material_code"
    locations ||--o{ allocations : "location_id"
    materials ||--o{ serials : "material_code"
    materials ||--o{ reels : "material_code"
    deliveries ||--o{ delivered_materials : "soft"
    deliveries ||--o{ delivery_attachments : ""
    transfers ||--o{ transferred_materials : "soft"
    technicians ||--o{ tech_declarations : ""
    tech_declarations ||--o{ tech_declared_items : ""
    tools ||--o{ tech_declared_items : ""
```

Implicit relationships (no FK in DDL):

| From | To | Evidence | Label |
|---|---|---|---|
| `job_orders.cct_jo_id` | CRM `job_orders.id` | `ForDispatchCrmController.php:321`; `JobOrderController.php:1481` | CONFIRMED |
| `job_orders.pms_jo_id` | PMS `job_orders.id` | `ForDispatchPmsController.php:166`; `JobOrder.php:157` | CONFIRMED |
| `job_orders.nap_port_id` | PMS `nap_ports.id` | `JobOrderController.php:495,513` | CONFIRMED |
| `job_orders.initial_crm_partner_id` | CRM `partners.id` | `ForDispatchCrmController.php:329` | CONFIRMED |
| `partners.crm_partner_id` | CRM `partners.id` | `Partner.php:32`; `PartnerController.php:33` | CONFIRMED |
| `users.crm_user_id` | CRM `users.id` | `CallLogController.php:24,39` | CONFIRMED |
| `dispatch_call_logs.crm_dispatch_call_logs_id` | CRM `dispatch_call_logs.id` | `CallLogController.php:47` | CONFIRMED |
| PMS `nap_audits.ims_job_order_id` | Inventory `job_orders.id` | `JobOrderController.php:542`; `PmsNapAudits.php:31` | CONFIRMED (Inventory ID stored in PMS) |
| `serials.location`, `reels.location` | `locations.id` **or** literal `main`/`installed` | `UsageController.php:328,337`; `DeliveryController.php:184` | CONFIRMED (mixed-type column) |
| `used_materials` / `sar_materials` `material_code` | `materials.code` | models | CONFIRMED |
| `JobOrder::usedMaterials()` hasMany `UsedMaterial` | requires `used_materials.job_order_id`, not in fillable | `app/Models/JobOrder.php:145` | INFERRED broken relation |

## 4. Views, functions, triggers, enums

| Item | Finding | Label |
|---|---|---|
| Views / stored procedures / triggers | None in repo | CONFIRMED (none in repo); live DB UNKNOWN |
| DB enums / CHECK constraints | None in migrations; all statuses are free-text strings | CONFIRMED |
| Code-level enum: `users.role` | `Admin, Warehouse, Dispatch, BC Officer, CX, Partner, Viewer` | `UserController.php:51` | CONFIRMED |
| `technicians.role` | Set to `Technician` on create | `TechnicianController.php:47` | CONFIRMED |
| `job_orders.dispatch_status` (edit form) | `Pending, Dispatched, FOC Installed, Activated, Resolved, Cancelled, Full Nap, Overspan, Rescheduled` + `For Dispatch` set on reschedule | `JobOrderController.php:216,482` | CONFIRMED |
| `job_orders.system_status` | `Created, Done, Cancelled` | `ForDispatchCrmController.php:282`; `UsageController.php:346,493` | CONFIRMED |
| `job_orders.quality_evaluation` | `Standard, Substandard` | `JobOrderController.php:380` | CONFIRMED |
| `tech_declarations.category` | `SLI/SLR, OSP, Facilities` | `app/Models/TechDeclaration.php:12` | CONFIRMED |
| `serials.status` | `Good, Defective, Pulled Out, Terminated Subscriber` | `DeliveryController.php:183`; `UsageController.php:327`; `PullOutController.php:132`; `TerminatedSubscriberController.php:104` | CONFIRMED |
| PMS `nap_audits.updated_through` | `SLI`, `OSP` | `JobOrderController.php:541`; `PmsNapPortController.php` | CONFIRMED |

## 5. Business identifiers

| Identifier | Format / source | Uniqueness | Evidence | Label |
|---|---|---|---|---|
| `job_orders.jo_number` (CRM-origin) | Copied from CRM `jo_number` | Not enforced in repo | `ForDispatchCrmController.php:325` | CONFIRMED |
| OSP JO number | `OSP-YYYYMMDD-NNNN`, generated with `lockForUpdate` | App-level | `JobOrderController.php:1317-1340` | CONFIRMED |
| NAP Audit JO number | `NA-YYYYMMDD-NNNN`, `lockForUpdate` | App-level | `PmsNapPortController.php:288-315` | CONFIRMED |
| PMS JO number | Copied from PMS | — | `ForDispatchPmsController.php:170` | CONFIRMED |
| `sar_number` | `SAR-YYYYMMDD-NNNN` in `creating` hook, no lock | DB `unique` | `app/Models/ServiceAcceptanceReport.php:19-35`; migration `:19` | CONFIRMED |
| `materials.code` | Manual entry; PK | PK | `Material.php` | CONFIRMED |
| `serials.serial_no`, `mac_address` | From delivery input | Duplicate check in app | `DeliveryController.php` (duplicate rejection) | CONFIRMED (DB unique UNKNOWN) |
| `reels.reel_no` | From delivery | App check | `DeliveryController.php` | CONFIRMED |
| `subscribers.account_number` | CRM/Converge account number, manual | App check only | `SubscriberController.php:206-211` | CONFIRMED |
| `converge_jo_number` | Upstream telco JO number, manual | — | `JobOrderController.php:343,555` | CONFIRMED |
| NAP code (`poi_name` in PMS) | Uppercased; unique in PMS | `unique:myfi_pms.nap_ports,poi_name` | `PmsNapPortController.php:647,667` | CONFIRMED |
| MRF / shipping number | Delivery header | none | `2026_08_29_133743_…:23-24` | CONFIRMED |
| Technician `username` | `lowercase(first+last)`, no spaces | Not checked for uniqueness | `TechnicianController.php:42-45` | CONFIRMED |

## 6. Ownership, audit, history columns

| Pattern | Tables | Label |
|---|---|---|
| `created_by` / `updated_by` (→ `users.id`) | `partners`, `job_orders`, `jo_dispatched_logs`, `naps`, `modem_pull_out`, `tools` | CONFIRMED |
| `created_by` / `updated_by` (→ `technicians.id`) | `tech_declarations` (DDL FKs to technicians) | CONFIRMED |
| `user_id` (creator) | `materials`, `categories`, `units`, `teams`, `serials`, `deliveries`, `transfers`, `usages`, `terminated_subscribers`, `adjustments`, `activation_error` | CONFIRMED |
| `updated_fields` | `job_orders` fillable; writer not found | CONFIRMED (column) / INFERRED unused |
| History table | `jo_dispatched_logs` is the only history. One row per JO per dispatch date. Future-dated rows are **deleted** on edit | `JobOrderController.php:738-740` | CONFIRMED |
| Audit log of changes | None | CONFIRMED |
| Missing `updated_at` | `deliveries`, `delivered_materials`, `transfers`, `usages`, `used_materials`, `terminated_subscribers` (`UPDATED_AT = null`); `transferred_materials` has neither | CONFIRMED |
| Broken constant | `Adjustment` / `ActivationError` set `UPDATED_AT = 'null'` (string) | CONFIRMED |

## 7. Soft deletion and archival

- No `SoftDeletes` trait on any model. CONFIRMED.
- Deletes are hard: `JobOrderController::deleteJo` (`:1126-1227`) removes the JO, logs, pivots, files, **and the CRM `job_orders` row** (`:1203-1205`). CONFIRMED.
- Status fields (`status = Inactive`) act as logical archive for master data and users. CONFIRMED (`LoginRequest.php:66`).
- No archival process. CONFIRMED.

## 8. Data-quality concerns for migration

| # | Concern | Evidence | Label |
|---|---|---|---|
| 1 | Legacy zero dates (`0000-00-00 00:00:00`) existed in `job_orders` and `jo_dispatched_logs` | `2026_07_15_004836_…:15-19` | CONFIRMED (cleanup ran once; current state UNKNOWN) |
| 2 | Pipe-delimited multi-values: `job_orders.plan`, `old_plan`, `new_plan`, `usages.attachments`, `deliveries.attachments`, `transferred_materials.serials` | `ForDispatchCrmController.php:393-412`; `TransferredMaterial` fillable | CONFIRMED |
| 3 | `serials.location` mixes FK ids and literals (`main`, `installed`) | §3 | CONFIRMED |
| 4 | Subscribers are matched by **lower-cased name OR account number**, then auto-created. Duplicates and wrong matches are likely | `ForDispatchCrmController.php:301-318` | CONFIRMED (code) / INFERRED (data impact) |
| 5 | Local `subscribers` duplicate CRM `subscribers` with different IDs and no CRM ID stored | `Subscriber.php` fillable has no CRM key | CONFIRMED |
| 6 | Status strings are free text; several spellings exist in code (`Modem Pull Out` vs `Modem Pull Outs`) | `JobOrderController.php:1190` vs `ForDispatchCrmController.php:292` | CONFIRMED |
| 7 | Attachments keyed by client file name; same name overwrites another JO's file | `JobOrderController.php:634-641`; `UsageController.php:176`; `PullOutController.php:78` | CONFIRMED |
| 8 | Cross-DB writes are not atomic; CRM/PMS rows can disagree with Inventory after a failure | §API-INTEGRATIONS 4 | CONFIRMED (code) / INFERRED (data impact) |
| 9 | `partners.crm_partner_id` is nullable and not unique | `2026_09_18_112854_…:15` | CONFIRMED |
| 10 | Seeded partner `MYFI` (id 1) was backfilled into all technicians, teams, JOs, logs | `2026_07_15_004836_…:33-71` | CONFIRMED |
| 11 | `nap_ports.deployed_ports` is written via a key not in `$fillable` (`deployed_port`), so it is silently dropped | `PmsNapPortController.php:677`; `PmsNapPorts` fillable | CONFIRMED (code) / INFERRED (data impact) |
| 12 | Signatures stored as base64 text in `service_acceptance_reports` | migration `:82,84` | CONFIRMED |
| 13 | Live row counts | `docs/system-reference.md:22-24` claims ~21.8k JOs, 20.2k serials, 17.3k subscribers | UNKNOWN (not verified) |

## 9. Migration process and tooling

- Laravel migrations for incremental changes only. No baseline schema, no seeders beyond an empty `DatabaseSeeder`. CONFIRMED (`database/seeders/DatabaseSeeder.php`).
- `database/2014_10_12_000000_create_users_table.php` sits outside `migrations/` and is never run. CONFIRMED.
- One-off data fixes are artisan commands (see [SYSTEM-OVERVIEW §4.4](SYSTEM-OVERVIEW.md#44-cli)). CONFIRMED.
- No SQL dumps or schema snapshot in repo. CONFIRMED.
- Nothing manages the CRM or PMS schemas from here. CONFIRMED.

## 10. Entities likely to overlap with CRM and Verifi

| Entity | Inventory table | CRM counterpart (seen from here) | Verifi | Label |
|---|---|---|---|---|
| Job order | `job_orders` | `job_orders` (Inventory mirrors and **writes** it) | UNKNOWN | CONFIRMED (CRM) |
| Partner | `partners` | `partners` (mapped via `crm_partner_id`) | UNKNOWN | CONFIRMED |
| Staff user | `users` | `users` (mapped via `crm_user_id`) | UNKNOWN | CONFIRMED |
| Subscriber / client | `subscribers` (thin: name, account no.) | `subscribers`, `clients` | UNKNOWN | CONFIRMED |
| Call log | `dispatch_call_logs` (pointer only) | `dispatch_call_logs` | UNKNOWN | CONFIRMED |
| Modem pull-out | `modem_pull_out` | `modem_pull_out` | UNKNOWN | CONFIRMED (both exist) |
| Plan / plan type | `job_orders.plan` | `call_card_tracker.plan/plan_type` | UNKNOWN | CONFIRMED |
| Technician, team | `technicians`, `teams` | Not seen in CRM queries | UNKNOWN | CONFIRMED (Inventory-only from this side) |
| NAP / port | `naps` + PMS `nap_ports` | `job_orders.actual_nap_code`, `nap_code` (text) | UNKNOWN | CONFIRMED |
