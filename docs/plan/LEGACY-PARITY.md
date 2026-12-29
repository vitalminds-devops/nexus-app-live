# Legacy parity checklist

**As of 28 December 2026.** Compares the two legacy systems Nexus replaces, the CRM (`crm-nextjs`) and the Inventory system (MSP-IVS), with what the Nexus code does today. Use it to plan manual testing and to decide what must exist before launch.

## How this was made, and how far to trust it

- The legacy side comes from the frozen audits in [`docs/audit/crm`](../audit/crm/FEATURES.md) and [`docs/audit/inventory`](../audit/inventory/FEATURES.md). Feature ids (F1, F2, …) are theirs.
- The Nexus side comes from reading the API controllers and services, the web screens, the permission matrix in `packages/shared`, the [decisions](../decisions/) and [`PROGRESS-REPORT.md`](PROGRESS-REPORT.md). **Nothing was run.** `BUILT` means the code exists, not that it behaves correctly.
- **Updated 23 December 2026 for PR 1** (transfers history, stock corrections, delivery reversal, Warehouse Overview): those rows describe the branch code, verified by automated tests only. No "Checked by hand" box was ticked for them.
- **Updated 28 December 2026 for PR 3** (duplicate-customer warning): the F1 row describes the branch code, verified by automated tests only.
- **Updated 28 December 2026 for PR 2** (IBAS XLSX, inventory summary and declaration reports): the F14, F15, F19 and F23 rows describe the branch code, verified by automated tests only.
- **Updated 29 December 2026 for PR 5 and PR 6** (restore a written-off serial, 409 on lock conflicts, duplicate-check timer and spacing rule, IBAS XLSX escapes and hash parity): described by the merged code, verified by automated tests only. No "Checked by hand" box was ticked. The hand-run steps are in [PARITY-STAGING-REHEARSAL.md](PARITY-STAGING-REHEARSAL.md).
- **Updated 28 December 2026 for PR 4** (designs and a rehearsal harness): the F18 NAP, F14 NAP, legacy import and opening stock rows. Nothing was built for staff; the harness ran on made-up rows only.
- Five findings were checked a second time by reading the code and are marked **(checked)**: the missing duplicate-customer warning (since built), create-only transfers, bulk-only adjustments, no warehouse dashboard, and the missing stock importer. Everything else is one reader's finding.
- It does not cover Nexus-only modules such as VeriFi, and it does not compare data volumes or reports row by row.

| Status | Meaning |
| --- | --- |
| **BUILT** | The code exists for it. |
| **PARTIAL** | Some of it exists; the note says what is missing. |
| **DEFERRED** | The docs postpone it. |
| **REPLACED** | A decision deliberately changes or removes it; the decision is named. |
| **NOT FOUND** | No trace in the code or the docs. |

The last column is for the tester: tick it when you have exercised the feature by hand in staging.

## CRM

