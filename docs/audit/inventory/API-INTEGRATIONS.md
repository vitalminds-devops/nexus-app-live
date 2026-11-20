# API and Integrations — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Controller paths below are relative to `app/Http/Controllers/`.

## 1. Conventions

| Topic | Finding | Evidence | Label |
|---|---|---|---|
| Transport | Same-origin web routes. Inertia page visits + axios JSON calls. No versioned REST API | `routes/web.php` | CONFIRMED |
| Auth | Laravel session cookie (`web` or `technician` guard). No bearer tokens, no API keys | `config/auth.php` guards; `routes/api.php:17` only Sanctum stub | CONFIRMED |
| CSRF | `VerifyCsrfToken` on all web routes, no exclusions. axios sends `X-XSRF-TOKEN` from cookie | `app/Http/Middleware/VerifyCsrfToken.php:14-16` | CONFIRMED (axios behaviour INFERRED from library default) |
| `/api/*` prefix | Two different things: `routes/api.php` (Sanctum, `api` group) and `/api/*` routes inside `routes/web.php:267-321` (session auth, web group) | `routes/web.php:267`, `RouteServiceProvider.php:32-37` | CONFIRMED |
| Success shape | Not uniform. Seen: `{message}`, `{success:true,message}`, `{status:'success',message}`, DataTables `{draw,recordsTotal,recordsFiltered,data}`, Inertia redirects with `flash.success` | `UserController.php:61`; `JobOrderController.php:856-859`; `ForDispatchCrmController.php:255-260,613-616`; `HandleInertiaRequests.php:39-42` | CONFIRMED |
| Validation errors | Laravel 422 `{message, errors:{field:[...]}}`; some handlers return custom 422 `{error}` | `SubscriberController.php:209`; `PullOutController.php:51-54` | CONFIRMED |
| Server errors | 500 with raw exception text; one handler also returns `file` and `line` | `ForDispatchCrmController.php:623-628`; `JobOrderController.php:864-867` | CONFIRMED |
| File responses | Streamed via `Storage::response` / `download`; PhpSpreadsheet writes to `php://output` and `exit` | `AttachmentController.php:30,91`; `ToolController.php:326,571` | CONFIRMED |

## 2. Internal endpoint catalogue

"auth" = `auth` (web guard) only, no role check. Roles = `role:` middleware. Tables: L = local Inventory, C = CRM pgsql, P = PMS.

### 2.1 Entry and auth

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET | `/` | none | `routes/web.php:50` (closure) | — |
| GET | `/login` | guest | `Auth/AuthenticatedSessionController.php:20` | — |
| POST | `/login` | guest | `Auth/AuthenticatedSessionController.php:31` | L users |
| POST | `/logout` | auth | `Auth/AuthenticatedSessionController.php:48` | — |
| GET/POST | `/forgot-password` | guest | `Auth/PasswordResetLinkController.php:18,30` | L password_reset_tokens |
| GET | `/reset-password/{token}` | guest | `Auth/NewPasswordController.php:22` | — |
| POST | `/reset-password` | guest | `Auth/NewPasswordController.php:35` | L users |
| GET | `/verify-email` | auth | `Auth/EmailVerificationPromptController.php:17` | — |
| GET | `/verify-email/{id}/{hash}` | auth, signed, throttle 6/min | `Auth/VerifyEmailController.php:16` | L users |
| POST | `/email/verification-notification` | auth, throttle 6/min | `Auth/EmailVerificationNotificationController.php:15` | — |
| GET/POST | `/confirm-password` | auth | `Auth/ConfirmablePasswordController.php:19,27` | — |
| PUT | `/password` | auth | `Auth/PasswordController.php:16` | L users |
| GET | `/profile` | auth | `ProfileController.php:19` | — |
| PATCH | `/profile` | auth | `ProfileController.php:30` | L users |
| DELETE | `/profile` | auth (+ current password) | `ProfileController.php:46` | L users |
| GET | `/technician/login` | guest:technician | `Auth/TechnicianAuthController.php:13` | — |
| POST | `/technician/login` | guest:technician | `Auth/TechnicianAuthController.php:19` | L technicians |
| POST | `/technician/logout` | auth:technician | `Auth/TechnicianAuthController.php:53` | — |
| GET | `/api/user` (api group) | auth:sanctum | `routes/api.php:17` | L users |

