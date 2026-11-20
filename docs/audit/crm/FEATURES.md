# Feature Inventory

[← Back to README](README.md)

Excluded by request: `ibas_data` (IBAS Data, Data Summary, Churn dashboard data), the Main Dashboard, and Subscriber management. Endpoint details are in [API-INTEGRATIONS.md](API-INTEGRATIONS.md). Status transitions are in [WORKFLOWS.md](WORKFLOWS.md). Role abbreviations used below:

| Abbreviation | Role |
|---|---|
| Adm | Admin |
| SAg | Sales Agent |
| SAd | Sales Admin |
| OMD | OMD |
| CX | CX |
| BC | BC Officer |
| Dsp | Dispatch |

"MYFI only" means the user's partner must be MYFI (or unset).

## Summary table

| # | Feature | Pages | API base | Main tables | Roles (API) | Status |
|---|---|---|---|---|---|---|
| F1 | Call Card Tracker (leads and close deals) | `/call-card-tracker/**` | `/api/call-card-tracker` | call_card_tracker, clients, job_orders | All 7 create/update; Adm delete | Core, active |
| F2 | Sales verification | inline on `/call-card-tracker` | same | call_card_tracker | UI: Adm/SAd/OMD | Active |
| F3 | OMD Validation | `/omd-validation` | same (no dedicated API) | call_card_tracker | UI: Adm/SAd/OMD; API: no role check on `omd_*` fields | Active |
| F4 | CX Confirmation and JO creation | `/cx-confirmation` | same | call_card_tracker, job_orders | UI page: Adm/SAd/OMD (CX excluded by the page map) | Active, with role mismatch |
| F5 | Client Requirements (KYC uploads) | components inside F1 | `/api/client-requirements` | client_requirements | Any authenticated (no role check) | Active, security issues |
| F6 | Job Orders / Dispatch workspace | `/dispatch` | `/api/job-orders`, `/api/dispatch-call-logs` | job_orders, dispatch_call_logs | Read: Adm/SAd/OMD/CX/BC/Dsp; write: Adm/SAd/OMD; call logs: no role check | Read-only UI apart from call logs |
| F7 | Sales Client (post-install account info) | `/sales-client` | `/api/clients` | clients, call_card_tracker, job_orders | Adm/SAd/OMD/Dsp, MYFI only | Active |
| F8 | Inbound Communication Logs | `/inbound-calls/technical/**` | `/api/inbound-logs` | technical_logs, non_technical_logs, job_orders | Read 6 roles; write Adm/CX/BC/Dsp | Active |
| F9 | Outbound ADS/PDS Call Logs | `/outbound-calls/call-logs/**` | `/api/outbound` | outbound_call_logs | Adm/BC/CX | Active, list truncated |
| F10 | Survey Call Logs (PIS/PRS) | `/outbound-calls/survey-call-logs/**` | `/api/survey-call-logs` | survey_call_logs | No role check (UI: Adm/CX/BC) | Active |
| F11 | Customer Experience Logs | `/customer-experience-logs/**` | `/api/customer-experience-logs` | customer_experience_logs | Adm/CX/BC | Active |
| F12 | Inquiries | `/inquiries/**` | `/api/inquiries` | inquiries | Adm/BC/CX | Active |
| F13 | Payment Logs | `/payment-logs/**` | `/api/payment-logs` | payment_logs | Adm/CX/BC; Adm delete | Active |
| F14 | IBAS Audit Trail (collections import) | `/ibas-audit-trail/**` | `/api/audit-trail-collections` | audit_trail_collections | Adm/CX/BC | Active (does **not** use `ibas_data`) |
| F15 | Daily Collection Logs (reconciliation) | `/daily-payment-summaries`, `/payment-logs/summary` | `/api/daily-payment-summaries` | daily_payment_collection_summaries | Adm/CX/BC; approve Adm/BC(+CX); export Adm | Active, sign-off enforced in the UI only |
| F16 | Car Crew: ADS/PDS lists | `/car-crew/ads`, `/car-crew/pds` | `/api/outbound/*-subscribers` | subscribers (read) | Adm/BC/CX | Active |
| F17 | Modem Pull-Out | `/car-crew/modem-pull-out/**` | `/api/modem-pull-out` | modem_pull_out, job_orders | Adm/CX/BC/Dsp | Active |
| F18 | NAP Ports (registry, map, import) | `/nap-ports/**` | `/api/nap-ports`, Next `/api/geocode` | nap_ports | Adm/Dsp/BC/CX/SAd/OMD | Active |
| F19 | Network Outages | `/outages/**` | `/api/outages` | outages | Adm/BC/CX; Adm delete | Active, page/API role mismatch |
| F20 | Sales dashboard and forecasts | `/dashboard/sales`, `/dashboard/sales/forecast` | `/api/dashboard/sales/*`, `/api/dashboard/dispatch/*-forecast` | call_card_tracker, job_orders | No per-route role check; forecast MYFI only | Active |
| F21 | Business Center dashboard | `/dashboard/business-center` | `/api/dashboard/bc/*`, `/api/dashboard/cx/*` | call/payment/log tables | No per-route role check | Active |
| F22 | Dispatch Monitoring dashboard | `/dashboard/dispatch` | `/api/inventory-monitoring/daily-dispatched`, forecasts | **Inventory MySQL** | Adm/SAd/OMD/Dsp (page map) | Active, cross-app |
| F23 | Reports (Excel exports) | `/reports` | `/api/reports/export` | most tables | Per-report role allow-list | Active |
| F24 | Activation Targets | Header modal | `/api/activation-targets` | activation_targets | Adm/OMD/SAd write | Active (insert-only) |
| F25 | Plan Points | Header modal | `/api/plan-points` | plan_points | **No role check** on update | Active |
| F26 | User Management | `/settings` (Users), `/user-management/**`, `/settings/users/**` | `/api/users` | users, teams | Adm/SAd/OMD (create: MYFI only) | Active |
| F27 | Roles and Module Permissions | `/settings/roles` | `/api/settings` | role_permissions | Adm | Active |
| F28 | Partners (tenants) | `/settings` (Partners) | `/api/partners` | partners | Adm/SAd/OMD write | Active |
| F29 | Teams and Freelance Agents | `/user-management/freelance`, `/settings/users/freelance` | `/api/teams`, `/api/freelance-agents` | teams, freelance_agents | **No role check** on writes | Active |
| F30 | Account (profile, password) | `/account/**` | `/api/users/:id`, `/api/users/:id/password` | users | Self | Active |
| F31 | Authentication and SSO | `/login` | `/api/auth`, `/api/sso` | users, sso_tokens | Public login | SSO not initiated by the CRM UI |
| F32 | Reference data | inside forms | `/api/isp-providers`, `/api/locations` | isp_providers, (missing) location tables | GET isp-providers is **public** | Locations API is dead |

