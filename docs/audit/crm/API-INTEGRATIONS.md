# API and Integrations

[← Back to README](README.md)

All Express routes are mounted in `server/server.js:101-132` under `/api`. Excluded from this catalogue: `/api/subscribers/*`, `/api/ibas-data/*`, and `/api/dashboard/main/*`.

## 1. Conventions

| Aspect | Behaviour | Evidence |
|---|---|---|
| Base URL | `NEXT_PUBLIC_API_URL`, falling back to a production host derived from the hostname, then `http://localhost:5000/api` | `src/config/index.ts:50-74` |
| Auth header | `Authorization: Bearer <JWT>` (cookies are not used by the API) | `server/middleware/auth.js:9-18`, `src/lib/api/client.ts:49-70` |
| Response envelope | `{ success, data, message, timestamp, [count \| pagination \| total] }`. Hand-rolled per controller; `server/utils/responseHelpers.js` is used only by `userController.js` and the global error handler. | CONFIRMED |
| Errors | 400 validation, 401 missing/expired token (`{expired:true}`), 403 policy, 404, 409 duplicate, 500 (often includes `error.message`) | controllers |
| Pagination | Inconsistent. Some endpoints use `page`/`limit` (call cards up to 1000, job orders up to 5000, outbound 50 default, survey/CX 100 default); most return the full table. | [FEATURES.md](FEATURES.md) |
| Body limit | 50 MB JSON/urlencoded | `server/server.js:88-89` |
| Health | `GET /health` (no auth) | `server/server.js:135` |

Every authenticated request passes through two global policies inside `authenticate`:

1. `apiRoleAllowed`, a URL policy for agents and non-MYFI partner users.
2. `isApiRequestDenied`, the per-role module deny-list.

