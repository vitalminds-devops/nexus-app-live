# Nexus web UI plan

Screens for `apps/web`, how they map to the API built in Phases 1–6, and the order to build them. The visual language (tokens, components, layouts) is in [`docs/design/DESIGN-SYSTEM.md`](../design/DESIGN-SYSTEM.md); the mockups are in [`docs/ui-mockup/`](../ui-mockup/).

Status 2026-11-22: the API for Phases 1–7 is built and tested. **UI-1 built:** shadcn/ui (Radix, Nova preset) with the design-system tokens, API client (token in memory, single-flight refresh), session restore, login, forced and voluntary password change, dark collapsible sidebar with role-filtered navigation (matrix + tenant restrictions from `/auth/me`), landing by role, SUPER_ADMIN tenant switcher, tenant colour on `--primary`, one placeholder for screens not built yet. **UI-2 built (2026-11-22):** Customers (search, status filter, keyset paging, detail panel with overview, job orders and KYC files; create and edit including credit limit, payment terms, tax ID and assigned-to) and Pipeline (leads with new-prospect quick add, edit, close deal with the plan's KYC checklist, and the verification / validation / confirmation queues whose actions come from `GET /job-orders/:id/transitions`, plus holds). Server state with TanStack Query; display labels and status tones in `packages/shared/src/labels.ts`. Not yet: external-agent and service-address fields on close deal (API accepts them), a JO detail page (UI-3). **UI-3 started (2026-11-23):** Job orders list (status, type and hold filters in the URL, keyset paging, detail sheet with the field data once recorded) and one transition dialog for every move: it shows the fields the rule requires (crew and dispatch day, completion, plan and quality, NAP and port, serials, Converge JO, account number, activation date). Pipeline tabs show queue counts (`GET /job-orders/counts`). Dispatch page: the day's board (day picker in the tenant timezone, rows grouped by municipality group with a group dialog, reorder with up/down buttons instead of drag so it works by keyboard, rows open the JO sheet) and crews (list, create, edit leader/driver/members from active technicians, deactivate), plus a link to the for-dispatch queue with its count. Materials on the JO sheet (2026-11-26): the live usage lines with where they came from, Encode materials once the JO is FOC installed, activated or resolved (`USAGE_STATUSES` in `@nexus/shared`; location defaults to the latest dispatch crew's stock location; serials scanned and checked against it, a unit can replace the customer's old one, reel + meters, bulk quantity with what is available), and Undo usage, shared with the Warehouse Usage tab. JO sheet tabs (2026-12-01): Overview (everything above), Dispatches (every attempt with its crew snapshot, how it ended, remark classifications and remarks), Calls (contact attempts with Log a call: result, start and end, remarks; append-only, author from the session), Files (JO evidence: upload JPEG, PNG or PDF up to 10 MB, download through the authenticated endpoint, remove) and, on a modem pull-out, Pull-out (the record, editable; Receive unit once the job order is resolved: scan the customer's installed unit, pick the receiving location, and it returns to stock as Pulled out; the serial is then locked). New job order (2026-12-01), on the Job orders page and in the customer panel's Job orders tab: every type except Activation (close deals go through Pipeline), the customer's address or another one (PSGC pickers, for relocations and site transfers), optional schedule, remarks for dispatch (shown in the sheet's details); it starts in For dispatch and opens in its sheet. The button follows `CREATE_DISPATCH_ROLES` in `@nexus/shared` (admins, BC officers, dispatch), the same list the API checks. Technician screens (2026-12-01, phone first, field layout: Today and Tools in the sidebar): Today lists the day's dispatches where the technician is leader or member, open ones first in board order with a Call button, closed ones under Done; a card opens the JO sheet, which shows a technician no staff actions, no calls or materials, and lets them upload field photos to the Files tab (`POST /technician/job-orders/:id/attachments`, user decision recorded in 0003; removing stays with staff). Tools: declare tools (category, optional issue date, good/defective/missing/returned per tool, at least one photo or PDF up to 20 MB, ten at most), list own declarations with their files, withdraw in the current month. The JO sheet only asks for plans and sales sources with Sales read. Staff view of tool declarations (2026-12-02): Warehouse → Tool declarations, read-only, for roles with Technician portal read (admins, dispatch, inventory staff): technician filter in the URL (`GET /tool-declarations/technicians`), keyset paging, defective and missing totals per row, a side panel with the counts and the evidence files; a SUPER_ADMIN sees the tenant picked in the sidebar (`tenantId` on the list). A warehouse tab the role can't read now answers Page not found on its URL instead of an API error. Instant installs and source on create (2026-12-02): New job order offers Activation as an instant install (roles with Sales read): plan, sales source (the role's subset), installation type, complementary and the plan's KYC checklist with uploads, required on the server too (0002, user decision 2026-12-02); every type takes a source (Internal, External client, Converge; `JOB_ORDER_SOURCES` in `@nexus/shared`) and an optional Converge JO number, and the JO sheet shows the source. The Cutover A SAR tab is documented under UI-3. **UI-7 started (2026-11-23):** Settings → Users (search and role filter on the whole list, create with the temporary password shown once, edit, reset password, deactivate/reactivate; tenant roles only, SUPER_ADMIN works on the tenant picked in the sidebar). Settings → Tenant and the Tenants page (SUPER_ADMIN: list, create with slug, edit, deactivate with confirmation, "Manage users" switches to the tenant): name, legal name, timezone, lead window, brand colour with a live 4.5:1 contrast check (also enforced by the API, `contrastWithWhite` in `@nexus/shared`), service area as province checkboxes (`GET /locations?all=true`). Settings → Role access (2026-12-02, administrators only, as the API): pick a role (Administrators aren't listed), its modules from the 0003 matrix with what it can do in each, and a switch per module to take it away in this tenant or give it back (`PUT /role-restrictions`, audited); roles show how many modules are off; SUPER_ADMIN works on the tenant picked in the sidebar. Settings → Reference data (2026-12-02): one section per list, grouped Sales (plans with their required KYC, sales sources with their role subset, ISP providers, sales teams, external agents), Dispatch (remark classifications, two levels) and the log options (channels, CX categories, actions that open a JO, concerns with the actions allowed per service type, payment types that need a bank, banks, IBAS codes); add, edit, deactivate, show inactive; a section shows when the role reads its list, New needs SETTINGS create and Edit SETTINGS update. The sales, dispatch and log-option lists now take `tenantId` for a SUPER_ADMIN (`tenantList` in `common/tenant-scope.ts`). Tenant logo (2026-12-02): Settings → Tenant uploads, replaces or removes it (PNG or JPEG, 2 MB, checked from the bytes; the old file is soft deleted), with a preview as the sidebar shows it; the sidebar and the phone header show the tenant logo for every user of the tenant (on a white chip over the dark sidebar, never recoloured), the Nexus logo when there is none. UI-7 is complete. Every phase in [MIGRATION-PLAN](MIGRATION-PLAN.md) lists its web UI as open. Cutover A ([0012](../decisions/0012-cutover-strategy.md)) needs the Phase 1–3 screens, so the UI comes before Phase 7.

## 1. Architecture

| Concern | Rule |
|---|---|
| Talking to the API | HTTP only (`CLAUDE.md § Structure`). One fetch wrapper adds `Authorization: Bearer`, retries once after `POST /auth/refresh` on a 401, and turns API errors into `{ status, message }`. No imports from `apps/api`. |
| Session ([0005](../decisions/0005-auth.md)) | Access token in memory only (never `localStorage`). On load the app calls `POST /auth/refresh` (the `nx_rt` HttpOnly cookie) to get a token, then `GET /auth/me`. Logout calls `POST /auth/logout`. |
| First login | If `/auth/me` says the password must change, every route redirects to the change-password screen until it's done (`POST /auth/change-password`). |
| Permissions | Navigation, buttons and routes read `permissionScope(role, module, action)` from `@nexus/shared`, the same matrix the API enforces (CRM D23). The tenant's role restrictions narrow it further; `/auth/me` must return them (§ 6). Hiding is convenience: the API still answers 403. |
| Landing page | By role, not one page for all (Inventory P2-2): § 3. |
| Rendering | App Router. Route groups `(auth)` for login and password change and `(app)` for the signed-in shell. Technician Today and Tools use phone-first content within `(app)`. Data is fetched on the client, because the token lives in the browser's memory and never reaches the Next.js server. |
| Server state | Proposed: TanStack Query (caching, retries, invalidation after mutations). Tables: TanStack Table under shadcn `table`. Forms: shadcn `form` (react-hook-form) with validation that mirrors the API DTOs. Decide when the shell is built; each is one dependency. |
| Tenant | Regular users see their own tenant. `SUPER_ADMIN` has no tenant ([0004](../decisions/0004-tenancy.md)) and picks one from a switcher in the header; the choice is sent as `tenantId` where the API asks for it. |
| Times | Shown in the tenant's timezone (`tenants.timezone`). "Today", "this day's board" and collection days are business days in that zone, as the API computes them. |
| Money | Decimal strings from the API, formatted for display only (DESIGN-SYSTEM § 8). |
| Files | Uploaded as `multipart/form-data`; downloaded through the API's authenticated file routes (0006), never by a public URL. |

## 2. Mockup → Nexus

| Mockup | Nexus screen | Module (0003) |
|---|---|---|
| Login | Login (form changes in DESIGN-SYSTEM § 9) | Auth |
| Dashboard | Role landing now; real dashboards in Phase 7 | Reports |
| Customers (list + detail panel) | Customers | Job orders / Sales |
| Inventory (KPIs, table, stock overview panel) | Warehouse → Stock | Warehouse |
| Orders | Job orders | Job orders |
| Payments | Collections → Payments | Collections |
| Purchases | Warehouse → Deliveries | Warehouse |
| Suppliers | Not in scope | |
| Analytics, Reports | Phase 7 | Reports |
| Notifications, Help & support | Hidden (DESIGN-SYSTEM § 9) | |
| Settings | Settings (users, role restrictions, reference data, tenant) | Settings |

## 3. Navigation by role

A nav item is shown when the role has `R` on its module (0003 matrix), minus the tenant's restrictions. Landing page = first row marked ★.

| Nav item | SUPER_ADMIN | ADMIN | SALES_SUPPORT | SALES_AGENT | DISPATCH | BC_OFFICER | TECHNICIAN | INVENTORY_STAFF | VIEWER |
|---|---|---|---|---|---|---|---|---|---|
| Dashboard (Phase 7) | ★ | ★ | | | | | | | ★ |
| Sales (leads, queues) | ✓ | ✓ | ★ | ★ (own) | ✓ (own) | ✓ | | | ✓ |
| Customers | ✓ | ✓ | ✓ | ✓ (own) | ✓ | ✓ | | ✓ | ✓ |
| Job orders | ✓ | ✓ | ✓ | ✓ (own) | ✓ | ✓ | | ✓ | ✓ |
| Dispatch (board, crews) | ✓ | ✓ | ✓ | | ★ | ✓ | | ✓ | ✓ |
| Warehouse | ✓ | ✓ | | | ✓ | | | ★ | ✓ |
| Business center | ✓ | ✓ | ✓ | | ✓ | ★ | | | ✓ |
| Collections | ✓ | ✓ | | | | ✓ | | | ✓ |
| Outages | ✓ | ✓ | ✓ | | ✓ | ✓ | | | ✓ |
| Settings | ✓ | ✓ | ✓ (reference data) | | | | | | |
| Tenants | ✓ | | | | | | | | |
| Today (field layout) | | | | | | | ★ | | |

Dashboard and Reports are available to roles with Reports read access. Dashboard shows the views the role can read, subject to tenant module restrictions. The ★ markers above indicate the default landing page.

## 4. Screens

Build order follows go-live order: the shell, then everything Cutover A needs, then the modules that go live one by one. Each line names the API it uses.

### UI-1 Shell and auth (Phase 1)

The UI/UX modernization foundation adds Light, Dark and System to the auth and staff shell. Preferences are browser-local and persist through reload, tenant selection and sign-in or sign-out. The Nexus logo and platform palette remain in Super Administrator sessions. Tenant users retain the organization logo and saved primary fill. See the [theme and component rules](../design/DESIGN-SYSTEM.md#25-dark-mode) for palette pairs, portal behavior and remaining consumer verification.

| Screen | API | Notes |
|---|---|---|
| Login | `POST /auth/login` | Login mockup. "Email or username". Shows the lockout message from the API. Nexus logo (the tenant is unknown before login). |
| Change password (first login, and from the user menu) | `POST /auth/change-password` | Current password required. Shows the password policy errors from the API. |
| App shell | `GET /auth/me` | Sidebar, header, user menu, tenant logo, role-filtered nav, SUPER_ADMIN tenant switcher. |
| 403, 404, error pages | | Include a way back to the effective role landing. Settings and Dispatch check effective read access before mounting their page content. |

Login and change password report empty fields and a mismatched confirmation next to the field, keep the API's messages as is and return focus to the form after a refusal. Change password and the root entry show a status while the session restores. See the [Phase 04A verification](nexus-uiux-package/phase-4a/VERIFICATION-REPORT.md).

The signed-in shell offers a keyboard-operable navigation Sheet below 1024 CSS px and a collapsible Sidebar from 1024 CSS px. The tenant picker identifies the selected tenant for routes that use it. The compact header and collapsed platform rail keep that selection visible. See the [Phase 03 verification](nexus-uiux-package/phase-3/VERIFICATION-REPORT.md).

### UI-2 Sales (Phase 2)

| Screen | API |
|---|---|
| Customers list + detail panel (customers mockup) | `GET/POST/PATCH /customers`, `GET /job-orders?customerId=`, KYC files under `/customers/:id/kyc-files` |
| Leads list, lead form | `GET/POST/PATCH /leads` |
| Quick-add prospect and lead | `POST /leads/prospect` saves both together. Reuse the submission ID after an uncertain response. A different intent returns 409 with `PROSPECT_SUBMISSION_COMMITTED`. Recover the committed lead through `GET /leads/prospect/:submissionId` or explicitly start a distinct submission while keeping the current form values. Platform administrators supply the effective tenant to both requests. |
| Close deal (form + KYC checklist from the plan's `required_kyc_kinds`) | `POST /leads/:id/close-deal` |
| Verification, validation, confirmation queues | `GET /job-orders?status=…&holdReason=…`, `POST /job-orders/:id/transitions`, `POST /job-orders/:id/hold` |
| Queue counts on the pipeline tabs | `GET /job-orders/counts` |
| Reference pickers | `/plans`, `/sales-sources`, `/isp-providers`, `/sales-teams`, `/external-agents` |

Queue rows open the job order through a named button. The sheet, and the dialogs opened from a lead's menu, return focus to their opener; when the opener has gone (a lead that was just closed, a row moved out of its queue), focus goes to a stable control nearby. A failed read of the leads, a queue, a customer's job orders or KYC files shows the error with Retry and never an empty list. Close deal never reports KYC files missing from a failed read, keeps one submission at a time, shows address errors at their fields, and refreshes the lists after any refusal, including a 409 after a lost response. Removing a KYC file asks for confirmation. See the [Phase 04B verification](nexus-uiux-package/phase-4b/VERIFICATION-REPORT.md).

### UI-3 Dispatch and field (Phase 3) → Cutover A

| Screen | API |
|---|---|
| Job orders list (filters: status, type, hold) and detail | `GET /job-orders`, `/:id`, `/:id/history`, `/:id/transitions` (buttons come from the allowed targets) |
| Transition dialogs (dispatch with crew, field result, activation with account no., NAP, serials) | `POST /job-orders/:id/transitions`, `PUT /job-orders/:id/dispatch` |
| For-dispatch queue | `GET /job-orders?status=FOR_DISPATCH` |
| Dispatch board by day: sequence with keyboard-friendly up/down buttons, municipality group, retry after a failed read | `GET /dispatches?date=`, `PUT /dispatches/sequence`, `PATCH /dispatches/:id` |
| Crews | `GET/POST/PATCH /crews` |
| JO tabs: dispatch attempts, contact attempts, attachments, modem pull-out. **Built 2026-12-01** | `/job-orders/:id/dispatches`, `/contact-attempts`, `/attachments`, `/modem-pull-out` |
| New job order (not a close deal): customer, type, service address, schedule, remarks. **Built 2026-12-01**; instant-install activations, source and Converge JO number **built 2026-12-02** | `POST /job-orders` |
| Technician Today, job detail, and attachments (phone first). **Built 2026-12-01** | `GET /technician/today`, JO detail and attachments |
| SAR tab on the job order. The current crew can submit with engineer and customer signatures while Dispatched or after an eligible outcome. Corrections need two fresh signatures. Staff with Technician Portal read access can review and download the signed PDF. | `GET/PUT /job-orders/:id/sar`, `GET /job-orders/:id/sar/materials`, `GET /job-orders/:id/sar/pdf` |
| Usage encoding on a JO and reversal (moved from UI-4). Encode materials prefills editable lines from the latest signed SAR and supports manual entry without one. Staff review the stock location, serials, reels, and quantities before saving. | `/job-orders/:id/usage`, `/usage/reverse`, `GET /job-orders/:id/sar` |
| Modem pull-out receipt (moved from UI-4). **Built 2026-12-01** on the JO sheet's Pull-out tab | `POST /job-orders/:id/modem-pull-out/receive` |
| Technician tool declarations, field layout (moved from UI-4). **Built 2026-12-01** (technician side); staff view in Warehouse → Tool declarations **built 2026-12-02** | `/tool-declarations`, `/tool-declarations/technicians` |

**Changing a dispatch crew or date.** A crew-only edit keeps the open attempt's saved board day. Dispatch validates the roster against the date that will be saved. Today and earlier require a crew, a leader and at least one member. If another dispatcher moves the attempt to today first, an incomplete roster is rejected. The dialog targets the attempt it opened on and shows the API error if that attempt has been replaced. A field result needs a fresh submission if the attempt is rescheduled while the result is being saved. Board reordering rejects the entire save if a requested row has moved to a different day.

**Interaction states (UI/UX 04C).** A failed read of the crews, the board, a row's moves or the technicians shows the error with Retry and never an empty choice; Edit crew saves only once the technicians are loaded. Keyboard reordering keeps focus on the moved row, and a refused reorder reloads the day. Transition, group and crew dialogs return focus to their opener, or to a nearby row when the row left the list. Removing a job order attachment is confirmed.

**Field and SAR interaction states (UI/UX 04D).**
- **Failed reads.** A failed read of the SAR, the material catalog, the tools list or a declaration's files shows the error with Retry. A failed tools read never offers "Every tool is on the list".
- **Duplicate submits.** Declare tools and Submit signed SAR send one request however often they are submitted. The declaration dialog cannot be dismissed while saving.
- **Withdraw.** Withdrawing a declaration is confirmed.
- **Focus.**
  - Opening the SAR form focuses its heading. Cancel or a save returns focus to the SAR action.
  - Declare tools gets focus back after a declaration or a withdrawal.
- **Signing.** Signatures stay handwritten. See DESIGN-SYSTEM §5.3.

**Recording a field outcome.** The dialog captures the displayed job order's `openDispatchId` when it opens and submits it as `expectedDispatchId`. If the attempt was replaced, keep the entered form visible with the conflict message so staff can review the new attempt before entering an outcome.

### UI-4 Warehouse (Phase 4)

**Built 2026-11-23.** Tabs Setup, Stock, Serials & reels, Deliveries, Movements, Usage, Recoveries, Tool declarations (2026-12-02), plus New delivery and New transfer. Deliveries and transfers are entered by scanning or pasting serial numbers, checked through `POST /serials/lookup`; transfers send numbers, not IDs. SUPER_ADMIN works on the tenant picked in the sidebar (`tenantId` on warehouse reads). Usage encoding, the pull-out receipt and technician tool declarations live on the JO and technician screens, so they moved to UI-3.

| Screen | API |
|---|---|
| Stock (inventory mockup): KPIs, balances table, stock overview panel, recent movements | `GET /stock/summary`, `/stock/balances`, `/stock/movements` |
| Materials, units, categories, locations | reference data routes |
| Serials, reels | `GET /serials`, `/reels` |
| Deliveries (with documents), transfers, adjustments | `/deliveries` (+ `/files`), `POST /transfers`, `POST /stock-adjustments` (transfers and adjustments are listed through `/stock/movements`) |
| Usage: one row per job order's usage (filters material, crew, dates, JO or serial, show reversed), lines in a side panel, Undo usage with a required reason | `GET /usages`, `POST /job-orders/:id/usage/reverse` |
| Terminated-subscriber recoveries | `/terminated-subscriber-recoveries` |
| Tools (Setup) | `/tools` |

**Interaction states (UI/UX 04E).**
- **One request per submit.** Adjust stock, New delivery, New transfer, Setup, Undo usage and Record recovery send one request however often they are submitted. A refused save can be corrected and saved again.
- **Failed reads.** A failed reference read (materials, locations, units, categories) shows the error with Retry above the page and inside the Adjust, Setup and Record recovery dialogs, which cannot save until it loads. The Stock panel's balances and movements and the Tool declarations technician filter offer Retry.
- **Focus.** On large screens the Stock, Usage and Tool declarations panels take focus at their heading. Closing any of them, or the delivery sheet, returns focus to the row; when the row has left the list, or the sheet was opened from a link, focus goes to the row it named or to the search or filter. Retry moves focus to a stable control before its alert disappears.
- **Documents.** Removing a delivery document is confirmed in a dialog.
- **Phones.** Setup's tabs scroll inside their own strip at 320 CSS px.

**Decided 2026-11-23.** BC officers have no Warehouse access. They hold TERMINATED_SUBSCRIBERS RC and record recoveries in **Business center → Recoveries**. Admins and Inventory Staff can record them in **Warehouse → Recoveries**. **Open:** Rate limits: `POST /serials/lookup` has its own 600/min limit (global default 120/min). Signed-in callers are tracked per user, so a proxy does not merge them; login is tracked per `req.ip` + login name, and `trust proxy` is not set, so behind a reverse proxy every login shares the proxy's IP part. Decide the proxy setting at deployment.

### UI-5 Business center (Phase 5)

| Screen | API |
|---|---|
| Communication logs: list, create (customer search, channel, service type, concern, action, status; job-order section appears when status is For JO) | `/communication-logs`, `/log-options` |
| Outbound ADS/PDS: customer lists and call log | `GET /customers?status=ADS|PDS`, `/outbound-calls` |
| Surveys: eligible JOs queue, survey form (nine ratings, shown only when Contacted) | `/surveys/eligible-job-orders`, `/surveys` |
| CX logs, inquiries | `/cx-logs`, `/inquiries` |
| Outages | `/outages` |
| Recoveries with an installed serial and an active receiving location | `/terminated-subscriber-recoveries` and its `/serial-lookup` and `/locations` routes |

The Business center pages and Outages are implemented. See the [cutover checks and legacy values](BUSINESS-CENTER-CUTOVER.md) for tenant configuration and import decisions.

- **One request per save.** The Business center and Outages forms send one request however often Save is pressed, and a refused save can be corrected and saved again. The success toast shows at once, and the form closes after its lists have refreshed. A form dismissed while saving never closes the next one.
- **Failed reads.** A failed read of channels, concerns, actions or CX categories shows the error with Retry inside the dialog, and the form cannot save meanwhile. A list Retry keeps focus in the list.
- **Focus.** Closing a form or Record recovery returns focus to the button that opened it. When a save moves its row out of a filtered list (a resolved outage, a recorded survey, a log outside the status filter), focus goes to that list's filter.
- **Phones.** The job-order section of a communication log and the nine survey ratings fit a 320 CSS px dialog without sideways scrolling.

### UI-6 Collections (Phase 6)

Implemented under Collections. See the [Collections cutover checks](COLLECTIONS-CUTOVER.md) for legacy reference data and sign-off dependencies.

| Screen | API |
|---|---|
| Payments list and form (net amount preview, bank required for types that need it) | `/payments` |
| IBAS imports: upload with collection day, result (imported / skipped), rows | `/ibas-imports`, `/ibas-rows` |
| Collection day: three totals with match flags, manual total, notes, evidence files, Verify / Approve / Reopen buttons by role and state | `/collection-days/:date` and its actions |

UI/UX Phase 04G (2026-12-15):
- **One request per action.** Saving the reconciliation, attaching or removing evidence, Verify, Approve, Reopen and an IBAS import each send one request however often they are pressed. A refused request shows the server's message and can be retried.
- **Confirmations.** Approve and evidence removal ask in an Alert Dialog. Focus returns to the opener, or to the Sign-off heading or Evidence file field when the opener is gone.
- **Failed reads.** A failed payment option read shows the error with Retry in the payment dialog. Retry on a collection day keeps focus on Collection day.

### UI-7 Settings

| Screen | API |
|---|---|
| Users (create, edit, deactivate, reset password) | `/users` |
| Role restrictions per tenant. **Built 2026-12-02** (Settings → Role access) | `GET/PUT /role-restrictions` |
| Reference data and log options (one screen per list). **Built 2026-12-02** (Settings → Reference data; warehouse lists stay in Warehouse → Setup) | reference data routes |
| Tenant: name, branding (colour with contrast check, logo), timezone, service area, lead window. **Logo built 2026-12-02** | `/tenants/:id`, `/tenants/:id/logo` |
| Tenants (SUPER_ADMIN) | `/tenants` |

UI/UX Phase 04H: Reset password, Deactivate user and Remove logo are confirmed in an Alert Dialog, and every form and action sends one request. Failed Users, Tenants, Tenant, Role access and province reads show the error with Retry. Focus returns to the opener after the menu dialogs, the temporary-password dialog and the reference editor. The colour and login errors belong to their fields. See the [Phase 04H verification](nexus-uiux-package/phase-4h/VERIFICATION-REPORT.md).

### UI-8 Dashboards, reports and targets (Phase 7)

| Screen | API |
|---|---|
| Dashboard with Sales, Dispatch and Business Center tabs, tenant-timezone date range, and role-scoped totals and breakdowns | `GET /dashboards/sales`, `/dashboards/dispatch`, `/dashboards/business-center` |
| Reports with role-filtered workbook types, date range where required, background job status, errors and authenticated Excel downloads | `GET /reports/types`, `GET/POST /reports`, `GET /reports/:id/file` |
| Settings → Activation targets with year filtering, creation and admin-only count updates | `GET/POST /activation-targets`, `PATCH /activation-targets/:id` |
| Settings → Reference data → Plans already includes points | `GET/POST /plans`, `PATCH /plans/:id` |

UI/UX Phase 04G (2026-12-15): Generate Excel queues one job per submit. Retry on a dashboard, the report lists or the targets list keeps focus in that tab panel or section. Download buttons are named "Download {report} Excel", which contains their visible label. The target editor says when plan families could not be loaded instead of reporting none.

See [Reporting cutover](REPORTING-CUTOVER.md) for workbook acceptance and target import decisions.

## 5. Lists and paging

Nexus lists page with a cursor (`after` = last id, `limit` ≤ 200) and return no total count. The mockups' "Showing 1–10 of 242" and numbered pages assume totals. The UI uses:
- **Previous / Next** in a labeled pagination region for logs, job orders, payments and other growing lists. Keep the cursors already visited, announce the current page and reset to the first page when filters change.
- **Client-side paging** only for small reference lists (plans, crews, options) that the API returns whole.

Filtering and search always go to the server (CRM D16, D17: legacy lists were capped and filtered in the browser).

## 6. API gaps the UI needs

| Gap | Needed by | Proposal |
|---|---|---|
| ~~`/auth/me` lacks the tenant and the role restrictions~~ | Shell, permissions | Done in UI-1 (`tenant`, `restrictedModules`) |
| ~~Tenant logo download~~ | Shell | Done 2026-12-02: `PUT`/`DELETE /tenants/:id/logo` (TENANTS update), `GET /tenants/:id/logo` for every signed-in user of the tenant (0006) |
| ~~Customers list capped at 100~~ | Customers | Done in UI-2 (`after`, `limit`) |
| Customer summary (JO count, last JO, payments total) | Customer detail panel | One `GET /customers/:id/summary`, or compose from existing lists |
| Global search (`⌘K`) across customers and JOs | Shell | `GET /search?q=` returning a few of each; until then the box searches customers only |
| Totals for KPI cards outside the warehouse | Landing pages | Built: Phase 7 dashboards |
| Low-stock threshold | Stock badges | Per-material threshold as tenant data, if the business wants it |

## 7. Not in the web UI

- Self-service password reset, MFA, notifications (MIGRATION-PLAN § Not planned).
- NAP port registry and map (deferred 2026-11-22).
- Import/Export buttons except where the API supports them (IBAS import now; Excel exports come with Phase 7 reports).

## 8. Open questions

- **QUI-1 (answered 2026-11-22):** the login page shows `nexus-one-line-dark.svg`.
- **QUI-2 (answered 2026-11-22): yes.** Customers get credit limit, payment terms, tax ID / VAT and assigned-to. Schema change and API come with UI-2 (customers).
- **QUI-3 (answered 2026-11-22):** technician screens phone-first; everything else desktop-first and usable on a tablet.

## 9. Governance

UI rules are permanent and enforced. [DESIGN-SYSTEM.md § 12](../design/DESIGN-SYSTEM.md#12-permanent-ui-governance) holds the shadcn policy, the provenance procedure, the automated checks and the exception process. Every UI change in this plan follows it. `pnpm test:governance` runs locally and in CI. Browser behavior is verified in a real browser, and the full Playwright suite stays serial on one worker.