---

## F1–F4. Sales pipeline (Call Card Tracker → Sales verification → OMD → CX)

**Purpose:** capture leads and close deals for a prospective client, then move each close deal through verification, validation, and customer confirmation until a job order is created. The full state machine is in [WORKFLOWS.md §1](WORKFLOWS.md#1-sales-pipeline-lead-to-job-order).

**Pages and components** (CONFIRMED):
- `src/app/call-card-tracker/page.tsx`: list, filters (`src/components/CallCardFilters.tsx`), client-side Excel export, and an inline `sales_status` dropdown (`components/CallCardTableColumns.tsx:175-192`).
- `create/`, `edit/[id]/`: `src/components/forms/CallCardForm.tsx`, `CallCardFormFields.tsx`, hook `src/hooks/useCallCardForm.ts` (864 lines: plan-type catalogue, requirement upload rules, 08:00–22:00 timer).
- `view/[id]/`: `ViewCallCard.tsx`, `ClientRequirementsSection.tsx`.
- `src/app/omd-validation/page.tsx` + `useOMDData.ts`: loads call cards and filters `current_stage === 'OMD'` in the browser.
- `src/app/cx-confirmation/page.tsx`, `edit/modal.tsx`, `useCXData.ts`, `useCXForm.ts`, `src/lib/validations/cx-form.ts`: filters `current_stage IN ('CX','Dispatch')`.

**Backend:** `server/routes/callCardRoutes.js`, `server/controllers/callCardController.js`, `server/services/callCardService.js` (1,423 lines). OMD and CX have **no dedicated endpoints**. Everything uses `GET` and `PUT /api/call-card-tracker[/:id]`.

**Business rules** (CONFIRMED):
- Call cards can be created only between **08:00 and 22:00 Asia/Manila** (`callCardController.js:264-281`). The Admin "manual" endpoint is exempt.
- **Close Deal / BC Close Deal** requires plan, installation_type, source_of_sales, and datetime_of_closed_deal. `plan_type` is required unless the plan is S2S (`callCardController.js:354-381`).
- **BC Officer** may only use the sources BC Sales, FB Page - BIDA, and FB Page - FiberX (`callCardController.js:384-399`). The Sales Agent source subset is enforced **only in the frontend** (`src/lib/source-of-sales.ts:28-38`).
- The duplicate-client check (exact first+middle+last name, case-insensitive) is **global across partners** (`callCardService.js:372-410`).
- Client requirement files are mandatory for non-Admin, non-S2S close deals. This is enforced **in the frontend only** (`useCallCardForm.ts:627-668`).
- Plan families are DB-constrained (Bida - Bundle, FiberX - Bundle, SME - Level, S2S). Plan **SKUs** are a frontend-only list (`useCallCardForm.ts:37-96`) and are stored as free text.
- List visibility: Sales Agent, BC Officer, and Dispatch see only their own cards. Partner users see cards whose agent is in their partner (`callCardService.js:170-178`).

**Known limitations** (see [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md)):
- The frontend always requests `limit=1000`, so the OMD and CX queues silently truncate (`src/lib/api/services/callCard.ts:216-218`). CONFIRMED
- The count query omits the Dispatch filter, so totals are wrong for that role (`callCardService.js:170` vs `:284`). CONFIRMED
- The CX role is not in the `/cx-confirmation` page map (`server/utils/roleRoutes.json`), even though the hook allows it (`useCXData.ts:199-210`). CONFIRMED
- Each CX save sends an empty `cx_remarks`, which overwrites the previous remarks (`useCXForm.ts:61,118`). INFERRED
- A second JO can be created if a card re-enters For Installation while its latest JO is For Dispatch or Dispatched (`callCardService.js:897-936`). INFERRED
- `workflow_status` and `current_stage` never reach `Completed`. No code sets them (grep). CONFIRMED
- Unused code: `src/lib/validations/call-card.ts`, `src/hooks/useCallCards.ts`, `src/components/tables/callCardColumns.tsx`, and the endpoints `POST /manual`, `GET /validate-name`, and `DELETE /:id` have no UI. CONFIRMED

## F5. Client Requirements (KYC documents)

- **Purpose:** store ID front/back, proof of billing, property picture, SAF front/back, and (for SME) budget allocation for each client.
- **Components:** `src/components/forms/ClientRequirementsUpload.tsx`, `ClientRequirementsSection.tsx`, `src/components/modals/ImageViewerModal.tsx`.
- **Backend:** `server/controllers/clientRequirementsController.js`. multer disk storage at `server/uploads/client-requirements/`, 10 MB, `jpeg|jpg|png|pdf|gif` (`:11-69`).
- **Table:** `client_requirements`, one row per client (`UNIQUE(client_id)`). Paths are stored as text.
- **Issues:**
  - Files are publicly served via `/uploads` (CONFIRMED).
  - Path traversal in file delete (INFERRED).
  - `deleteClientRequirements` references the non-existent columns `front_back_id` and `front_back_saf`, so files are orphaned (`:275-281`, CONFIRMED).
  - A COALESCE upsert means a field can never be cleared.

## F6. Job Orders and Dispatch workspace

- **Purpose:** a unified list of all job orders (activation, repair, relocation, site transfer, visit, rewiring, IPTV, modem pull-out) with aging, filters, export, and **dispatch call logs** (customer contact attempts for scheduling).
- **Pages:** `src/app/dispatch/page.tsx` (674 lines), `view/`, `create/`, `edit/` modals (these manage call logs), `src/components/DispatchUnifiedFilters.tsx`, `src/components/tables/jobOrderColumns.tsx`, `src/hooks/useJobOrderData.ts`.
- **Backend:** `server/controllers/jobOrdersController.js`, `server/controllers/dispatchCallLogsController.js`.
- **Tables:** `job_orders`, `dispatch_call_logs`.
- **Data loading:** the frontend fetches **every** JO page at limit=5000 and filters in the browser (`useJobOrderData.ts:35-38`).
- **No dispatch-status UI.** No CRM screen changes `dispatch_status`. The endpoints `PUT /:id/status`, `POST /`, and `DELETE /:id` exist without UI consumers (CONFIRMED). See [WORKFLOWS.md §2](WORKFLOWS.md#2-job-order-dispatch-lifecycle-and-the-external-writer).
- **Inventory integration:** `PUT /api/job-orders/:id/description` (API key) lets the Inventory app set `jo_description`.
- **Issues:**
  - Call-log `user_id` is taken from the request body.
  - Call logs have no ownership or role check for MYFI users.
  - JOs created by CX and modem pull-out have no `partner_id`, so partner-scoped users cannot see them (INFERRED).

## F7. Sales Client

- **Purpose:** after installation (JO status `FOC Installed` / `Activated`), record the Converge **account number** and **order number** on the client.
- **Page:** `src/app/sales-client/page.tsx` + `EditAccountInfoModal.tsx`.
- **API:** `GET /api/clients/sales-clients`, `PUT /api/clients/:id/account-info`. Uniqueness is enforced by the code (409) and by the partial unique index `idx_clients_account_number_unique`.
- **Limitation:** users with a null partner fail the MYFI check and get 403 (`accessPolicy.js:6,30`). INFERRED

## F8. Inbound Communication Logs

- **Purpose:** log every inbound contact (call, Viber, walk-in, FB, email, website, collection filing, monitoring) against a subscriber. Each log is classified by service type (Technical / Non Technical / After Sales) and main concern, with an action and an outcome status (Resolved / Callback / For JO / For Request).
- **For JO creates a Job Order:** a log with status For JO creates a JO for dispatch with a partner and transaction type. See [WORKFLOWS.md §3](WORKFLOWS.md#3-inbound-communication-log-to-job-order).
- **Pages:** `src/app/inbound-calls/technical/**`. The create and edit forms are about 2,000 lines each. zod schema: `src/lib/validations/inbound-calls.ts`.
- **Backend:** `server/controllers/inboundLogsController.js` (action/status matrix `validateReasonActionStatus` at `:93-267`).
- **Tables:** `technical_logs` (main), `non_technical_logs` (legacy; there is no dedicated page), `job_orders`.
- **Dependency:** subscribers (FK, search).
- **Issues:**
  - Pseudo-transaction on the pool (`:569`).
  - `user_id` comes from the request body.
  - JO auto-numbers `A{YYYYMMDD}-NNN` are race-prone.
  - The update path creates JOs without plan or plan_type.
  - The log status is not synced back from dispatch.
  - There is no delete.

## F9–F11. Outbound, Survey, and Customer Experience logs

| Feature | Purpose | Key rules | Limitations |
|---|---|---|---|
| F9 Outbound ADS/PDS call logs | Call subscribers in ADS or PDS status (`subscribers.subscriber_status_code`) | The subscriber's status must equal `call_type` at creation (`outboundController.js:338-352`). `user_id` comes from the session. | The page never pages and the service drops the date filter, so only the **50 latest** rows ever show (`src/lib/api/services/outbound.ts:139-145`). CONFIRMED |
| F10 Survey call logs (PIS/PRS) | Satisfaction survey after a completed JO. PIS = activation JO in FOC Installed/Activated. PRS = repair JO Resolved (`surveyCallLogsController.js:19-27`). | Nine 1–5 ratings are required when Contacted. | No `authorize()`. Ratings survive a switch to Uncontacted because of COALESCE (`:559-580`). No duplicate-per-JO guard. The UI shows only the first 100 rows. |
| F11 Customer Experience logs | Categorized CX touchpoint per subscriber (13 categories, optional PIS/PRS) | `encoded_by` comes from the session. | The UI offers 10 of the 13 categories. Only the first 100 rows are shown. No delete. |

All three FK to `subscribers` (dependency on the excluded module).

## F12. Inquiries

Logs inquiries from clients (with a linked subscriber) or non-clients (name only). `server/controllers/inquiriesController.js`. There is no status workflow, assignment, or delete. `account_number` is never written by the API. Subscriber search depends on `/api/subscribers/search`.

## F13–F15. Collections: Payment Logs, IBAS Audit Trail, Daily Collection Logs

- **Payment Logs (F13):**
  - Records OR number, amount, payment type, bank, IBAS branch code (`ibas` ∈ 191/189/162, meaning UNKNOWN), and EWT rate (2 or 7). Net is `amount − round(amount/1.12 × rate/100, 2)`.
  - The collector is stored in `collector_name` (an **integer user ID**). It comes from the request body, and editing a log overwrites it with the editor (`src/app/payment-logs/edit/[id]/page.tsx:329`).
- **IBAS Audit Trail (F14):**
  - CSV import of the external IBAS billing system's collection audit trail, plus manual CRUD. `server/controllers/auditTrailCollectionsController.js`.
  - It does **not** touch `ibas_data` (CONFIRMED).
  - The import has no dedup, no transaction, and no uploader record. It accepts `.xlsx` but parses it as CSV.
- **Daily Collection Logs (F15):**
  - A per-day comparison of the System total (payment logs, net of EWT), the IBAS audit-trail total, and a Manual total, with attachments and a **verify then approve** sign-off. See [WORKFLOWS.md §5](WORKFLOWS.md#5-collections-reconciliation).
  - The sign-off order and segregation of duties are **not** enforced server-side.

## F16–F17. Car Crew and Modem Pull-Out

- **ADS/PDS lists (F16):** read-only lists of ADS and PDS subscribers via `/api/outbound/ads-subscribers` and `/api/outbound/pds-subscribers`. The `src/lib/api/services/carCrew.ts` service calls non-existent `/car-crew/*` endpoints (dead code, CONFIRMED).
- **Modem Pull-Out (F17):**
  - Records a modem retrieval visit for a subscriber.
  - Creation inserts a **JO** with `MPYYYYMMDD-NNN` and jo_description `For Modem Pull Out` in the same transaction (`server/controllers/modemPullOutController.js:164-313`).
  - `user_id` comes from the request body. `status_of_modem` is free text. There is no delete.

## F18. NAP Ports

- **Registry:** NAP/LCP locations (region … subdivision, OLT code, LCP id, POI, coordinates, RFS date, deployed ports).
- **Map:** Leaflet with clustering. Place search goes through the Next route `/api/geocode`, which proxies OpenStreetMap Nominatim and is unauthenticated.
- **Import:** CSV/XLSX, row by row, with no dedup. `.xls` is accepted but unreadable. The temp dir is relative to the process CWD.
- **No relationships:** there are no FKs from the job-order, outage, or technical-log NAP code columns.
- **Backend:** `server/controllers/napPortsController.js`.

## F19. Network Outages

- **Data:** area, affected NAP (free text), start and resolve date+time, and type (`outage_type` enum: reported/unreported). "Resolved" is derived from `date_resolved`.
- **Export:** the CSV export is misnamed `exportToExcel` (`outagesController.js:437-477`).
- **Role mismatch:** the page map grants Sales Admin and OMD access, but the API allows only Adm/BC/CX. CONFIRMED

## F20–F22. Dashboards (non-Main)

| Dashboard | Data | Notes |
|---|---|---|
| Sales (`src/app/dashboard/sales/page.tsx`) | `/api/dashboard/sales/*`: close deals per plan, activations per plan, close deals vs activation, per-source, agent performance, daily report, Oriental Mindoro visits | Forecast page (5 charts) is MYFI only (`accessPolicy.js:20,32`). Several routes are unused: matrix-cards, agent-activation-performance, close-deals-per-source. |
| Business Center | `/api/dashboard/bc/*`, `/api/dashboard/cx/*`, `/api/dashboard/main/outages-per-month` | Productivity tallies, collections trend, call-outs per channel and user, survey status pies. Excel exports are generated in the browser. |
| Dispatch Monitoring | `/api/inventory-monitoring/daily-dispatched` (**Inventory MySQL**) + Bida/FiberX activation forecasts | See [API-INTEGRATIONS.md §4.1](API-INTEGRATIONS.md#41-inventory-database-direct-mysql-read) |
| Churn | depends entirely on `ibas_data` *(excluded)* | Not reachable from the sidebar (no `churn` case in `Sidebar.tsx:152-191`) |

None of the `/api/dashboard/*` routes has an `authorize()` check. Access relies on the global URL policy and module deny-lists (`server/routes/dashboardRoutes.js:93`). CONFIRMED

## F23. Reports

`GET /api/reports/export?exportType&startDate&endDate` returns an in-memory ExcelJS `.xlsx` (`server/controllers/reportsController.js:1668`). There is a role allow-list per report type (`:1706-1755`).

| exportType | Roles (besides Admin) | Source tables |
|---|---|---|
| payment_logs, communication_logs, ads_call_logs, pds_call_logs, survey_call_logs, modem_pull_out | BC, CX, Dsp | respective log tables + subscribers, users, job_orders |
| bc_sales, nap_ports | SAd, OMD, BC, CX, Dsp | call_card_tracker / nap_ports |
| mtd_sales_tagging, sales_target, activation_by_municipality, sales_agent_attendance, sales_agent_performance_comparison_mom, bc_productivity_summary | SAd, OMD | call_card_tracker, job_orders, plan_points, teams, freelance_agents, activation_targets, technical_logs, inquiries |
| variance_by_plan, all | Admin only | `variance_by_plan` is not offered in the UI. `all` = 8 operational sheets. |

Notes:
- `activation_by_municipality` and `variance_by_plan` ignore the selected date range. CONFIRMED
- Sales tagging matches freelance agents to users by the string "LAST, FIRST" (`reportsController.js:3051-3065`). CONFIRMED

## F24–F25. Activation Targets and Plan Points

- **Activation Targets:** monthly targets per product and channel (FiberX/Bida internal and Converge, SME). Insert-only: there is no update or delete endpoint, and the UI warns that targets cannot be edited.
  - The targets report uses only the Converge targets.
  - A second store, `activation_targets_settings`, is referenced by unrouted dashboard code and has no DDL (UNKNOWN which store is authoritative).
- **Plan Points:** points per plan name, used in the sales-tagging report.
  - `PUT /api/plan-points/:id` has **no role check**.
  - There is no create endpoint, and no seed is in the repo.

## F26–F30. Administration and account

- **Users** (`server/controllers/userController.js`, `src/app/settings/components/UsersPanel.tsx`, `src/app/user-management/**`):
  - Create: Adm/SAd/OMD, MYFI only. Creating a Full-Time Sales Agent auto-creates a team `"Team <first_name>"`.
  - Non-MYFI users may only be Sales Admin or Sales Agent (`partnerService.validPartnerRole`).
  - The initial password equals the username (see [AUTH-PERMISSIONS.md](AUTH-PERMISSIONS.md#26-password-management)).
  - User DELETE is commented out in routes (`server/routes/userRoutes.js:34`).
- **Roles / module permissions:** the Admin edits per-role **deny-lists** of 18 modules (`server/utils/permissionPolicy.js:4-24`) with optimistic locking (`version`). Admin can never be restricted.
- **Partners:** list, create, and rename. There is no delete. The seeded IDs 1 to 4 (JK2L2, MYFI, ICE, Optimus) are relied on in code and by Inventory.
- **Teams and freelance agents:** sales teams and non-login freelance agents (TL / Step 1–3 hierarchy). Writes have no role check.
- **Account:** profile edit and password change (`src/app/account/**`).

## F31–F32. Authentication, SSO, reference data

- Login, JWT, and SSO: see [AUTH-PERMISSIONS.md](AUTH-PERMISSIONS.md).
- **ISP providers:** used for "Connected with Other ISP" leads. `GET` is unauthenticated (`server/routes/ispProviderRoutes.js:13`).
- **Locations:**
  - The frontend uses a **static** Oriental Mindoro list with PSGC codes (`src/lib/locations.ts`).
  - The backend `/api/locations` queries the tables `provinces`, `cities`, and `barangays`, which have **no DDL**. It is effectively dead.
  - Location values are stored as free-text names.

[← Back to README](README.md)