| Legacy feature | Status | Evidence and notes | Checked by hand |
| --- | --- | --- | --- |
| F1 Leads and call cards | BUILT | `leads` API, Sales page. A public prospect intake is new. | [ ] |
| F1 Close deal creates a job order | BUILT | `POST leads/:id/close-deal`. The 08:00–22:00 window is now a tenant setting ([0002](../decisions/0002-job-order-lifecycle.md)); not confirmed in code. | [ ] |
| F1 Duplicate-client check | BUILT | `POST /customers/duplicate-check`, asked by the new-customer and new-prospect forms. It matches normalized name, birthday and mobile within the tenant and warns without blocking ([0007](../decisions/0007-customer-identity.md)). Legacy matched the exact name across all partners. Tests: `customer-duplicates.e2e-spec.ts`, `duplicate-customer.spec.ts`. | [ ] |
| F2 Sales verification | BUILT | `FOR_VERIFICATION` status and queue. One lifecycle replaces the three legacy queues. | [ ] |
| F3 OMD validation | PARTIAL | `FOR_VALIDATION` status and queue remain. The OMD role is gone ([0003](../decisions/0003-roles-and-permissions.md)). | [ ] |
| F4 CX confirmation and job-order creation | BUILT | `FOR_CONFIRMATION` status; transitions in `job-orders/transitions.ts`. | [ ] |
| F5 KYC uploads | BUILT | Private storage, type checked from the bytes, required files enforced by the server ([0006](../decisions/0006-file-storage.md)). | [ ] |
| F6 Job orders and dispatch workspace | BUILT | Job orders, crews, board, SAR, materials, PDF. | [ ] |
| F6 Dispatch call logs | BUILT | Now called contact attempts. | [ ] |
| F7 Sales Client account and order numbers | REPLACED | Entered once at activation ([0007](../decisions/0007-customer-identity.md)). | [ ] |
| F8 Inbound logs, "For JO" opens a job order | BUILT | Business Center; per-tenant log options. | [ ] |
| F9 Outbound ADS/PDS logs | BUILT | The full subscriber status code list awaits question Q0007-1. | [ ] |
| F10 Survey logs | BUILT | Eligibility checked on the server. | [ ] |
| F11 CX logs | BUILT | The plan says all 13 categories; not checked in code. | [ ] |
| F12 Inquiries | BUILT | | [ ] |
| F13 Payment logs | BUILT | Create, edit and delete. | [ ] |
| F14 IBAS audit-trail import | BUILT | CSV or XLSX (first worksheet), all or nothing. Background processing is deferred. | [ ] |
| F15 Daily collection reconciliation | BUILT | Verify, approve and reopen, with sign-off enforced in the API. | [ ] |
| F16 Car Crew ADS/PDS call lists | REPLACED | Plan: replaced by Business center → Outbound plus customer status. That screen exists; a dedicated list was not found. | [ ] |
| F17 Modem pull-out | BUILT | | [ ] |
| F18 NAP registry, map and import | **DEFERRED** | Only the `napCode` and port fields exist on a job order. Designed, not built: [NAP-REGISTRY](NAP-REGISTRY.md). An embedded map needs the owner's approval. | n/a |
| F19 Network outages | BUILT | The legacy free-text "affected NAP" is not kept; area and remarks only. | [ ] |
| F20 Sales dashboard | PARTIAL | Tenant-specific forecasts are deferred. | [ ] |
| F21 Business Center dashboard | BUILT | | [ ] |
| F22 Dispatch monitoring dashboard | BUILT | Reads Nexus data only. | [ ] |
| F23 Excel reports | **PARTIAL** | 18 report types. The combined workbook, liquidation and sales-agent attendance are **not built**: the audits give no columns. Open questions in [LEGACY-REPORT-SPECS](LEGACY-REPORT-SPECS.md). | [ ] |
| F24 Activation targets | BUILT | Editable, unlike the legacy insert-only. | [ ] |
| F25 Plan points | BUILT | Settings → Reference data → Plans. | [ ] |
| F26 User management | BUILT | Create, edit, reset password, deactivate. | [ ] |
| F27 Roles and module permissions | REPLACED | One role-by-module matrix plus narrow-only tenant restrictions ([0003](../decisions/0003-roles-and-permissions.md)). OMD and CX roles are folded into Sales Support, BC Officer and Admin. | [ ] |
| F28 Partners | REPLACED | Tenants ([0004](../decisions/0004-tenancy.md)). Partner rows are not imported. | n/a |
| F29 Teams and freelance agents | BUILT | Freelance agents have no login; teams are no longer auto-created ([0011](../decisions/0011-teams-and-workforce.md)). | [ ] |
| F30 Account and password | BUILT | | [ ] |
| F31 Login and JWT | BUILT | Rate limits and a password policy. | [ ] |
| F31 SSO | REPLACED | Removed ([0005](../decisions/0005-auth.md)). Anything that used the legacy token endpoints needs rework. | n/a |
| F32 Reference data | BUILT | Locations follow PSGC. | [ ] |
| Importing legacy users, customers, job orders and files | **DEFERRED** | No importer exists. Only the customer merge has a design ([CUSTOMER-MERGE-IMPORTER](CUSTOMER-MERGE-IMPORTER.md)) and a no-write rule harness, which has run on synthetic data only. Users, job orders and files have neither. | n/a |

Not in the CRM audit's scope and so not compared: `ibas_data`, churn, the Main Dashboard and Subscribers.

## Inventory