### 2.2 Dashboard (`/dashboard`, `/data/dashboard/*`)

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET | `/dashboard` | auth, verified, Admin/Warehouse/Dispatch/BC Officer/Viewer | `routes/web.php:62` (closure) | — |
| GET | `/data/dashboard/recent-activity` | auth | `WarehouseDashboardController.php:31` | L |
| GET | `/data/dashboard/completed-jos` | auth | `WarehouseDashboardController.php:140` | L job_orders |
| GET | `/data/dashboard/pie-chart-response-time-repair` (+ `export-…`) | auth | `WarehouseDashboardController.php:239` / `:327` | L job_orders |
| GET | `/data/dashboard/pie-chart-response-time-activation` (+ `export-…`) | auth | `:344` / `:397` | L job_orders |
| GET | `/data/dashboard/line-chart-jo-status` (+ `export-…`) | auth | `:414` / `:511` | L |
| GET | `/data/dashboard/bar-chart-plan-activation` (+ `export-…`) | auth | `:529` / `:597` | L |
| GET | `/data/dashboard/bar-chart-plan-upgrade` | auth | `:613` | L |
| GET | `/data/dashboard/bar-chart-dispatch-status` (+ `export-…`) | auth | `:654` / `:701` | L |
| GET | `/data/dashboard/line-chart-completed-jo` | auth | `:717` | L |
| GET | `/data/dashboard/barline-chart-response-time` (+ `export-…`) | auth | `:801` / `:878` | L |
| GET | `/data/dashboard/bar-chart-team-jo-status` | auth | `:893` | L |
| GET | `/data/dashboard/bar-chart-remarks-classification` (+ `export-…`) | auth | `:937` / `:1019` | L |
| GET | `/data/dashboard/table-survey-ratings` (+ `export-…`) | auth | `:1036` / `:1200` | L job_orders; C job_orders, survey_call_logs |
| GET | `/data/dashboard/bar-table-team-avg-points` (+ `export-…`) | auth | `:1341` / `:1751` | L jo_dispatched_logs, job_orders |

### 2.3 Monitoring (`/monitoring`)

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET | `/monitoring` | auth | `MonitoringController.php:18` | L partners |
| GET | `/monitoring/for-tomorrow-dispatch` | auth (Partner-scoped) | `:26` | L jo_dispatched_logs; C dispatch_call_logs, users, job_orders, clients, subscribers, technical_logs |
| GET | `/monitoring/daily-dispatched` | auth (Partner-scoped) | `:381` | L; P jo_material_usages, material_usages, sco_material_usage; C dispatch_call_logs |
| GET | `/monitoring/pending-not-encoded` | auth (**not** Partner-scoped) | `:822` | L; C (via `attachCrmAndAgingData` `:873`) |
| GET | `/monitoring/jo-history` | auth (**not** Partner-scoped) | `:1006` | L |
| POST | `/monitoring/dispatch-sequence/export` | auth | `:371` | L |
| POST | `/monitoring/update-muni-group` | auth | `:257` | L jo_dispatched_logs |
| POST | `/monitoring/update-sequence` | auth | `:291` | L jo_dispatched_logs |
| POST | `/monitoring/reset-muni-group` | auth | `:331` | L jo_dispatched_logs |
| POST | `/monitoring/update-dispatched-sequence` | auth | `:782` | L jo_dispatched_logs |
| POST | `/monitoring/add-call-log` | auth | `CallLogController.php:10` | **C dispatch_call_logs (insert)**; L dispatch_call_logs |

