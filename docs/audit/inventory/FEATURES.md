# Features — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Pages are under `resources/js/Pages/`. Controllers under `app/Http/Controllers/`. Route details are in [API-INTEGRATIONS §2](API-INTEGRATIONS.md#2-internal-endpoint-catalogue).

## Summary

| # | Feature | Main users | Touches CRM | Touches PMS | Size / risk | Label |
|---|---|---|---|---|---|---|
| F1 | Staff authentication & profile | All staff | no | no | Small | CONFIRMED |
| F2 | User administration | Admin | read (`users`) | no | Small | CONFIRMED |
| F3 | Partners, technicians, teams | Admin, Dispatch | read (`partners`) | no | Small | CONFIRMED |
| F4 | Inventory master data (units, categories, locations, materials, serials, reels) | Admin, Warehouse | read (`subscribers` in serials) | no | Medium | CONFIRMED |
| F5 | Deliveries (stock receiving) | Admin, Warehouse | no | no | Medium | CONFIRMED |
| F6 | Transfers | Admin, Warehouse | no | no | Medium | CONFIRMED |
| F7 | For Dispatch — CRM queue | Admin, Dispatch | **read + write** | no | Large | CONFIRMED |
| F8 | For Dispatch — PMS queue | Admin, Dispatch | no | read + write | Large | CONFIRMED |
| F9 | Dispatched JOs (edit, bulk update, delete, OSP JOs) | Admin, Dispatch | **read + write + delete** | write | Very large | CONFIRMED |
| F10 | Monitoring (queues, sequencing, call logs) | All staff | read + write (call logs) | read | Large | CONFIRMED |
| F11 | Usage encoding (installation material consumption) | Admin, Warehouse, Dispatch | no | write (PMS usage) | Large | CONFIRMED |
| F12 | Modem pull-out | Admin, Warehouse, Dispatch | write | no | Medium | CONFIRMED |
| F13 | Terminated subscribers | Admin, BC Officer | no | no | Small | CONFIRMED |
| F14 | NAP audit and NAP port management | Admin, Dispatch (page); any staff (API) | no | **read + write + delete** | Large | CONFIRMED |
| F15 | Tools & technician declarations | Admin, Warehouse; Technicians | no | no | Medium | CONFIRMED |
| F16 | Technician portal (daily JOs, SAR) | Technicians | read | read | Large | CONFIRMED |
| F17 | Service Acceptance Report (SAR) + PDF | Technicians; staff download | no | no | Medium | CONFIRMED |
| F18 | Dashboard (charts + exports) | Admin, Warehouse, Dispatch, BC Officer, Viewer | read (surveys) | no | Very large | CONFIRMED |
| F19 | Reports (Excel) and inventory summary | Admin, Warehouse, Dispatch, Viewer (intended) | read (full nap) | no | Very large | CONFIRMED |
| F20 | Subscribers (local) | Dispatch (via JO edit) | read (search) | no | Small | CONFIRMED |

---

## F1. Staff authentication & profile

