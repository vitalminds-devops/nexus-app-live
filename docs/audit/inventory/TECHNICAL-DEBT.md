# Technical Debt — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Controller paths are relative to `app/Http/Controllers/`.

## P1 — Security and data integrity

| ID | Description | Evidence | Label | Impact |
|---|---|---|---|---|
| P1-1 | Inventory writes, inserts and **deletes rows in the CRM database** directly (job orders, call card tracker, subscribers, technical logs, call logs). CRM business rules are bypassed | `ForDispatchCrmController.php:580-605`; `JobOrderController.php:756-835,1089-1099,1203-1205,1431-1443,1769`; `CallLogController.php:33`; `PullOutController.php:174` | CONFIRMED | CRM data can be changed or lost by Inventory bugs; tight schema coupling |
| P1-2 | Cross-DB writes are not atomic. Some paths run CRM/PMS writes with **no** transaction on that connection; others commit local first, then remote | `JobOrderController.php:394,756` (no pgsql txn); `PullOutController.php:29,174`; `ForDispatchCrmController.php:610-611` | CONFIRMED | Divergent JO status/dates between CRM, PMS and Inventory after partial failures |
| P1-3 | Write endpoints with no role check, incl. PMS NAP create/update/delete and deleting **any** local JO via `DELETE /api/nap-ports/audit/{joId}` | `routes/web.php:298-305`; `PmsNapPortController.php:597-641` | CONFIRMED | Any staff account (CX, Viewer, Partner) can alter PMS data and delete JOs |
| P1-4 | `/reports/*` role middleware chained after `group()` and never applied | `routes/web.php:223`; `RouteRegistrar.php:192-197` | CONFIRMED | All staff can export every report |
| P1-5 | Partner-role data scoping only in 2 of 4 Monitoring lists; none in reports, dashboard, JO export | `MonitoringController.php:87,427` vs `:822,1006` | CONFIRMED | Partner users can see other partners' JOs and subscriber data |
| P1-6 | Technician password = username derived from name; no forced change; no login throttle; inactive technicians can log in | `TechnicianController.php:42-46`; `TechnicianAuthController.php:19-50` | CONFIRMED | Account takeover of technician accounts |
| P1-7 | SAR create/update not scoped to the technician's JOs | `SarController.php:15-30` | CONFIRMED | Any technician can overwrite any SAR |
| P1-8 | JO/usage/pull-out attachments saved under the client's original file name in one shared folder, with no type/size validation | `JobOrderController.php:632-641`; `UsageController.php:176`; `PullOutController.php:78` | CONFIRMED | Evidence files overwritten across JOs; deleting from one JO deletes another's file |
| P1-9 | `syncFromCrm`, `syncFromPms`, `bulkUpdateJO`, `updatePms` have no `validate()`; CRM row data (`crm_data`) is trusted from the browser | `ForDispatchCrmController.php:268-295`; `ForDispatchPmsController.php:51-60`; `JobOrderController.php:871-892` | CONFIRMED | Arbitrary `cct_jo_id` can be linked; malformed data written to CRM |
| P1-10 | Usage encoding decrements stock with no sufficiency check and no row locks; re-encoding a `Done` JO not blocked server-side | `UsageController.php:81-346` | CONFIRMED (code) / INFERRED (negative stock) | Wrong inventory counts |
| P1-11 | Raw exception messages (and file/line) returned in JSON | `ForDispatchCrmController.php:623-628`; many `'error' => $e->getMessage()` | CONFIRMED | Information disclosure |
| P1-12 | All three DB connections read `DATABASE_URL`; setting it would point CRM and PMS at the same DB | `config/database.php:48,68,88` | CONFIRMED | Misconfiguration could write Inventory data into the wrong DB |
| P1-13 | `deleteJo` deletes attachment files before the DB commit | `JobOrderController.php:1155-1159,1209` | CONFIRMED | Files lost if DB delete fails |
| P1-14 | Subscriber auto-match by lower-cased name OR account number | `ForDispatchCrmController.php:301-318` | CONFIRMED | JOs attached to the wrong subscriber |

## P2 — Functional defects