### 2.4 Manage (`/manage`)

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET/POST/PUT | `/manage/units[/{unit}]` | Admin, Warehouse | `UnitController.php:15,26,46` | L units |
| GET/POST/PUT | `/manage/categories[/{category}]` | Admin, Warehouse | `CategoryController.php:15,26,46` | L categories |
| GET/POST/PUT | `/manage/locations[/{location}]` | Admin, Warehouse | `LocationController.php:17,71,90` | L locations, allocations (hook) |
| GET/POST/PUT | `/manage/materials[/{material}]` | Admin, Warehouse | `MaterialController.php:21,36,61` | L materials, allocations (hook) |
| GET | `/manage/serials` | Admin, Warehouse | `SerialController.php:16` | L serials; C subscribers |
| GET | `/manage/reels` | Admin, Warehouse | `ReelController.php:16` | L reels |
| GET/POST/PUT | `/manage/tools[/{tool}]` | Admin, Warehouse | `ToolController.php:23,146,173` | L tools, tech_declarations |
| GET | `/manage/tech-declaration-logs/export` | Admin, Warehouse | `ToolController.php:194` | L |
| GET | `/manage/tech-declarations/export-summary` | Admin, Warehouse | `ToolController.php:329` | L |
| GET | `/manage/tech-attachments/{filename}` | Admin, Warehouse | `ToolController.php:130` | file |
| GET/POST/PUT | `/manage/technicians[/{technician}]` | Admin, Dispatch | `TechnicianController.php:16,29,60` | L technicians |
| GET/POST/PUT | `/manage/teams[/{team}]` | Admin, Dispatch | `TeamController.php:18,35,71` | L teams, team_members |
| GET/POST/PUT | `/manage/partners[/{partner}]` | Admin, Dispatch | `PartnerController.php:16,29,45` | L partners; C partners (read/validate) |
| GET/POST/PUT | `/manage/users[/{user}]` | Admin | `UserController.php:15,41,64` | L users, partners |
| GET | `/manage/crm-users` | Admin | `UserController.php:26` | C users |

