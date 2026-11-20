# Business Workflows

[← Back to README](README.md)

Every workflow below was traced through the source code. **None of them sends notifications** (no email, SMS, push, or webhooks). The only feedback users get is UI toasts and SweetAlert dialogs. Each team works its queue by opening the relevant page. CONFIRMED

## 1. Sales pipeline: lead to job order

| | |
|---|---|
| **Trigger** | A user creates a call card (`POST /api/call-card-tracker`). |
| **Actors** | Sales Agent and BC Officer create cards. Sales Admin, OMD, and Admin verify and validate. CX confirmation is performed by Admin, Sales Admin, or OMD users (see the CX role note under §1.4). |
| **Record** | A single `call_card_tracker` row joined to `clients`. Its `current_stage` decides which queue the card appears in. |
| **Code** | `server/controllers/callCardController.js`, `server/services/callCardService.js:641-874` (transitions), `:876-1139` (job order creation). |

### 1.1 Flow

```mermaid
flowchart TD
  A["Create call card<br/>POST /api/call-card-tracker<br/>08:00–22:00 Manila only"] -->|"INSERT clients + call_card_tracker<br/>current_stage='Sales Agent', workflow_status='Active'"| B{"agent_status"}
  B -->|"Leads / Opportunity / Financial Concern /<br/>Not Interested / Connected with Other ISP / Others"| L["Lead (no further workflow)"]
  B -->|"Close Deal / BC Close Deal<br/>(plan, installation_type, source, closed-deal datetime;<br/>KYC files required by UI unless Admin or S2S)"| SV["Sales verification<br/>sales_status='For Verification'"]
  SV -->|"sales_status='For Compliance'"| SV
  SV -->|"sales_status='Verified'<br/>sales_verified_by/at; omd_status='For Validation'"| OMD["OMD queue<br/>current_stage='OMD'"]
  OMD -->|"For Compliance / Blacklisted"| OMD
  OMD -->|"Validated → omd_validated_by/at;<br/>cx_status='For Confirmation'"| CX["CX queue<br/>current_stage='CX'"]
  OMD -->|"Cancelled → sales_status='For Verification',<br/>clear sales_verified_*"| SV2["current_stage='Sales Agent'"]
  SV2 --> SV
  CX -->|"For Payment / For Callback / Rescheduled / Unreachable"| CX
  CX -->|"Cancelled → omd_status='For Validation',<br/>clear omd_validated_*"| OMD
  CX -->|"For Installation + schedule + create_jo"| JO["current_stage='Dispatch'<br/>Create or reuse job order<br/>dispatch_status='For Dispatch'"]
  JO --> D["Dispatch lifecycle (§2)"]
```

### 1.2 Status vocabularies

These are defined as DB CHECK constraints (`server/db/migrations/msp_crm_schema.sql:388-396`). CONFIRMED

| Column | Values |
|---|---|
| agent_status | Leads, Opportunity, Close Deal, BC Close Deal, Financial Concern, Not Interested, Connected with Other ISP, Others |
| sales_status (default 'For Verification') | For Verification, Verified, For Compliance |
| omd_status | For Validation, For Compliance, Validated, Cancelled, Blacklisted |
| cx_status | For Payment, For Confirmation, For Installation, For Callback, Rescheduled, Unreachable, Cancelled |
| current_stage | Sales Agent, Sales Admin, OMD, CX, Dispatch, Completed, Cancelled |
| workflow_status | Active, Completed, Cancelled, On Hold |

### 1.3 Transition rules

All of these are applied by `PUT /api/call-card-tracker/:id`.