| ID | Description | Evidence | Label | Impact |
|---|---|---|---|---|
| P2-1 | `deleteJo` checks `'Modem Pull Outs'` but the description is `'Modem Pull Out'`; the CRM `modem_pull_out` delete never runs and `technical_logs` are nulled instead. Activation branch reads a row and does nothing | `JobOrderController.php:1185-1200`; `ForDispatchCrmController.php:292` | CONFIRMED | Orphan CRM pull-out rows |
| P2-2 | Every UI-created user must have `partner_id`, and login sends any user with a partner to Monitoring instead of Dashboard | `UserController.php:53`; `Auth/AuthenticatedSessionController.php:37-39` | CONFIRMED (code) / INFERRED (effect) | Dashboard landing effectively unreachable after login |
| P2-3 | `$jo->partner->crm_partner_id` throws when partner is null or unmapped | `ForDispatchCrmController.php:590`; `JobOrderController.php:774,1098,1441,1626` | CONFIRMED (code) / INFERRED (error) | 500 errors; for a null `crm_partner_id` CRM `partner_id` is set to NULL |
| P2-4 | NAP port `deployed_ports` written with key not in `$fillable` (`deployed_port`) | `PmsNapPortController.php:677`; `app/Models/PmsNapPorts.php` fillable | CONFIRMED | Deployed port count not saved |
| P2-5 | Routes point to non-existent controller methods | `routes/web.php:281-282` | CONFIRMED | 500 if called |
| P2-6 | `RegistrationTest` and `AuthenticationTest` target disabled routes / old field names | `routes/auth.php:15-18`; `tests/Feature/Auth/AuthenticationTest.php:15-16` | INFERRED (not run) | Test suite red |
| P2-7 | Technician logout invalidates the whole shared session | `TechnicianAuthController.php:57` | INFERRED | Staff logged out unexpectedly |
| P2-8 | `sar_number` generated without lock against a unique index | `ServiceAcceptanceReport.php:19-35` | INFERRED | Concurrent SAR creation fails |
| P2-9 | `encodePmsUsage` reads `material['material_id']` but validates `material['code']` | `UsageController.php:529,564` | CONFIRMED | Undefined index → 500 if frontend omits it |
| P2-10 | `Adjustment` / `ActivationError` set `UPDATED_AT = 'null'` (string) | models | CONFIRMED | Update would target a column named `null` |
| P2-11 | `JobOrder::usedMaterials()` relation needs `used_materials.job_order_id`, which is not in that model's columns | `app/Models/JobOrder.php:145`; `UsedMaterial` fillable | INFERRED | Relation returns nothing or errors |
| P2-12 | Menu vs route mismatches (BC Officer dashboard, Viewer reports) | `AuthenticatedLayout.tsx:96,216`; `routes/web.php:64,223` | CONFIRMED | Confusing access |

## P3 — Maintainability

| ID | Description | Evidence | Label | Impact |
|---|---|---|---|---|
| P3-1 | No baseline schema; core tables have no migrations | `database/migrations/` | CONFIRMED | Cannot rebuild DB from repo |
| P3-2 | God controllers with inline SQL and business rules (2,579 / 1,976 / 1,891 / 1,118 lines); no service layer, no policies | `JobOrderController.php`, `WarehouseDashboardController.php`, `ReportController.php`, `MonitoringController.php` | CONFIRMED | High change risk |
| P3-3 | CRM mirror logic duplicated across 6+ handlers with different field subsets | §P1-1 refs | CONFIRMED | CRM fields drift |
| P3-4 | JO log upsert + future-log delete duplicated in `updateDispatchedJO`, `bulkUpdateJO`, `syncFromCrm`, `syncFromPms` | `JobOrderController.php:663-740`; `ForDispatchCrmController.php:499-558`; `ForDispatchPmsController.php:300-335` | CONFIRMED | Inconsistent history |
| P3-5 | Free-text statuses; no enums or constants | DATABASE §4 | CONFIRMED | Typos become bugs (P2-1) |
| P3-6 | Pipe-delimited values in columns | DATABASE §8 | CONFIRMED | Hard to query/migrate |
| P3-7 | Only one feature has automated tests | `tests/e2e/declarations.spec.ts` | CONFIRMED | Regressions undetected |
| P3-8 | Synchronous heavy reports with 2 GB memory and `exit` | `ReportController.php:44`; `ToolController.php:326,571` | CONFIRMED | Timeouts; bypasses middleware after-hooks |
| P3-9 | `.env.example` missing `PMS_DB_*`, `PGSQL_*`, attachment paths | `.env.example` | CONFIRMED | Broken fresh installs |
| P3-10 | Hardcoded Windows paths as config fallbacks | `config/filesystems.php:61,67` | CONFIRMED | Non-portable |
| P3-11 | Desktop and mobile nav duplicated | `AuthenticatedLayout.tsx:96-290` vs `381-492` | CONFIRMED | Gating drift |
| P3-12 | No CI, no Docker, no static analysis | repo root | CONFIRMED | Manual deploys |

## Dead or unused code

| Item | Evidence | Label |
|---|---|---|
| `framer-motion`, direct Guzzle, `zipstream-php`, Sanctum tokens, Sail | [DEPENDENCIES §7](DEPENDENCIES.md#7-unused-packages-config-and-code-confirmed-by-grep) | CONFIRMED |
| `Pages/Dashboard.tsx`, `Auth/Register.tsx`, `welcome.blade.php`, `RegisteredUserController` | same | CONFIRMED |
| Commented blocks: `PmsNapPortController.php:24-66`, `WarehouseDashboardController.php:1488-1750`, `ReportController.php:1611-end`, `ForDispatchCrmController.php:415-458` | files | CONFIRMED |
| Unused disks `jo_attachments`, `delivery_attachments` | `config/filesystems.php:59-68` | CONFIRMED |
| Misplaced `database/2014_10_12_000000_create_users_table.php` | path | CONFIRMED |
| Legacy tool tables only read by `tools:migrate-declarations` | `MigrateToolsToTechDeclaration.php` | CONFIRMED |
| Commented `Tool::allocations()` to non-existent `ToolsTechniciansAllocation` | `app/Models/Tool.php:21` | CONFIRMED |
| `job_orders.updated_fields` fillable, no writer found | grep | INFERRED |
| Untracked root installer scratch files | repo root | CONFIRMED |