### 2.5 Transactions (`/transaction`)

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET | `/transaction/dispatched` | Admin, Dispatch | `JobOrderController.php:33` | L |
| POST | `/transaction/dispatched/update-jo` | Admin, Dispatch | `JobOrderController.php:206` | L job_orders + pivots + logs + attachments + usages; P nap_port_details, nap_audits; **C job_orders, call_card_tracker, subscribers** |
| POST | `/transaction/bulk-update` | Admin, Dispatch | `JobOrderController.php:871` | L; **C job_orders** |
| DELETE | `/transaction/dispatched/delete-jo/{joId}` | Admin, Dispatch | `JobOrderController.php:1126` | L; **C job_orders (delete), technical_logs** |
| POST | `/transaction/dispatched/update-pms` | Admin, Dispatch | `JobOrderController.php:1790` | L; P job_orders |
| DELETE | `/transaction/dispatched/delete-pms/{joId}` | Admin, Dispatch | `JobOrderController.php:2167` | L; P job_orders |
| POST | `/transaction/job-orders/osp` | Admin, Dispatch | `JobOrderController.php:1301` | L job_orders, naps, logs; **C job_orders (insert)** |
| PUT | `/transaction/job-orders/osp/{jobOrder}` | Admin, Dispatch | `JobOrderController.php:1526` | L; **C job_orders** |
| DELETE | `/transaction/job-orders/osp/{joId}` | Admin, Dispatch | `JobOrderController.php:1738` | L; **C job_orders (delete)** |
| GET | `/transaction/for-dispatch-crm` | Admin, Dispatch | `ForDispatchCrmController.php:20` | L partners |
| POST | `/transaction/for-dispatch-crm/data` | Admin, Dispatch | `ForDispatchCrmController.php:27` | C job_orders, clients, call_card_tracker, users, partners, subscribers, modem_pull_out, technical_logs; L partners |
| POST | `/transaction/for-dispatch-crm/sync` | Admin, Dispatch | `ForDispatchCrmController.php:268` | L subscribers, job_orders, logs, pivots; **C job_orders, subscribers** |
| GET | `/transaction/for-dispatch-pms` | Admin, Dispatch | `ForDispatchPmsController.php:23` | P job_orders, service_types |
| POST | `/transaction/for-dispatch-pms/sync` | Admin, Dispatch | `ForDispatchPmsController.php:51` | P job_orders; L job_orders, logs |
| GET | `/transaction/nap-audit` | Admin, Dispatch | `PmsNapPortController.php:68` | P nap_audits, nap_ports |
| GET | `/transaction/usage` | Admin, Warehouse, Dispatch | `UsageController.php:23` | — |
| POST | `/transaction/usage/data` | Admin, Warehouse, Dispatch | `UsageController.php:28` | L usages |
| POST | `/transaction/encode-usage` | Admin, Warehouse, Dispatch | `UsageController.php:81` | L usages, used_materials, materials, allocations, serials, reels, job_orders |
| DELETE | `/transaction/usage/{usage}` | Admin, Warehouse, Dispatch | `UsageController.php:366` | same, reversed |
| POST | `/transaction/encode-usage/pms` | Admin, Warehouse, Dispatch | `UsageController.php:519` | P usage tables, project_material_quantities, sco_material_cost |
| POST | `/transaction/encode-modem-pull-out` | Admin, Warehouse, Dispatch | `PullOutController.php:17` | L modem_pull_out, serials, materials, allocations, job_orders; **C job_orders** |
| GET | `/transaction/transfer` | Admin, Warehouse | `TransferController.php:18` | L |
| POST | `/transaction/transfer/data` | Admin, Warehouse | `TransferController.php:30` | L transfers |
| POST | `/transaction/encode-transfer` | Admin, Warehouse | `TransferController.php:154` | L transfers, transferred_materials, materials, allocations, serials, reels |
| GET | `/transaction/delivery` | Admin, Warehouse | `DeliveryController.php:18` | L |
| POST | `/transaction/delivery/data` | Admin, Warehouse | `DeliveryController.php:26` | L deliveries |
| POST | `/transaction/encode-delivery` | Admin, Warehouse | `DeliveryController.php:70` | L deliveries, delivered_materials, delivery_attachments, materials, serials, reels |
| GET | `/transaction/terminated-subscriber` | Admin, BC Officer | `TerminatedSubscriberController.php:18` | L |
| POST | `/transaction/encode-terminated-subscriber` | Admin, BC Officer | `TerminatedSubscriberController.php:33` | L terminated_subscribers, serials, materials, allocations |

### 2.6 Reports (`/reports`)

The group's `->middleware(['role:…'])` is chained **after** `->group()` (`routes/web.php:223`). `RouteRegistrar::group()` registers routes immediately and returns the registrar (`vendor/laravel/framework/src/Illuminate/Routing/RouteRegistrar.php:192-197`), so the role middleware is never applied. These routes require only `auth`. CONFIRMED.

| Method | Path | Effective auth | Handler | Tables |
|---|---|---|---|---|
| GET | `/reports/inventory-summary` | auth | `InventorySummaryController.php:17` | L |
| GET | `/reports/get-inventory-summary` | auth | `InventorySummaryController.php:105` | L materials, allocations, adjustments, activation_error |
| GET | `/reports/export-inventory-summary` | auth | `InventorySummaryController.php:113` | L |
| GET | `/reports/usage-summary/export` | auth | `ReportController.php:32` | L |
| GET | `/reports/delivery-summary/export` | auth | `ReportController.php:297` | L |
| GET | `/reports/transfer-summary/export` | auth | `ReportController.php:504` | L |
| GET | `/reports/liquidation-new/export` | auth | `ReportController.php:694` | L + template file |
| GET | `/reports/defective-modem/export` | auth | `ReportController.php:878` | L |
| GET | `/reports/terminated-subscriber/export` | auth | `ReportController.php:1039` | L |
| GET | `/reports/technical-team-attendance/export` | auth | `ReportController.php:1202` | L |
| GET | `/reports/full-nap/export` | auth | `ReportController.php:1430` | L; C job_orders, clients, subscribers, technical_logs |