| Input | Side effects | Ref |
|---|---|---|
| agent_status becomes a close deal | `datetime_of_closed_deal` is set (by the DB trigger and the app). `sales_status='For Verification'` if it was not already set. | `callCardService.js:700-724`; trigger `S:26-42` |
| agent_status changes to a non-close-deal value | `sales_status`, `sales_verified_*`, and `datetime_of_closed_deal` are cleared | `:725-735` |
| agent_status='Leads' | Clears plan, installation fields, `omd_*`, and `cx_*`. Sets stage to 'Sales Agent'. | `:738-768` |
| sales_status='Verified' | Allowed only for close deals (otherwise 400). Moves the card to OMD. | `:525-538`, `:793-798` |
| omd_status='Validated' / 'Cancelled' | Validated: forward to CX. Cancelled: back to Sales Agent. | `:805-820` |
| cx_status='For Installation' | Stage becomes Dispatch. If `create_jo` and `installation_schedule` are present, a job order is created or reused. | `:555-585`, `:832-833` |
| cx_status='Cancelled' | Back to OMD, and `omd_validated_*` and call times are cleared | `:834-848` |
| cx_call_start_time is set | `cx_called_by` and `cx_called_at` are recorded | `:852-858` |

**Validation.** The checks are listed in [FEATURES.md F1–F4](FEATURES.md#f1f4-sales-pipeline-call-card-tracker--sales-verification--omd--cx). Agents cannot send workflow fields (`server/middleware/recordAccess.js:42`). When the `omd` or `cx` module is denied for a role, `omd_*` and `cx_*` fields are blocked (`permissionPolicy.js:47-49`). Beyond that, any role permitted on PUT can set `omd_status` or `cx_status` through the API. INFERRED

### 1.4 Job order creation from CX

| Case | Behaviour | Ref |
|---|---|---|
| Scheduled installation | If the client's latest job order is in {Rescheduled, FOC Installed, Cancelled, Full Nap}, it is **reused**: reset to For Dispatch, with remarks "Updated from CX confirmation after &lt;old&gt;". Otherwise a new job order is created with `jo_number=YYYYMMDD-NNNN`, `datetime_of_jo=now+12h`, `jo_description='For Activation'`, and `jo_source='Internal'`. | `callCardService.js:897-1016` |
| Instant installation | A new job order is created with `jo_number=INST-YYYYMMDD-NNN` and `datetime_of_jo` set to the manual datetime or now | `:1051-1139` |
| Both cases | `partner_id` and `partners` are **not set** on the job order | `:965-980`, `:1107-1121` |

**Error handling.** Job order creation retries the number generation up to 5 times on a unique violation. The retries run inside an already-aborted transaction, so they cannot succeed. Postgres error codes 23505, 23503, 23514, and 42703 are mapped to HTTP messages. INFERRED / CONFIRMED

**CX role note.** `roleRoutes.json` does not grant `/cx-confirmation` to the CX role. CONFIRMED

### 1.5 Outcomes

- `workflow_status` and `current_stage` are **never set to Completed or Cancelled** by any code path. An activated card stays at 'Active' / 'Dispatch'. CONFIRMED
- No history is kept. Each transition overwrites the previous values in place. CONFIRMED

## 2. Job order dispatch lifecycle and the external writer

| | |
|---|---|
| **Trigger** | A job order is created by CX (§1.4), an inbound log (§3), a modem pull-out (§4), or the manual `POST /api/job-orders`. |
| **Actors** | Dispatch, CX, and BC staff log customer call attempts in the CRM. Status progression happens **outside the CRM UI**. |

### 2.1 Dispatch statuses

`dispatch_status` has no DB CHECK. The allowed values are an API allow-list (`jobOrdersController.js:370-382`):

- For Dispatch
- Dispatched
- Cancelled
- Full Nap
- Overspan
- Rescheduled
- Pending
- FOC Installed
- Activated
- Resolved
- Done

The UI groups them as follows (`src/components/DispatchUnifiedFilters.tsx:23-56`):

| Group | Statuses |
|---|---|
| Pending | For Dispatch |
| In progress | Dispatched, Cancelled, Full Nap, Overspan, Rescheduled, Pending |
| Completed | FOC Installed, Activated, Resolved, Done |

### 2.2 Who changes the status?

- **CRM UI:** no screen. `/dispatch` is read-only apart from dispatch call logs. CONFIRMED
- **CRM API:** `PUT /api/job-orders/:id/status` (Adm/SAd/OMD) exists but has **no UI caller**. CONFIRMED
- **Timestamps:** no CRM code writes `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation`, `converge_jo_number`, `actual_nap_code`, or `modem_serial_number` on existing job orders. Reports and dashboards rely on these fields. CONFIRMED
- **Inventory system:** Inventory keeps its own `job_orders` with a `cct_jo_id` back-reference and a dispatch log (`jo_dispatched_logs`). It also calls the CRM's API-key endpoint to set `jo_description`. **INFERRED:** the Inventory system (MSP-IVS) writes the dispatch status and timestamps into the CRM database. The mechanism is **UNKNOWN**.

### 2.3 Side effects on the call card

The database trigger and the API apply **different** side effects for the same job-order status change.

```mermaid
flowchart LR
  S["job_orders.dispatch_status changes"] --> T["DB trigger (registered twice)<br/>S:4309, S:4390"]
  T -->|"Cancelled / Full Nap / Rescheduled"| O["call card current_stage='OMD'"]
  S --> API{"Changed via<br/>PUT /api/job-orders/:id/status?"}
  API -->|"yes: Cancelled / Full Nap"| SA["sales_status='For Verification',<br/>current_stage='Sales Admin' (overrides trigger)"]
  API -->|"yes: Rescheduled / FOC Installed"| CXQ["cx_status='For Confirmation',<br/>current_stage='CX' (overrides trigger)"]
  API -->|"no (external/direct write)"| O
```

- A change made through the API ends with the API's values, because the API runs after the trigger (`jobOrdersController.js:462-491`). CONFIRMED
- An external write produces only the trigger effect. The card then appears in the OMD queue while `omd_status` still reads 'Validated' and `cx_status` still reads 'For Installation'. INFERRED
- The comment on the trigger function describes a third behaviour, different from both. CONFIRMED
- `DELETE /api/job-orders/:id` sets the call card to `cx_status='Cancelled'` with `current_stage='CX'`, and cascades to delete its dispatch call logs. CONFIRMED

### 2.4 Dispatch call logs

`POST /api/dispatch-call-logs` records `{job_order_id, call_status, remarks, start_time, end_time, user_id}`.

- **Statuses:** Contacted, or Uncontacted with one of Busy Tone, CBR, Dropped Call, Incorrect Number, or PJR.
- **Actor field:** `user_id` is supplied by the client from localStorage (`src/app/dispatch/create/modal.tsx:33-45`).
- **Permissions:** no role or ownership check for MYFI users.

## 3. Inbound communication log to job order

| | |
|---|---|
| **Trigger** | An inbound contact is logged (`POST /api/inbound-logs/technical-logs`). |
| **Actors** | Admin, CX, BC Officer, Dispatch. |
| **Code** | `server/controllers/inboundLogsController.js:461-810` (create), `:811-1100` (update), `:93-267` (rules). |

```mermaid
flowchart TD
  A["Agent selects subscriber, channel,<br/>service_type, main_concern, action, status"] --> V{"validateReasonActionStatus"}
  V -->|"invalid combo"| E["400"]
  V -->|"status = Resolved / Callback / For Request"| L["INSERT technical_logs"]
  V -->|"status = For JO"| J{"JO fields valid?<br/>partner_id, transaction_type,<br/>datetime_of_jo, jo_source, plan;<br/>Repair: WO+SA numbers;<br/>others: bandwidth, modem serial/MAC,<br/>LCP/NAP, IBAS BSS status, date installed…"}
  J -->|"no"| E
  J -->|"yes"| N["jo_number: manual (Repair) or<br/>auto A{YYYYMMDD}-NNN"]
  N --> I["INSERT job_orders<br/>dispatch_status='For Dispatch',<br/>jo_description='For &lt;type&gt;',<br/>partner_id + partners name"]
  I --> L2["INSERT technical_logs (job_order_id)"]
  L2 --> D["Job order appears in /dispatch;<br/>log list shows jo_dispatch_status"]
```

### 3.1 Validation rules

| Service type | Rule |
|---|---|
| Technical | An action is always required. |
| Technical + No Connection | Action must be Hard Reset, System Refresh, or Ticket Creation. Ticket Creation forces status For JO. |
| Technical + Add Ons Package / Change Plan | Action must be Ticket Creation (status For JO) or Refer to Dispatch. |
| Non Technical + No Connection | Action must be Hard Reset or System Refresh. |
| After Sales (and other Non Technical concerns) | Only the status is validated. |

The channel, concern, action, status, and transaction type values are also enforced by DB CHECK constraints.

### 3.2 Database changes

The service inserts into `job_orders` (when the status is For JO) and into `technical_logs`.

- **Not atomic.** `BEGIN`/`COMMIT` are issued through the connection pool, so the statements may run on different connections (`:569`). CONFIRMED
- **Update path.** It can create a job order (manual number only, without plan) or update the job order's partner and description. Moving the log away from For JO **does not** cancel the job order. CONFIRMED

**Status sync.** The log's own status stays "For JO". Resolution is tracked only on the job order. INFERRED

## 4. Modem pull-out

| | |
|---|---|
| **Trigger** | `POST /api/modem-pull-out` (Adm/CX/BC/Dsp) from `/car-crew/modem-pull-out/create`. |
| **Steps** | In one transaction (`modemPullOutController.js:164-313`): generate `MPYYYYMMDD-NNN`, then insert a job order (`jo_description='For Modem Pull Out'`, `dispatch_status='For Dispatch'`, with the subscriber's plan), then insert `modem_pull_out` linked to that job order. |
| **Validation** | `subscriber_id`, `status_of_modem` (free text), and `user_id` (taken from the request body) are required. |
| **Dependencies** | Subscriber search (excluded module). The job order has no `partner_id`. |

## 5. Collections reconciliation

| | |
|---|---|
| **Actors** | Business Center staff (CX, BC Officer) and Admin. |
| **Code** | `paymentLogsController.js`, `auditTrailCollectionsController.js`, `dailyPaymentSummaryController.js`. |

```mermaid
flowchart TD
  P["Record payment<br/>POST /api/payment-logs<br/>(OR no., amount, type, bank, IBAS code, EWT)"] --> PL[("payment_logs")]
  X["Export collection audit trail<br/>from IBAS billing (manual, outside CRM)"] --> U["Import CSV<br/>POST /api/audit-trail-collections/import<br/>(date_collected chosen by user)"]
  U --> AT[("audit_trail_collections")]
  PL --> G["GET /api/daily-payment-summaries<br/>per day: net System total, IBAS total"]
  AT --> G
  G --> M["Enter Manual total + notes + unverified attachment<br/>POST /api/daily-payment-summaries (upsert by date)"]
  M --> T{"is_tally?<br/>manual = net system OR IBAS OR sum (±0.01)"}
  T --> VF["Verify<br/>POST /:id/verify (Adm/CX/BC)"]
  VF --> AP["Approve<br/>POST /:id/approve (Adm/BC, CX by equivalence)"]
  AP --> EX["Export .xlsx (Admin)"]
```

### 5.1 Rules

- **Net amount:** `amount − round(amount / 1.12 × ewt_rate / 100, 2)` (EWT is computed on the VAT-exclusive base).
- **Payment log fields:**
  - A Check payment requires a bank.
  - The bank must be one of 10 allowed banks.
  - `ibas` must be one of 191, 189, 162.
  - `ewt_rate` must be 2, 7, or null.
  - `payment_type` is not validated on the server.
- **Audit-trail import:**
  - Columns are mapped flexibly; at most 50,000 rows.
  - Rows are inserted one at a time, outside a transaction.
  - There is **no de-duplication**: importing the same file twice doubles the totals.
- **"Tally" check:** it accepts a match against any of three candidate totals, which makes it lenient. INFERRED

### 5.2 Controls not enforced server-side

All CONFIRMED:

- Approve-after-verify ordering is not checked.
- The verifier and approver can be the same person.
- Re-upserting after approval does not reset the verified or approved state.
- Payment logs and audit-trail rows can still be edited after a day is approved.
- The attachment upload endpoint has no role check.
- Attachments are publicly readable via `/uploads`.

## 6. Survey call (post-install / post-repair)

| | |
|---|---|
| **Trigger** | A user creates a survey (`POST /api/survey-call-logs`). |
| **Eligible job orders** | `GET /api/survey-call-logs/eligible-job-orders?call_out_type=` (`surveyCallLogsController.js:3-82`). **PIS:** `jo_description='For Activation'` and `dispatch_status` in (FOC Installed, Activated). **PRS:** `jo_description='For Repair'` and `dispatch_status='Resolved'`. |
| **Rules** | When the outcome is Contacted, nine 1–5 ratings are required. When Uncontacted, ratings are set to null on create. On update, the COALESCE pattern keeps the old ratings. |
| **Gaps** | The server does not check eligibility. Duplicate surveys per job order are allowed. The routes have no role check. |

## 7. Outbound ADS/PDS call-out

`POST /api/outbound/call-logs` records a call-out to a subscriber. `call_type` (ADS/PDS) must match the subscriber's current `subscriber_status_code` (`outboundController.js:338-352`). The record has no workflow beyond the outcome status. This flow depends on the subscriber module (excluded).

## 8. User provisioning and access administration

```mermaid
flowchart TD
  A["Admin / Sales Admin / OMD (MYFI)"] -->|"POST /api/users"| V{"validPartnerRole:<br/>non-MYFI → only Sales Admin / Sales Agent;<br/>Freelance Agent → team required"}
  V -->|"ok"| U["INSERT users<br/>username = password = firstname+lastname (bcrypt)"]
  U -->|"Full Time Sales Agent"| T["INSERT teams 'Team &lt;first_name&gt;'"]
  U --> R["Response includes generated_credentials (plaintext)"]
  AD["Admin"] -->|"PUT /api/settings/roles/:role {denied_modules, version}"| RP[("role_permissions")]
  RP -->|"read per request"| AUTH["authenticate → isApiRequestDenied"]
```

- **Deactivation:** set `is_active=false` through `PUT /api/users/:id`. It takes effect on the next API call. The user delete route is disabled. CONFIRMED
- **Partners:** create or rename only (Adm/SAd/OMD). There is no delete. A partner is linked to its users through `users.partner_id`. CONFIRMED

## 9. Other workflows

| Workflow | Summary |
|---|---|
| Sales Client account entry | When a job order reaches FOC Installed or Activated, the client appears in `/sales-client`. Staff enter `account_number` (unique) and `order_number` via `PUT /api/clients/:id/account-info`. |
| Outage logging | Create an outage (date and time started, area, affected NAP, type). It is resolved by setting both the resolved date and time; the DB CHECK requires them to be set together and to be after the start. No notification is sent. |
| NAP port import | Upload CSV/XLSX. Headers are mapped by alias and rows are inserted one by one. Per-row errors are returned. There is no dedup. |
| Activation target setup | Header modal → `POST /api/activation-targets` for a month and year. Insert-only (409 if a target already exists). |
| Reports | Pick a report type and date range → `GET /api/reports/export` → in-memory `.xlsx` download. Each report type is gated by its own role allow-list. |

[← Back to README](README.md)