| Legacy feature | Status | Evidence and notes | Checked by hand |
| --- | --- | --- | --- |
| F4 Units, categories, materials, locations | BUILT | Reference-data API; Warehouse → Setup. Material type is serialized, reel or bulk ([0008](../decisions/0008-inventory-stock-model.md)). | [ ] |
| F4 Allocation rows created with a material | REPLACED | Balance rows are created on first movement ([0008](../decisions/0008-inventory-stock-model.md)). | n/a |
| F4 Serials and reels lists with search | BUILT | Excel export from the page is unverified. | [ ] |
| F4 Serial against CRM-subscriber cross-check | PARTIAL | Serials link to the customer and job order while installed; no cross-check report. | [ ] |
| F5 Deliveries (serials, reels, bulk) | BUILT | Limited to warehouse locations. | [ ] |
| F5 Delivery attachments | BUILT | Private, authenticated downloads. | [ ] |
| F5 Delivery edit, delete or reversal | **REPLACED** | A delivery is never edited. A wrongly entered one is undone by a reversal document with a reason, refused with the blocking lines named when stock has moved ([0015](../decisions/0015-stock-corrections.md)). Not exercised by hand in staging. | [ ] |
| Stock adjustments | BUILT | Kinds: count (bulk), serial write-off, serial found, reel set; plus a serial number or MAC fix ([0015](../decisions/0015-stock-corrections.md)). | [ ] |
| F6 Transfers | BUILT | Warehouse → Transfers lists past transfers and opens each one; New transfer lands on its sheet. | [ ] |
| F11 Usage on a job order | BUILT | Locks and stock checks; one live usage per job order. | [ ] |
| F11 Undo usage | BUILT | A reversal with a reason, not a delete. | [ ] |
| F11 Modem swap | BUILT | | [ ] |
| F11 PMS usage tables | DEFERRED | Tied to the deferred NAP and PMS area; no trace in code. | n/a |
| F12 Modem pull-out receipt | BUILT | The job order must be resolved. | [ ] |
| F12 Write-back to the CRM database | REPLACED | One system of record ([0001](../decisions/0001-system-of-record.md)). | n/a |
| F13 Terminated-subscriber recovery | BUILT | Warehouse → Recoveries, and Business center → Recoveries for BC officers (that screen was not opened by the reviewer). | [ ] |
| F15 Tools master | BUILT | | [ ] |
| F15 Technician declarations | BUILT | At least one attachment, 20 MB limit. | [ ] |
| F15 Declaration idempotency token | DEFERRED | Listed as open in the Phase 4 follow-up. | n/a |
| F15 Declaration log and summary exports | BUILT | Two reports. One summary row per tool is the Nexus choice; the legacy grouping is unknown. | [ ] |
| F19 Inventory summary on screen | BUILT | | [ ] |
| F19 Inventory summary as Excel | BUILT | The same figures as the screen. The legacy columns are unknown. | [ ] |
| F19 Stock balances and movements as Excel | BUILT | New reports, not copies of the legacy ones. | [ ] |
| F19 The other legacy operational Excel reports | PARTIAL | Modem pull-outs, job orders and dispatch results exist. The liquidation workbook and combined workbook are not built, see [LEGACY-REPORT-SPECS](LEGACY-REPORT-SPECS.md). | [ ] |
| F18 Warehouse dashboard (charts and team points) | **PARTIAL** | Warehouse → Overview (`GET dashboards/warehouse`) shows tables and counts only. No charts and no team points, deliberately. | [ ] |
| F14 NAP audit and ports | DEFERRED | The registry design is [NAP-REGISTRY](NAP-REGISTRY.md). It does not cover the NAP audit. | n/a |
| F1 to F3 Staff, user admin, partners and technicians | BUILT | [0005](../decisions/0005-auth.md), [0011](../decisions/0011-teams-and-workforce.md). Not checked in depth. | [ ] |
| F7 to F10, F16, F17 Dispatch queues, technician portal, SAR | BUILT | Delivered in Phase 3; only skimmed. The OSP task fields `osp_task_1..11` are deferred. | [ ] |
| F20 Local subscribers | REPLACED | [0007](../decisions/0007-customer-identity.md). | n/a |
| Three stock counters | REPLACED | A movement ledger with balances that cannot go negative ([0008](../decisions/0008-inventory-stock-model.md)). | n/a |
| Legacy roles | PARTIAL | Nexus adds an Inventory Staff role. BC officers have no Warehouse access; they use Business center → Recoveries. | [ ] |
| Opening stock from the legacy system | **DEFERRED** | **(checked)** [`WAREHOUSE-CUTOVER.md`](WAREHOUSE-CUTOVER.md) lists the importer and its real-snapshot rehearsal as pending. The design is [STOCK-OPENING-IMPORTER](STOCK-OPENING-IMPORTER.md); a no-write rule harness exists and has run on synthetic data only. | n/a |