### 2.7 Session-auth `/api/*` helpers (in `routes/web.php`)

| Method | Path | Auth/roles | Handler | Tables |
|---|---|---|---|---|
| GET | `/api/partners` | auth | `PartnerController.php:74` | L partners |
| GET | `/api/partners/{partner}/technicians` | auth | `TechnicianController.php:94` | L technicians |
| GET | `/api/partners/{partner}/teams` | auth | `TeamController.php:120` | L teams |
| GET | `/api/subscribers/search` | auth | `SubscriberController.php:11` | L subscribers |
| GET | `/api/crm-subscribers/search` | auth | `SubscriberController.php:28` | C subscribers |
| POST | `/api/subscribers/add` | auth | `SubscriberController.php:45` | L subscribers |
| POST | `/api/subscribers/edit/{id}` | auth | `SubscriberController.php:78` | L subscribers |
| GET | `/api/attachments/view/{filename}` | auth | `AttachmentController.php:12` | file |
| GET | `/api/delivery-attachments/view/{filename}` | auth | `AttachmentController.php:98` | file |
| POST | `/api/job-orders/bulk-zip` | auth | `AttachmentController.php:33` | L job_orders, jo_attachments |
| GET | `/api/job-orders/bulk-zip-status/{taskId}` | auth | `AttachmentController::checkZipStatus` — **method does not exist** | — |
| GET | `/api/job-orders/download-zip/{filename}` | auth | `AttachmentController::downloadReadyZip` — **method does not exist** | — |
| GET | `/api/job-orders/{id}/raw` | auth | `JobOrderController.php:2238` | L |
| POST | `/api/job-orders/export` | auth | `JobOrderController.php:2274` | L; C job_orders, clients, call_card_tracker, users, subscribers, modem_pull_out, technical_logs |
| GET | `/api/job-orders/sar/{joId}/download` | auth | `SarController.php:135` | L |
| POST | `/api/job-orders/sar/bulk-download` | auth | `SarController.php:154` | L |
| GET | `/api/nap-codes` | auth | `NapController.php:15` | L naps |
| GET | `/api/nap-ports/search` | auth | `PmsNapPortController.php:128` | P nap_ports |
| GET | `/api/nap-ports/{id}/details` | auth | `PmsNapPortController.php:147` | P nap_port_details |
| POST | `/api/nap-ports/bulk-audit` | auth | `PmsNapPortController.php:182` | P job_orders, nap_port_details, nap_audits; L job_orders, logs |
| POST | `/api/nap-ports/single-update` | auth | `PmsNapPortController.php:511` | P nap_port_details, nap_audits |
| GET | `/api/nap-ports/audit-details/{joId}` | auth | `PmsNapPortController.php:572` | P nap_audits |
| GET | `/api/nap-ports/audit-details` | auth | `PmsNapPortController.php:582` | P nap_audits |
| DELETE | `/api/nap-ports/audit/{joId}` | auth | `PmsNapPortController.php:597` | P nap_audits, job_orders; L job_orders, logs |
| POST | `/api/nap-ports/add` | auth | `PmsNapPortController.php:643` | P nap_ports |
| GET | `/api/materials/getAvailble` | auth:web,technician | `MaterialController.php:100` | L materials |
| GET | `/api/materials/{code}/serials` | auth:web,technician | `MaterialController.php:115` | L serials |
| GET | `/api/materials/{code}/reels` | auth:web,technician | `MaterialController.php:132` | L reels |
| GET | `/api/materials/{code}/allocation` | auth:web,technician | `MaterialController.php:149` | L allocations |
| GET | `/api/serials/{serial}/check` | auth:web,technician | `SerialController.php:234` | L serials |
| GET | `/api/getPmsMaterials` | auth:web,technician | `MaterialController.php:178` | P materials |