See [AUTH-PERMISSIONS.md §3](AUTH-PERMISSIONS.md#3-authorization-model). The "Roles" column below lists only **per-route** `authorize()` checks.

## 2. Internal endpoint catalogue

### 2.1 Authentication, identity, administration

| Method | Path | Auth | Roles | Purpose |
|---|---|---|---|---|
| POST | /api/auth/login | **none** | — | Email or username plus password → `{token, user}` |
| GET | /api/auth/me | JWT | — | Current user |
| POST | /api/auth/logout | JWT | — | No-op (client-side logout) |
| POST | /api/sso/generate-token | JWT | — | Mint a 5-minute SSO JWT for MSP-IVS |
| POST | /api/sso/validate-token | **none** | — | Validate an SSO token and return the user profile |
| GET | /api/settings/access | JWT | any | Role, partner, denied modules and routes for the UI |
| GET / PUT | /api/settings/roles, /roles/:role | JWT | Admin | Module deny-lists (optimistic `version`) |
| GET | /api/users | JWT | Adm, SAd, OMD | List users (Admins hidden from SAd/OMD) |
| POST | /api/users | JWT | Adm, SAd, OMD; MYFI only | Create a user (returns the generated credentials) |
| GET / PUT | /api/users/:id | JWT | self or manager (controller check) | Get or update a user |
| PUT | /api/users/:id/password | JWT | self or Admin; rate limited 3/h | Change password (requires the current password) |
| GET | /api/partners | JWT | any (scoped) | List partners |
| POST / PUT | /api/partners, /:id | JWT | Adm, SAd, OMD | Create or rename a partner |
| GET / POST / PUT / DELETE | /api/teams[/:id] | JWT | **none** | Sales teams |
| GET / POST / PUT / DELETE | /api/freelance-agents[/:id] | JWT | **none** | Freelance agents |
| GET | /api/isp-providers | **none** | — | Active ISP providers |
| POST / PUT / DELETE | /api/isp-providers[/:id] | JWT | Admin | Maintain ISP providers |
| GET | /api/locations/* (provinces, cities, barangays, oriental-mindoro-cities) | JWT | — | **Dead**: the tables are missing from the schema |
| GET | /api/csrf-token | none | — | Issues a token that nothing validates |

### 2.2 Sales pipeline and dispatch

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | /api/call-card-tracker | (module + recordAccess) | List. Params: page, limit ≤1000, status, stage, agent, plan, agent_status, sales/omd/cx_status, startDate, endDate, excludeWithSubscribers, partner_id. |
| GET | /api/call-card-tracker/export | — | Excel, max 10,000 rows |
| GET | /api/call-card-tracker/validate-name | — | Duplicate-name check (no UI) |
| GET | /api/call-card-tracker/:id | — | Detail plus latest JO |
| POST | /api/call-card-tracker | all 7 roles | Create client and call card (08:00–22:00 only) |
| POST | /api/call-card-tracker/manual | Admin | Back-dated card plus optional JO (no UI) |
| PUT | /api/call-card-tracker/:id | all 7 roles | Update. **All sales, OMD, and CX transitions and JO creation go through this endpoint.** |
| DELETE | /api/call-card-tracker/:id | Admin | Hard delete |
| POST | /api/client-requirements/upload | — | multipart `file` → `{filename, path, size, mimetype}` |
| DELETE | /api/client-requirements/upload/:filename | — | Delete a file (path-traversal risk) |
| POST | /api/client-requirements | — | Upsert document paths for a client |
| GET | /api/client-requirements/client/:clientId, /:id | — | Read |
| DELETE | /api/client-requirements/:id | — | Delete a record and its files (no UI) |
| GET | /api/clients, /sales-clients, /:id | Adm, SAd, OMD, Dsp; MYFI only | Client lookups and the post-install list |
| PUT | /api/clients/:id/account-info | same | Set account_number and order_number |
| PUT | /api/job-orders/:id/description | **API key** | Inventory updates `jo_description` |
| GET | /api/job-orders, /:id, /check-number | Adm, SAd, OMD, CX, BC, Dsp | List (limit ≤5000), detail, number check |
| POST | /api/job-orders | Adm, SAd, OMD | Manual JO (no UI) |
| PUT | /api/job-orders/:id, /:id/status | Adm, SAd, OMD | Edit or change status, with call-card side effects (no UI for status) |
| DELETE | /api/job-orders/:id | Adm, SAd, OMD | Delete, which resets the call card to CX Cancelled |
| GET / POST / PUT / DELETE | /api/dispatch-call-logs[/:id], /job-order/:jobOrderId | **none** | Customer contact attempts for scheduling |
| GET / POST / PUT | /api/modem-pull-out[/:id] | Adm, CX, BC, Dsp | Pull-out records (POST also creates an MP job order) |
| GET | /api/inventory-monitoring/daily-dispatched?date= | page-map check (`/dashboard/dispatch`) | **Reads the Inventory MySQL database** |

### 2.3 Call center, collections, network

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | /api/inbound-logs/technical-logs[/:id] | Adm, SAd, OMD, CX, BC, Dsp | List or detail |
| POST / PUT | /api/inbound-logs/technical-logs[/:id] | Adm, CX, BC, Dsp | Create or update (status For JO creates a JO) |
| GET / POST / PUT | /api/inbound-logs/non-technical-logs[/:id] | Adm, CX, BC, Dsp | Legacy non-technical logs |
| GET | /api/outbound/ads-subscribers, /pds-subscribers, /subscribers/:id[/call-logs] | Adm, BC, CX | Subscriber lists by status |
| GET / POST / PUT | /api/outbound/call-logs[/:id] | Adm, BC, CX | ADS/PDS call logs |
| GET / POST / PUT | /api/survey-call-logs[/:id], /eligible-job-orders | **none** | PIS/PRS surveys |
| GET / POST / PUT | /api/customer-experience-logs[/:id] | Adm, CX, BC | CX logs |
| GET / POST / PUT | /api/inquiries[/:id] | Adm, BC, CX | Inquiries |
| GET | /api/payment-logs, /summary, /:id | Adm, CX, BC | Payments and totals |
| POST / PUT | /api/payment-logs[/:id] | Adm, CX, BC | Create or edit a payment |
| DELETE | /api/payment-logs/:id | Admin | Hard delete (no UI) |
| GET / POST / PUT | /api/audit-trail-collections[/:id] | Adm, CX, BC | IBAS audit-trail rows |
| POST | /api/audit-trail-collections/import | Adm, CX, BC | CSV import (multer) |
| GET / POST | /api/daily-payment-summaries | Adm, CX, BC | Computed daily reconciliation and upsert of the manual total |
| POST | /api/daily-payment-summaries/:id/verify | Adm, CX, BC | Verify |
| POST | /api/daily-payment-summaries/:id/approve | Adm, BC (+CX by equivalence) | Approve |
| POST | /api/daily-payment-summaries/upload | **none** | Attachment upload |
| GET | /api/daily-payment-summaries/export | Admin | Excel |
| GET / POST / PUT / DELETE | /api/nap-ports[/:id], POST /import | Adm, Dsp, BC, CX, SAd, OMD | NAP registry and import |
| GET / POST / PUT | /api/outages[/:id], /export | Adm, BC, CX | Outages (CSV export) |
| DELETE | /api/outages/:id | Admin | Delete |

### 2.4 Targets, points, reports, dashboards

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | /api/activation-targets?month&year | any (partner users get `[]`) | Monthly targets |
| GET | /api/activation-targets/all, /export | Adm, OMD, SAd | All targets; Excel targets report (no UI) |
| POST | /api/activation-targets | Adm, OMD, SAd | Insert a month (409 if it exists) |
| GET / PUT | /api/plan-points[/:id] | **none** | Plan points |
| GET | /api/reports/export | Adm, SAd, BC, CX, OMD, Dsp plus a per-report allow-list | Excel reports ([FEATURES.md F23](FEATURES.md#f23-reports)) |
| GET | /api/dashboard/sales/*, /bc/*, /cx/*, /dispatch/* | **none per route** | Dashboard aggregates (about 30 non-Main routes; several unused) |

### 2.5 Next.js route handlers (frontend container)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | /api/geocode?q= | **none** (`middleware.ts:14` treats `/api` as public) | Proxy to OpenStreetMap Nominatim. Throttled to 1 req/s with a 5-minute in-memory cache. |
| GET | /api/internal/helpers | none | Stub `{version,timestamp,status}` with `Access-Control-Allow-Origin: *` |

## 3. Request and response examples (verifiable)

`POST /api/auth/login`:
- Request body: `{ email, password }`. `email` may be a username.
- Response: `{ success, data: { token, user } }`. `user` is the full `users` row without the password (`server/controllers/authController.js:64-85`).

`PUT /api/call-card-tracker/:id` (CX step):
- Request body: `{ cx_call_start_time, cx_call_end_time, cx_status, cx_remarks, is_complementary, installation_schedule?, instant_installation?, manual_jo_datetime?, create_jo? }` (`src/hooks/useCXForm.ts:113-143`).
- When `cx_status='For Installation'` and `create_jo=true`, the server creates or reuses a job order.

`GET /api/inventory-monitoring/daily-dispatched?date=YYYY-MM-DD`:
- Response: `{ daily_dispatched: [...], yesterday_FOCInstalled_ActivatedToday: [...] }`.
- Rows carry JO, subscriber, team, leader, members, remark classifications, `aging_status`, and `activated_from_previous_foc` (`server/routes/inventoryMonitoringRoutes.js:14-88`).

`GET /api/daily-payment-summaries?startDate&endDate`:
- Returns one row per calendar day: `{ summary_date, system_total, ewt_total, net_system_total, ibas_audit_trail_total, manual_total, is_tally, verified_by_*, approved_by_*, notes, unverified_attachment, verified_attachment }` (`dailyPaymentSummaryController.js:151-366`).

## 4. External integrations

| Integration | Direction | Mechanism | Auth | Evidence | Label |
|---|---|---|---|---|---|
| Inventory database (MSP-IVS) | CRM → Inventory | Direct MySQL SELECT across 9 tables | DB credentials (`INVENTORY_DB_*`) | `server/config/inventory-database.js`, `server/routes/inventoryMonitoringRoutes.js` | CONFIRMED |
| Inventory app updating JO description | Inventory → CRM | `PUT /api/job-orders/:id/description` | Static `X-API-Key` (`EXTERNAL_API_KEY`) | `server/middleware/apiKeyAuth.js`, `server/routes/jobOrdersRoutes.js:24` | CONFIRMED route / INFERRED caller |
| Dispatch status and timestamps on CRM `job_orders` | Unknown → CRM | **Unknown.** No CRM writer exists. | UNKNOWN | absence of writers; comments at `jobOrdersController.js:444,536` | UNKNOWN |
| SSO to MSP-IVS | CRM issues, IVS consumes | HS256 JWT signed with `SSO_SECRET`, stored in `sso_tokens`, with an unauthenticated validate endpoint | Shared secret | `server/controllers/ssoController.js` | CONFIRMED (CRM UI never calls it) |
| Inventory link | CRM UI → IVS | Plain hyperlink (`NEXT_PUBLIC_MSP_IVS_URL`) with no token | none | `src/app/layout/Sidebar.tsx:524-538` | CONFIRMED |
| IBAS billing system | Manual file transfer | CSV upload into `audit_trail_collections` (the excluded `ibas_data` import also exists) | user session | `auditTrailCollectionsController.js:274` | CONFIRMED |
| Converge (upstream telco) | Data reference only | `job_orders.converge_jo_number`, `jo_source='From Main Office (Converge)'`, Converge targets | — | schema | CONFIRMED (no API) |
| OpenStreetMap Nominatim | Next server → OSM | HTTPS GET | none | `src/app/api/geocode/route.ts` | CONFIRMED |
| OpenStreetMap tiles | Browser → OSM | Leaflet tile layer | none | `src/app/nap-ports/map/NapPortMap.tsx:67` | CONFIRMED |

There are **no outbound HTTP calls from the Express server** (no `fetch`, `axios`, or `http.request` under `server/`), and **no webhooks**, email, SMS, or push notifications. CONFIRMED

### 4.1 Inventory database (direct MySQL read)

```mermaid
flowchart LR
  P["Dispatch Monitoring page<br/>DailyDispatchMonitoring.tsx:69"] --> R["GET /api/inventory-monitoring/daily-dispatched"]
  R --> A["authenticate + protectRoute('/dashboard/dispatch')"]
  A --> S{"user partner"}
  S -->|"MYFI or none"| Q["All rows"]
  S -->|"other partner"| F["AND j.partner_id = CRM users.partner_id<br/>(assumes shared IDs)"]
  Q --> M[("Inventory MySQL")]
  F --> M
```

Tables read (CONFIRMED, `inventoryMonitoringRoutes.js:14-57`):

| Inventory table | Columns used |
|---|---|
| `jo_dispatched_logs` | jo_id, team_id, leader_id, datetime_of_dispatch/completion, team_started/ended, dispatch_status, dispatch_remarks, isVisited, sequence fields |
| `job_orders` | partner_id, jo_number, jo_description, plan, channel, agent, nap codes, modem serial, municipality, barangay, street, quality_evaluation, **cct_jo_id**, subscriber_id |
| `subscribers` | name, account_number |
| `teams` | name, area |
| `partners` | name |
| `technicians` | first_name, last_name |
| `jo_logs_members` | technician_id |
| `jo_logs_remarks_classifications` | classification |
| `jo_logs_remarks_sub_classifications` | sub_classification |

The query uses MySQL-specific SQL (`GROUP_CONCAT`, `TIMESTAMPDIFF`). It has a 20 s timeout, and returns 503 if Inventory is not configured. Tests: `server/routes/inventoryMonitoringRoutes.test.js`.

## 5. File storage and upload handling

| Upload | Endpoint | Storage | Limits / filter | Served | Cleanup |
|---|---|---|---|---|---|
| Client requirements (KYC) | POST /api/client-requirements/upload | `server/uploads/client-requirements/`, name `file_YYYYMMDD_<ms>_<rand4>.<ext>` | 10 MB; `jpeg\|jpg\|png\|pdf\|gif` checked on the extension and the client-declared mimetype | **Public** `/uploads/...` | Record delete uses the wrong columns, so files are orphaned |
| Daily payment attachments | POST /api/daily-payment-summaries/upload | `server/uploads/daily-payment-summaries/dps_<date>_<ts>_<rand>.<ext>` | 10 MB; images and PDF | **Public** | Never cleaned up |
| NAP ports import | POST /api/nap-ports/import | Temp `uploads/` (relative to the process CWD) | 50 MB; csv, xlsx, xls | — | Temp file deleted |
| Audit-trail import | POST /api/audit-trail-collections/import | Temp `uploads/` | 50 MB; csv/xlsx/xls accepted but parsed as CSV; max 50,000 rows | — | Temp file deleted |

Additional notes:
- Static serving of `server/uploads` and the repo-level `uploads` folder: `server/server.js:94-95`.
- Docker volumes persist both folders (`docker-compose.yml`).
- Storage is local disk, so multi-instance deployment would need shared storage. CONFIRMED / INFERRED

Excel and CSV exports are generated in memory, either server-side with ExcelJS (reports, call cards, targets, daily summaries) or client-side with ExcelJS and file-saver (dispatch, sales client, BC/CX tallies). Outages export CSV. There is no streaming and no async job. CONFIRMED

## 6. Background processing

None. Imports, exports, and reconciliation run synchronously in the request. There are no queues, schedulers, or workers. See [SYSTEM-OVERVIEW.md §7](SYSTEM-OVERVIEW.md#7-scheduled-jobs-queues-background-workers).

## 7. Cross-application dependencies summary

| Dependency | Coupling type | Breaks if… |
|---|---|---|
| CRM `partners.id` = Inventory `partners.id` | Shared identifiers across DBs | Either side renumbers partners |
| Inventory `job_orders.cct_jo_id` → CRM | Foreign reference across DBs | CRM job_order or call-card IDs change during migration |
| Inventory → CRM `PUT /job-orders/:id/description` | API (static key) | CRM job_order IDs change, or the endpoint or key changes |
| Unknown writer of CRM `job_orders` dispatch fields | Likely a direct DB write | Schema changes to `job_orders`; the trigger fires on these writes |
| SSO tokens for MSP-IVS | Shared secret JWT | `SSO_SECRET` rotates; `users.id` changes |
| CRM reads Inventory MySQL schema | Schema dependency | Inventory renames columns or tables |

[← Back to README](README.md)