## Legacy defects Nexus does not carry over

Confirmed in code or in a decision unless noted.

- Public file URLs: files are private and served by an authenticated route ([0006](../decisions/0006-file-storage.md)).
- No stock check or locks on usage: now taken under locks with a non-negative check ([0008](../decisions/0008-inventory-stock-model.md)).
- Overwritten attachments: files are stored privately and typed from their bytes.
- Pipe-delimited serial lists: one row per serial.
- Re-encoding a finished job order: blocked.
- Writes to the CRM database from the Inventory system: one system of record ([0001](../decisions/0001-system-of-record.md)).
- Required KYC files and per-role source choices enforced only in the UI: now enforced by the server.
- Daily-collection sign-off order and separation of duties: enforced in the API.
- Auto-created teams per agent: removed ([0011](../decisions/0011-teams-and-workforce.md)).
- Silent 50 and 100 row truncation and the `limit=1000` load: cursor paging.
- Not verified by the reviewers: the technician password equal to the username, and SAR scoping. The plan says both are fixed.

## Gaps that matter for manual testing

1. **No legacy data arrives.** There is no importer for the CRM or for stock, only designs and a harness that writes nothing. The progress report says the first tenant starts clean, while `WAREHOUSE-CUTOVER.md` still lists an opening-balance importer as pending. Testers will key materials, locations and serials by hand or use `apps/api/scripts/seed-warehouse-demo.mjs`.
2. **Deferred by plan:** the NAP registry, map and import; background processing of IBAS files; forecast charts. The combined legacy workbook, liquidation and sales-agent attendance reports wait for the owner's [column specification](LEGACY-REPORT-SPECS.md).
3. **Warehouse screens:** the warehouse dashboard is tables and counts only (no charts, no team points).
4. **CRM behaviour:** the duplicate-client warning needs name, birthday and mobile, so it stays silent when one was not entered, and a Sales Agent cannot open a match that belongs to someone else; the OMD and CX roles are merged, so expect questions about who sees which queue; outages lose the affected-NAP field.
5. **Acceptance:** the staging rehearsal is still the next step, and business sign-off by Dispatch, Finance, Business Center and Inventory is pending ([progress report](PROGRESS-REPORT.md)).

## Decisions needed before launch

- [ ] Launch with a clean database, or load legacy stock? If stock, who builds and rehearses the importer? The open questions are in [STOCK-OPENING-IMPORTER](STOCK-OPENING-IMPORTER.md#open-questions) and [CUSTOMER-MERGE-IMPORTER](CUSTOMER-MERGE-IMPORTER.md#open-questions).
- [ ] Which open items block launch: NAP registry, the three legacy workbooks?
- [ ] NAP map: is a link to an outside map enough, or is a map dependency approved? [NAP-REGISTRY](NAP-REGISTRY.md#map-an-owner-decision)
- [ ] Answer the report questions in [LEGACY-REPORT-SPECS](LEGACY-REPORT-SPECS.md): samples for the three unbuilt reports, and whether one declaration summary row per tool is right.
- [x] Add a transfers list and detail screen? Built.
- [x] Add adjustments for serialized and reel stock, or confirm bulk-only is intended? Built ([0015](../decisions/0015-stock-corrections.md)).
- [x] Implement the duplicate-client warning that [0007](../decisions/0007-customer-identity.md) describes, or amend the decision? Built.
- [ ] Which Warehouse reports must exist on day one?

## Not checked

PMS usage, Excel export from the serials page, the 13 CX categories, the close-deal time window as a tenant setting, the Business center → Recoveries screen, and the e2e tests in `warehouse.e2e-spec.ts`.