### 2.8 Technician portal (`/technician`)

| Method | Path | Auth | Handler | Tables |
|---|---|---|---|---|
| GET | `/technician/declarations` | auth:technician | `TechDeclarationController.php:19` | L tech_declarations, tools |
| POST | `/technician/declarations` | auth:technician | `TechDeclarationController.php:36` | L tech_declarations, items, attachments |
| DELETE | `/technician/declarations/{id}` | auth:technician (owner-scoped) | `TechDeclarationController.php:139` | L |
| GET | `/technician/daily-jos` | auth:technician (leader or member, today) | `TechDailyJoController.php:13` | L; P job_orders + lookups; C job_orders, clients, subscribers, technical_logs |
| GET | `/technician/sar/{jo_id}` | auth:technician (**not** owner-scoped) | `SarController.php:15` | L |
| POST | `/technician/sar/{jo_id}` | auth:technician (**not** owner-scoped) | `SarController.php:30` | L service_acceptance_reports, sar_materials |

## 3. Verifiable request/response examples

Shapes below are read from the handler code. They were not captured from a running app.

**Sync a CRM JO into Inventory** — `POST /transaction/for-dispatch-crm/sync` (`ForDispatchCrmController.php:268-630`)

```json
{
  "crm_data": { "id": 12345, "jo_description": "For Activation", "jo_number": "…", "client_name": "…",
                "account_number": "", "client_street": "…", "client_barangay": "…", "client_city": "…",
                "client_province": "…", "datetime_of_jo": "…", "jo_source": "…", "plan": "…", "plan_type": "…",
                "is_complementary": false, "source_of_sales": "…", "agent": "…", "installation_schedule": "…",
                "subscriber_id": null, "client_id": 678 },
  "dispatchStatus": "Dispatched", "dateOfDispatch": "2026-11-20", "partnerId": 2, "initialCrmPartnerId": 5,
  "teamId": 3, "leaderId": 10, "driverId": 11, "memberIds": [10, 12],
  "remarksClassification": ["…"], "remarksSubClassification": ["…"], "dispatchRemarks": "…"
}
```

Response 200: `{"message":"Job order synchronized and updated successfully.","status":"success"}`. Response 500: `{"message":"Failed to synchronize data.","error":"…","line":…,"file":"…"}`. CONFIRMED.

Note: `crm_data` is sent by the browser, which got it from `/for-dispatch-crm/data`. The server does not re-read the CRM row before writing. CONFIRMED (`ForDispatchCrmController.php:271,295`).

**Add a call log** — `POST /monitoring/add-call-log` (`CallLogController.php:13-19`)

```json
{ "cct_jo_id": 12345, "start_time": "14:30", "end_time": "14:35", "call_status": "…", "remarks": "…" }
```

Response: `{"status":"success","message":"Call log added successfully."}`. CONFIRMED.

**For-dispatch CRM list** — `POST /transaction/for-dispatch-crm/data` with DataTables params `length`, `start`, `search[value]`, `draw`, plus `jo_description` and `installation_schedule`. Response `{draw, recordsTotal, recordsFiltered, data:[…, initial_ims_partner_id]}`. CONFIRMED (`ForDispatchCrmController.php:30-37,255-260`).

## 4. External integrations

There is no HTTP integration. Every integration is a direct database connection.

