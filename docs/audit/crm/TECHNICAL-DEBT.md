# Technical Debt and Defects

[← Back to README](README.md)

**Severity scale.** P1 means a security, data-integrity, or migration blocker. P2 means a functional defect or a significant risk. P3 means maintainability or cleanup. Severity is the auditor's judgment (INFERRED). Each finding's own label is shown in its row.

## P1: Security and data integrity

| # | Finding | Evidence | Label |
|---|---|---|---|
| D1 | `/uploads` is served publicly with no authentication. It holds KYC documents (IDs, billing proofs, SAFs) and finance attachments. | `server/server.js:94-95` | CONFIRMED |
| D2 | Path traversal in `DELETE /api/client-requirements/upload/:filename`: `path.join(uploadDir, filename)` is called without a basename check. | `server/controllers/clientRequirementsController.js:345-357` | INFERRED |
| D3 | The initial password is the username, returned in plaintext. Login is not rate limited. A password can be changed via `PUT /api/users/:id` without supplying the current password. | `userController.js:206-266,365-398`; `authRoutes.js:4` | CONFIRMED |
| D4 | Hardcoded fallback secrets: JWT (Next middleware), SSO, and the DB password. The Inventory DB host also falls back to a hardcoded private IP. | `middleware.ts:30`; `ssoController.js:10`; `database.js:15`; `inventory-database.js:15` | CONFIRMED |
| D5 | `BEGIN`/`COMMIT` are issued through the pool rather than a single client, so inbound-log job-order creation is not atomic. The update path has no transaction at all. | `inboundLogsController.js:569,776,796,986-1061`; helpers unused at `database-factory.js:73-87` | CONFIRMED (impact INFERRED) |
| D6 | The DB trigger and the API disagree on call-card side effects when a job order is Cancelled, Full Nap, or Rescheduled. The trigger is registered twice, and its comment contradicts its body. | `msp_crm_schema.sql:50-119,4309,4390`; `jobOrdersController.js:462-491` | CONFIRMED |
| D7 | Deleting a subscriber cascades to payment logs and call logs. Hard deletes are used everywhere. There is no audit or history table. | schema FKs `S:4740-4750`, etc. | CONFIRMED |
| D8 | Daily payment sign-off is not enforced server-side. There is no ordering check, no segregation of duties, and approval is not reset after an edit. | `dailyPaymentSummaryController.js:717-929` | CONFIRMED |
| D9 | Actor fields are taken from the request body: inbound `user_id`, payment `collector_name`, modem pull-out `user_id`, and dispatch-log `user_id`. Editing a payment overwrites the collector. | `paymentLogsController.js:159-163`; `src/app/payment-logs/edit/[id]/page.tsx:329` | CONFIRMED |
| D10 | Several write APIs have no role check: teams, freelance agents, plan points, dispatch call logs, survey logs, client requirements, and the payment-summary upload. | [AUTH-PERMISSIONS.md §3.4](AUTH-PERMISSIONS.md#34-route-protection-sweep-backend) | CONFIRMED |
| D11 | No UNIQUE constraint on `users.email`, `users.username`, or `payment_logs.or_number` in the schema, although the code expects a 23505 duplicate-key error. | `msp_crm_schema.sql`; `userController.js:271-300`; `paymentLogsController.js:296,486` | CONFIRMED (dump only) |

## P2: Functional defects

| # | Finding | Evidence | Label |
|---|---|---|---|
| D12 | The job-order number retry loop runs inside an aborted transaction, so the retry can never succeed. All JO numbering is MAX+1, which is race-prone. | `callCardService.js:939-1016`; `inboundLogsController.js:269-302` | INFERRED |
| D13 | Job orders created by CX and by modem pull-out have no `partner_id`, so partner-scoped users cannot see them. | `callCardService.js:965-980,1107-1121`; `modemPullOutController.js:197-223` | INFERRED |
| D14 | The CX role is excluded from the `/cx-confirmation` page map. | `server/utils/roleRoutes.json` | CONFIRMED |
| D15 | Each CX save erases the previous `cx_remarks`. | `src/hooks/useCXForm.ts:61,118` | INFERRED |
| D16 | Call-card lists are capped at 1,000 rows. The OMD and CX queues are filtered client-side from that truncated set. The count query is wrong for Dispatch users. | `src/lib/api/services/callCard.ts:216-218`; `callCardService.js:170,284` | CONFIRMED |
| D17 | Outbound logs show only the 50 latest rows, and the date filter is dropped. Survey and CX logs show only the first 100. | `src/lib/api/services/outbound.ts:139-145`; services | CONFIRMED |
| D18 | A duplicate job order is possible when a card re-enters For Installation. | `callCardService.js:897-936` | INFERRED |
| D19 | Survey ratings persist after the status changes to Uncontacted (COALESCE update). | `surveyCallLogsController.js:559-580` | CONFIRMED |
| D20 | The audit-trail import has no de-duplication and no transaction. It accepts `.xlsx` but parses it as CSV. Imported rows lack `receipt_no`, which blocks editing them. | `auditTrailCollectionsController.js:7-24,274-533` | CONFIRMED |
| D21 | `deleteClientRequirements` references non-existent columns, leaving orphaned files. | `clientRequirementsController.js:275-281` | CONFIRMED |
| D22 | `/api/locations` queries tables that have no DDL. The `seed:locations` script file is missing. `activation_targets_settings` has no DDL. | `locationController.js:5,41,79`; `server/package.json:18`; `dashboardController.js:9314` | CONFIRMED |
| D23 | Page access and API access disagree. Outages and Subscribers pages are shown to Sales Admin and OMD, but the API returns 403. The Churn dashboard is never shown in the sidebar. Next middleware's partner gate is dead code. | `roleRoutes.json`; `outagesRoutes.js:18-33`; `Sidebar.tsx:152-191`; `middleware.ts:66-85` | CONFIRMED |
| D24 | Vocabulary drift. IVS uses `jo_description` values like "Repair"/"Activation", while the CRM uses "For Repair"/"For Activation". The frontend counts a `"Completed"` dispatch status that does not exist. The UI offers 10 of 13 CX categories. The DB allows source "FB Page", but no UI offers it. | `jobOrdersController.js:536-543`; `useJobOrderData.ts:116`; CX create page | CONFIRMED |
| D25 | `workflow_status` and `current_stage` never reach Completed or Cancelled. | grep | CONFIRMED |
| D26 | Some reports ignore the selected date range (`activation_by_municipality`, `variance_by_plan`). `variance_by_plan` is not offered in the UI. | `reportsController.js` | CONFIRMED |
| D27 | Any idle-client pool error exits the process. | `server/config/database.js:36-39` | CONFIRMED |

## P3: Maintainability

| # | Finding | Evidence | Label |
|---|---|---|---|
| D28 | Very large modules: `dashboardController.js` (11,566 lines), `reportsController.js` (4,866), `callCardService.js` (1,423), and inbound create/edit pages of about 2,000 lines each. | `wc -l` | CONFIRMED |
| D29 | Role and access rules are duplicated across at least 6 places, including 3 diverging `canAccessDashboard` copies. The frontend imports backend modules. | [AUTH-PERMISSIONS.md §3](AUTH-PERMISSIONS.md#3-authorization-model) | CONFIRMED |
| D30 | Tenant scoping is done by regex rewriting of SQL table names. | `server/services/tenantQuery.js` | INFERRED (brittle) |
| D31 | Status vocabularies live in CHECK constraints, JS constants, and frontend lists. `dispatch_status` has no DB constraint. | [DATABASE.md §8](DATABASE.md#8-data-quality-concerns-relevant-to-migration) | CONFIRMED |
| D32 | There is no migration tracking. The schema is a pg_dump snapshot, and historical migrations were deleted. | `server/db/migrate.js` | CONFIRMED |
| D33 | There is no CI. The backend is not linted. Tests cover only authorization and scoping. | `eslint.config.mjs`; repo | CONFIRMED |
| D34 | Response envelopes and error helpers are inconsistent. `error.message` is leaked to clients. Multer errors surface as 500. | `responseHelpers.js:153-185` | CONFIRMED / INFERRED |
| D35 | Location data is hardcoded to Oriental Mindoro on the frontend and stored as free text. | `src/lib/locations.ts` | CONFIRMED |
| D36 | `server/README.md` is stale: it says partner matching is by name, but the code matches by ID. | `server/README.md:15-19` | CONFIRMED |

## Dead or unused code (CONFIRMED by grep)

- **Frontend:**
  - `src/lib/api/services/carCrew.ts` and `outboundLogs.ts` call endpoints that do not exist.
  - `src/lib/validations/call-card.ts`, `src/hooks/useCallCards.ts`, `src/components/tables/callCardColumns.tsx`, and `createJobOrderColumns`.
  - `authService.refreshToken` and the inbound `delete*` service methods.
  - Dashboard service methods for OMD, settings, and activation-close-deals-per-plan.
  - The `SalesAgentAttendanceReport` component.
  - `src/lib/error-handler.ts#handleApiError`.
  - `src/app/api/internal/helpers/route.ts` (a stub).
- **Backend:**
  - `supabase-database.js`.
  - Most of `rateLimiter.js`; CSRF middleware; `ipWhitelist` (two copies).
  - Unrouted dashboard functions: `getOMDStatusDistribution`, `getOMDMatrixCardMetrics`, `getBCCalloutsAnalytics`, and the activation-targets-settings handlers.
  - `getNonTechnicalLogsData`.
  - `responseHelpers` is mostly unused.
- **Unused routes:**
  - Dashboard: sales matrix-cards, agent-activation-performance, close-deals-per-source, cx survey-ratings, cx close-deals-vs-activation, dispatch activation-per-plan, dispatch status-metrics.
  - Call cards: `POST /manual`, `GET /validate-name`, `DELETE /:id`.
  - Job orders: `POST /`, `PUT /:id/status`, `DELETE /:id`.
  - Activation targets: `/export`, `/all`.
- **Schema:** the tables `collection_data`, `collection_monthly_report`, `port_utilization`, and `migration_log`.
- **Packages:** `papaparse`, `react-calendar`, `react-hook-form`, `@hookform/resolvers`, root `bcrypt`, `express-validator`, `morgan`.
- **Configuration:** stale `roleRoutes.json` entries `/outbound-calls/ads-call-logs` and `/outbound-calls/pds-call-logs`.

[← Back to README](README.md)