- **Pages:** `Auth/Login.tsx` (entry page), `Auth/ForgotPassword.tsx`, `Auth/ResetPassword.tsx`, `Auth/ConfirmPassword.tsx`, `Auth/VerifyEmail.tsx`, `Profile/Edit.tsx` + partials. `Auth/Register.tsx` exists but its routes are disabled.
- **Endpoints:** `/login`, `/logout`, `/forgot-password`, `/reset-password`, `/password`, `/profile`.
- **Tables:** `users`, `password_reset_tokens`.
- **Roles:** guest / any staff.
- **Limitations:** Self-delete allowed; email verification is a no-op; login redirect sends every user with a partner to Monitoring. See [AUTH-PERMISSIONS §2](AUTH-PERMISSIONS.md#2-login-logout-session). CONFIRMED.

## F2. User administration

- **Pages:** `Warehouse/Users/Index.tsx`, `UserModal.tsx`.
- **Endpoints:** `GET/POST/PUT /manage/users`, `GET /manage/crm-users`.
- **Tables:** `users`, `partners`; CRM `users` (read).
- **Roles:** Admin.
- **Limitations:** `partner_id` mandatory for every user (`UserController.php:53`). `crm_user_id` is free integer, not checked against CRM. No delete endpoint. No audit of role changes. CONFIRMED.

## F3. Partners, technicians, teams

- **Pages:** `Warehouse/Partners/Index.tsx`, `Warehouse/Technicians/Index.tsx`, `Warehouse/Teams/Index.tsx`, `Teams/TechnicianSelector.tsx`.
- **Endpoints:** `/manage/partners`, `/manage/technicians`, `/manage/teams`, `/api/partners*`.
- **Tables:** `partners`, `technicians`, `teams`, `team_members`; CRM `partners` (list + `exists` validation).
- **Roles:** Admin, Dispatch.
- **Limitations:** Partner must map to an existing CRM partner (`PartnerController.php:33`), but the mapping is not unique. Technician password = username. No delete endpoints (`destroy` methods empty). CONFIRMED.

## F4. Inventory master data

- **Pages:** `Warehouse/Units`, `Categories`, `Locations`, `Materials`, `Serials`, `Reels` (each `Index.tsx`). Serials and Reels export to Excel in the browser (ExcelJS).
- **Endpoints:** `/manage/units|categories|locations|materials` (GET/POST/PUT), `/manage/serials`, `/manage/reels` (GET), `/api/materials/*`, `/api/serials/{serial}/check`.
- **Tables:** `units`, `categories`, `locations`, `materials`, `allocations`, `serials`, `reels`; CRM `subscribers` (serials page cross-check, `SerialController.php:95-106`).
- **Roles:** Admin, Warehouse. Lookup APIs: staff and technicians.
- **Limitations:** Creating a location or material inserts zero `allocations` rows for every pair (model hooks `Location.php:31`, `Material.php:70`). Material PK is a string `code`. `distinction` is fillable but not in schema (per `docs/system-reference.md`; UNKNOWN). CONFIRMED except noted.

## F5. Deliveries

- **Pages:** `Warehouse/Delivery/Index.tsx`, `CreateDeliveryModal.tsx`.
- **Endpoints:** `GET /transaction/delivery`, `POST /transaction/delivery/data`, `POST /transaction/encode-delivery`, `GET /api/delivery-attachments/view/{filename}`.
- **Tables:** `deliveries`, `delivered_materials`, `delivery_attachments`, `materials`, `serials`, `reels`.
- **Roles:** Admin, Warehouse.
- **Limitations:** New reels are always 2000 m (`DeliveryController.php:195`). All deliveries go to `main` (`:184`). No edit or delete. CONFIRMED.

## F6. Transfers

- **Pages:** `Warehouse/Transfer/Index.tsx`, `CreateTransferModal.tsx`.
- **Endpoints:** `GET /transaction/transfer`, `POST /transaction/transfer/data`, `POST /transaction/encode-transfer`.
- **Tables:** `transfers`, `transferred_materials`, `materials`, `allocations`, `serials`, `reels`.
- **Roles:** Admin, Warehouse.
- **Limitations:** Serials stored as pipe string in `transferred_materials.serials`. Stock check with row locks (`TransferController.php:206-228`). No edit or reversal. CONFIRMED.

## F7. For Dispatch — CRM queue

- **Pages:** `Warehouse/For-Dispatch-CRM/Index.tsx`, `Modals/AssignTeamModal.tsx`.
- **Endpoints:** `GET /transaction/for-dispatch-crm`, `POST …/data`, `POST …/sync`.
- **Tables:** CRM `job_orders`, `clients`, `call_card_tracker`, `users`, `partners`, `subscribers`, `modem_pull_out`, `technical_logs` (read); CRM `job_orders`, `subscribers` (write). Local `subscribers`, `job_orders`, `jo_members`, classification pivots, `jo_dispatched_logs`.
- **Roles:** Admin, Dispatch.
- **What it does:** Lists CRM JOs with `dispatch_status = 'For Dispatch'` by type (For Activation, For Modem Pull Out, For Site Transfer, others). Dispatcher assigns partner/team; Inventory creates or updates its own JO (keyed by `cct_jo_id`) and writes status, dispatch date, remarks classification and CRM partner id back to the CRM row. CONFIRMED (`ForDispatchCrmController.php:27-630`).
- **Limitations:** No server-side validation. CRM data is trusted from the browser. Subscriber matched by name. See [WORKFLOWS W5](WORKFLOWS.md#w5-job-order-intake-from-crm-and-dispatch).

## F8. For Dispatch — PMS queue

- **Pages:** `Warehouse/For-Dispatch-PMS/Index.tsx`, `Modals/PmsJoModal.tsx`, `RemarksRFOSelector.tsx`.
- **Endpoints:** `GET /transaction/for-dispatch-pms`, `POST …/sync`.
- **Tables:** PMS `job_orders`, `service_types` (+ lookups); local `job_orders`, `jo_dispatched_logs`, pivots.
- **Roles:** Admin, Dispatch.
- **Limitations:** No `validate()` call. JO description stored as `PMS — {category}`. CONFIRMED (`ForDispatchPmsController.php:51-169`).

## F9. Dispatched JOs

- **Pages:** `Warehouse/Dispatched/Index.tsx` (1,536 lines), `Modals/OspJoModal.tsx`, `Modals/ViewAttachmentsModal.tsx`; shared `Monitoring/Modals/EditJoModal.tsx` (1,230 lines), `BulkUpdateModal.tsx`.
- **Endpoints:** `/transaction/dispatched`, `…/update-jo`, `/transaction/bulk-update`, `…/delete-jo/{id}`, `…/update-pms`, `…/delete-pms/{id}`, `/transaction/job-orders/osp` (POST/PUT/DELETE), `/api/job-orders/{id}/raw`, `/api/job-orders/export`, `/api/job-orders/bulk-zip`, `/api/attachments/view/{filename}`.
- **Tables:** local `job_orders` and all JO child tables, `usages`; PMS `nap_port_details`, `nap_audits`, `job_orders`; CRM `job_orders`, `call_card_tracker`, `subscribers`, `technical_logs`.
- **Roles:** Admin, Dispatch (export/zip/raw: any staff).
- **What it does:** Central JO state machine (status, dates, team, NAP port, serials, plan, quality evaluation, attachments). Mirrors to CRM and PMS. OSP JOs are created here and **inserted into CRM** with `jo_source = 'Internal'`. CONFIRMED.
- **Limitations:** Partial cross-DB atomicity; attachment name collisions; dead "Modem Pull Outs" branch in delete. See [TECHNICAL-DEBT](TECHNICAL-DEBT.md).

## F10. Monitoring

- **Pages:** `Warehouse/Monitoring/Index.tsx` + sections `ForTomorrowDispatched`, `DailyDispatched`, `PendingAndNotEncodedTables`, `JoHistory`, `TeamSummaries`; modals for edit JO, bulk update, call logs, usage, PMS usage, pull-out.
- **Endpoints:** `/monitoring/*`.
- **Tables:** `jo_dispatched_logs` (sequence columns), `job_orders`, `dispatch_call_logs`; CRM `dispatch_call_logs`, `users`, `job_orders`, `clients`, `subscribers`, `technical_logs`; PMS usage tables.
- **Roles:** Any staff. Partner role scoped in 2 of 4 lists.
- **What it does:** Tomorrow's queue with manual ordering and municipality grouping, today's dispatched list with team points, pending/not-encoded list, JO history, call logging into CRM. Exports dispatch sequence. CONFIRMED.
- **Limitations:** Team point formula duplicated in `WarehouseDashboardController` (per `docs/system-reference.md:441`; INFERRED, not re-verified line by line).

## F11. Usage encoding

- **Pages:** `Warehouse/Usage/Index.tsx`; `Monitoring/Modals/EncodeUsageModal.tsx` (1,126 lines), `EncodePMSUsageModal.tsx`.
- **Endpoints:** `/transaction/usage`, `…/usage/data`, `…/encode-usage`, `DELETE …/usage/{usage}`, `…/encode-usage/pms`.
- **Tables:** `usages`, `used_materials`, `materials`, `allocations`, `serials`, `reels`, `job_orders`; PMS `jo_material_usages`, `material_usages`, `sco_material_usage`, `project_material_quantities`, `sco_material_cost`.
- **Roles:** Admin, Warehouse, Dispatch.
- **Limitations:** No stock-sufficiency check or row locks before decrementing (grep finds none in `UsageController.php`). PMS usage uses `material_id` that is not validated (`UsageController.php:564` vs rules `:528-532`). CONFIRMED.

## F12. Modem pull-out

- **Pages:** `Monitoring/Modals/EncodePullOutModal.tsx`.
- **Endpoints:** `POST /transaction/encode-modem-pull-out`.
- **Tables:** `modem_pull_out`, `serials`, `materials`, `allocations`, `job_orders`; CRM `job_orders.modem_serial_number`.
- **Roles:** Admin, Warehouse, Dispatch.
- **Limitations:** JO must be `Resolved` (`PullOutController.php:44-47`). CRM write not in a transaction. CONFIRMED.

## F13. Terminated subscribers

- **Pages:** `Warehouse/Terminated-Subscriber/Index.tsx`, `Modal/EncodeTerminatedModal.tsx`.
- **Endpoints:** `GET /transaction/terminated-subscriber`, `POST /transaction/encode-terminated-subscriber`.
- **Tables:** `terminated_subscribers`, `serials`, `materials`, `allocations`.
- **Roles:** Admin, BC Officer.
- **Limitations:** No edit/delete. CONFIRMED.

## F14. NAP audit and NAP ports

- **Pages:** `Warehouse/Nap-Audit/Index.tsx`, `Modals/NapAuditModal.tsx`, `EditNapPortsModal.tsx`, `ViewNapAuditModal.tsx`; `Monitoring/Modals/Edit-JO/NapPortSelector.tsx`, `AddNapForm.tsx`.
- **Endpoints:** `GET /transaction/nap-audit`; `/api/nap-ports/*`; `/api/nap-codes`.
- **Tables:** PMS `nap_ports`, `nap_port_details`, `nap_audits`, `job_orders`; local `job_orders`, `jo_dispatched_logs`, `jo_logs_members`, `naps`.
- **Roles:** Page: Admin, Dispatch. API: **any staff**.
- **Limitations:** Bulk audit requires exactly 8 ports (`PmsNapPortController.php:203`). `deployed_ports` dropped on create. Delete endpoint deletes any JO id. CONFIRMED.

## F15. Tools & technician declarations

- **Pages:** `Warehouse/Tools/Index.tsx`, `Tools/DeclarationLogs.tsx`; technician `Technician/Tools/Index.tsx` (727 lines).
- **Endpoints:** `/manage/tools*`, `/manage/tech-declaration-logs/export`, `/manage/tech-declarations/export-summary`, `/manage/tech-attachments/{filename}`, `/technician/declarations*`.
- **Tables:** `tools`, `tech_declarations`, `tech_declared_items`, `tech_declarations_attachments`.
- **Roles:** Admin, Warehouse (staff side); technician guard (owner-scoped).
- **Limitations:** Only feature with e2e tests. Idempotency via cache token (`TechDeclarationController.php:60-65`). CONFIRMED.

## F16. Technician portal

- **Pages:** `Technician/Auth/Login.tsx`, `Technician/MyJobOrders/Index.tsx`, `Technician/Tools/Index.tsx`, `Technician/SAR/Form.tsx`.
- **Endpoints:** `/technician/*`, shared `/api/materials/*`.
- **Tables:** `jo_dispatched_logs`, `job_orders`, `service_acceptance_reports`; PMS JO lookups; CRM contacts.
- **Roles:** technician guard.
- **Limitations:** Today only (`TechDailyJoController.php:16,45`). SAR not owner-scoped. CONFIRMED.

## F17. SAR and PDF

- **Pages:** `Technician/SAR/Form.tsx` (1,312 lines; signature canvas).
- **Endpoints:** `GET/POST /technician/sar/{jo_id}`, `GET /api/job-orders/sar/{joId}/download`, `POST /api/job-orders/sar/bulk-download`.
- **Tables:** `service_acceptance_reports`, `sar_materials`.
- **Roles:** technician (form); any staff (download).
- **Limitations:** `sar_number` generated without lock; unique index will reject a race (INFERRED). Signatures as base64 in DB. CONFIRMED.

## F18. Dashboard

- **Pages:** `Warehouse/Dashboard/Dashboard.tsx`, `Sections/Charts.tsx`, `Sections/RecentActivity.tsx`, 13 chart parts.
- **Endpoints:** `/dashboard`, `/data/dashboard/*` (≈26 routes).
- **Tables:** `job_orders`, `jo_dispatched_logs`, `usages`; CRM `job_orders`, `survey_call_logs`.
- **Roles:** Page: Admin, Warehouse, Dispatch, BC Officer, Viewer. Data: any staff.
- **Limitations:** 1,976-line controller with raw SQL; Excel exports in-request. CONFIRMED.

## F19. Reports

- **Pages:** `Warehouse/Reports/InventorySummary/Index.tsx`; `Components/ReportDownloadModal.tsx` (8 export URLs, lines 55-71).
- **Endpoints:** `/reports/*`.
- **Tables:** most inventory tables; CRM contacts for full-nap report.
- **Roles:** Intended Admin/Warehouse/Dispatch/Viewer; effective any staff (middleware not applied).
- **Limitations:** `memory_limit=2048M`; synchronous; liquidation depends on a template file in `storage/app/templates/`. CONFIRMED.

## F20. Subscribers (local)

- **Pages:** `Monitoring/Modals/Edit-JO/SubscriberSelector.tsx`.
- **Endpoints:** `/api/subscribers/search|add|edit/{id}`, `/api/crm-subscribers/search`.
- **Tables:** `subscribers`; CRM `subscribers` (search).
- **Roles:** Any staff.
- **Limitations:** Local subscribers have no link to CRM subscriber id. Uniqueness on name and account number enforced only in code (`SubscriberController.php:206-217`). CONFIRMED.