| # | System | Direction | Mechanism | Credentials source | What it does | Evidence | Label |
|---|---|---|---|---|---|---|---|
| 1 | **CRM** (PostgreSQL) | Inventory → CRM read | `DB::connection('pgsql')` + `CrmPartner`, `CrmSubscriber` models | `.env` `PGSQL_*` | For-dispatch queue, contacts, call logs, survey ratings, CRM users list, partner validation, subscriber search, JO export enrichment | §2 tables | CONFIRMED |
| 2 | **CRM** (PostgreSQL) | Inventory → CRM **write** | Same connection | same | Updates `job_orders` (status, dates, NAP, serials, partner), inserts OSP `job_orders`, **deletes** `job_orders`, updates `call_card_tracker`, `subscribers` addresses, nulls `technical_logs.job_order_id`, inserts `dispatch_call_logs` | `ForDispatchCrmController.php:580-605`; `JobOrderController.php:756-835,1089-1099,1186-1205,1431-1443,1617-1627,1769`; `PullOutController.php:174-178`; `CallLogController.php:33-43` | CONFIRMED |
| 3 | **PMS** (MySQL) | Read + write | `DB::connection('myfi_pms')` + 4 `Pms*` models | `.env` `PMS_DB_*` | PMS JO dispatch sync, NAP port/audit management, PMS material usage, as-built quantities | `ForDispatchPmsController.php`; `PmsNapPortController.php`; `UsageController.php:519-617` | CONFIRMED |
| 4 | CRM reads Inventory MySQL | CRM → Inventory | Not visible in this repo | — | Stated in the CRM audit | — | UNKNOWN |
| 5 | Verifi | — | No reference in code, config, env, or docs (grep for `verifi` as a word returns nothing) | — | — | grep over `app routes config resources database tests .env .env.example docs` | CONFIRMED (absent) |
| 6 | Email | Outbound | Laravel mail (password reset only) | `.env` `MAIL_*` | Breeze password-reset links | `routes/auth.php:25-35` | CONFIRMED (whether configured in prod UNKNOWN) |

### 4.1 Transaction behaviour of cross-DB writes

| Handler | Local txn | CRM/PMS txn | Commit order | Consequence | Label |
|---|---|---|---|---|---|
| `ForDispatchCrmController::syncFromCrm` | yes | pgsql yes | local first, then pgsql (`:610-611`) | If pgsql commit fails after local commit, local is saved and CRM is not | CONFIRMED (code) / INFERRED (failure mode) |
| `JobOrderController::updateDispatchedJO` | yes | **no** (pgsql and PMS writes autocommit) | — | CRM/PMS changes persist even if the local transaction rolls back at a later step | CONFIRMED (`:394`, `:756`, no pgsql `beginTransaction`) |
| `JobOrderController::bulkUpdateJO` | yes | pgsql yes | local then pgsql (`:1114-1115`) | Same as row 1 | CONFIRMED |
| `JobOrderController::deleteJo` | yes | pgsql yes | local then pgsql (`:1209-1210`) | Files are deleted from disk before commit (`:1157`) and cannot be rolled back | CONFIRMED |
| `JobOrderController::createOspJo` / `updateOspJo` / `destroyOspJo` | yes | pgsql yes | local then pgsql | Same as row 1 | CONFIRMED |
| `PullOutController::encodePullOut` | yes | **no** | — | CRM update autocommits | CONFIRMED (`:29,174`) |
| `CallLogController::addCallLog` | yes | pgsql yes | local then pgsql (`:54-55`) | Same as row 1 | CONFIRMED |
| `UsageController::encodePmsUsage` | **no local writes** | PMS yes | — | — | CONFIRMED |
| `PmsNapPortController::storeBulkAudit` / `destroyAudit` | yes | PMS yes | local then PMS | Same as row 1 | CONFIRMED (`:219-220,493-494`) |

## 5. File storage and upload handling

| Area | Disk/path | Naming | Validation | Read endpoint | Evidence | Label |
|---|---|---|---|---|---|---|
| JO attachments (edit JO) | `local` → `storage/app/jo_attachments/` | **Original client file name** | None on type or size | `/api/attachments/view/{filename}` (auth) | `JobOrderController.php:632-641`; `AttachmentController.php:12-31` | CONFIRMED |
| Usage attachments | `jo_attachments/` | Original client file name | `nullable|file` only | same | `UsageController.php:88,176` | CONFIRMED |
| Pull-out attachments | `jo_attachments/` | Original client file name | `nullable|file` only | same | `PullOutController.php:25,78` | CONFIRMED |
| Delivery attachments | `delivery_attachments/` | `time()_uniqid()_original` | `mimes:pdf,jpg,jpeg,png,docx,xlsx,xls,csv|max:10240` | `/api/delivery-attachments/view/{filename}` | `DeliveryController.php:76,100`; `AttachmentController.php:98-109` | CONFIRMED |
| Tech declaration attachments | `tech_declarations/` | Generated name | `mimes:jpg,jpeg,png,pdf|max:20480` per file, `min:1` | `/manage/tech-attachments/{filename}` (Admin/Warehouse), `basename()` guard | `TechDeclarationController.php:44-45`; `ToolController.php:130-144` | CONFIRMED |
| SAR signatures | DB `longText` | — | `nullable|string` | PDF only | migration `:82-84` | CONFIRMED |
| Bulk ZIP | Temp file in `storage/app/`, deleted after send | `Bulk_Attachments_<ts>.zip` | — | inline download | `AttachmentController.php:41-91` | CONFIRMED |
| Report template | `storage/app/templates/MANUAL-LIQUIDATION-REPORT-NEW-FORM.xlsx` | — | — | — | `ReportController.php:711` | CONFIRMED (path); whether the file is deployed UNKNOWN |
| Unused disks | `jo_attachments`, `delivery_attachments` disks with Windows fallback roots | — | — | — | `config/filesystems.php:59-68` | CONFIRMED (unused: no `Storage::disk('jo_attachments')` call outside comments) |

Files are never served from a public URL. All reads go through authenticated controllers. CONFIRMED.

## 6. Background processing

None. All CRM/PMS writes, Excel reports, PDFs and ZIPs run inside the HTTP request. See [SYSTEM-OVERVIEW §7](SYSTEM-OVERVIEW.md#7-scheduled-jobs-queues-background-workers). CONFIRMED.

## 7. Cross-application dependencies summary

| Dependency | Direction | Strength | Breaks if… | Label |
|---|---|---|---|---|
| CRM `job_orders` schema (`id`, `jo_number`, `jo_description`, `dispatch_status`, `dispatch_remarks`, `datetime_of_*`, `remarks_classification`, `actual_nap_code`, `modem_serial_number`, `bundle_box_serial_number`, `converge_jo_number`, `is_complementary`, `nap_code`, `partner_id`, `jo_source`, `client_id`, `subscriber_id`, `call_card_tracker_id`, `created_at`) | Inventory reads + writes | Hard | Any column renamed/removed | CONFIRMED |
| CRM `call_card_tracker`, `clients`, `subscribers`, `technical_logs`, `modem_pull_out`, `dispatch_call_logs`, `survey_call_logs`, `users`, `partners` | Inventory reads (some writes) | Hard | Schema change | CONFIRMED |
| CRM status vocabulary (`For Dispatch`, `For Activation`, `For Repair`, `For Site Transfer`, `For Visit`, `For Relocation`, `For Modem Pull Out`, `OSP`) | Inventory maps both ways | Hard | Vocabulary change | CONFIRMED (`ForDispatchCrmController.php:286-293,562-569`) |
| PMS schema (JO, NAP, usage, project tables) | Inventory reads + writes | Hard | Schema change | CONFIRMED |
| PMS stores Inventory `job_orders.id` in `nap_audits.ims_job_order_id` | PMS depends on Inventory IDs | Hard | Inventory JO IDs change | CONFIRMED |
| CRM reads Inventory MySQL | CRM depends on Inventory schema | Hard (per CRM audit) | Inventory table/column rename | UNKNOWN (see [MIGRATION-READINESS §11](MIGRATION-READINESS.md#11-unresolved-architecture-questions)) |
| Verifi | none found | — | — | CONFIRMED (absent) |
