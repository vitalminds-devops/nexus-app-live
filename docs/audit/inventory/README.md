# System Audit — Inventory (MSP-IVS)

| | |
|---|---|
| Repository | `msp-inventory-laravel-react` (local path `C:\xampp\htdocs\msp-inventory-laravel-react`) |
| Revision audited | `50470b0243b87979ac5992d6006fefb0d277eabb`, branch `main`, last commit 2026-11-18 14:42:45 +0800 ("feat(declarations): add category to technician tool declarations") |
| Audit date | 2026-11-20 |
| Audit type | Read-only static review of source, migrations and config. The app was not run. No database was queried. No files outside `docs/system-audit/` were changed |
| Purpose | Input for consolidating CRM, Inventory and Verifi into one platform. Structure matches the existing CRM audit |

## Scope exclusions

None.

## Finding labels

| Label | Meaning |
|---|---|
| **CONFIRMED** | Seen directly in source, schema or config. Always has a `file:line` reference |
| **INFERRED** | Reasoned from code paths or naming. Not verified at runtime |
| **UNKNOWN** | Cannot be determined from this repo (live DB state, other apps, hosting) |

## Executive summary

**Stack.** Laravel 10 (PHP ≥ 8.1) monolith with Inertia + React 18 + TypeScript + Tailwind. Session auth with two guards (staff, technicians). No separate API. CONFIRMED ([SYSTEM-OVERVIEW](SYSTEM-OVERVIEW.md)).

**Deployment shape.** One PHP app on XAMPP/Windows (INFERRED). No Docker, CI, scheduler or queue workers. It connects to **three databases**: its own MySQL, the PMS MySQL, and the **CRM PostgreSQL**. CONFIRMED (`config/database.php:46-99`).

**What the business uses it for** (from `PRODUCT.md` and code):

- **Warehouse inventory:** materials, serials (modems), fibre reels, locations; deliveries, transfers, adjustments, inventory summary.
- **Job-order dispatch:** pull CRM and PMS job orders "For Dispatch", assign partner teams, track daily dispatch order, statuses and history.
- **Installation execution:** activation/repair details (NAP port, modem serials, Converge JO number, quality evaluation), attachments, usage encoding that deducts stock.
- **Returns:** modem pull-outs and terminated-subscriber recoveries.
- **NAP audit:** 8-port audits written into PMS.
- **Field technicians:** phone portal for daily JOs, digital Service Acceptance Report with signatures, tool declarations.
- **Reporting:** operational dashboard and eight Excel reports.

**Coupling.**

- **CRM:** Inventory reads ~10 CRM tables and **writes CRM data directly** — JO status, dispatch/completion/activation dates, serials, partner; inserts OSP JOs and call logs; updates plans, schedules and subscriber addresses; and **deletes CRM job orders**. There is no HTTP integration, no API key and no SSO. Partner and user identities are mapped by `crm_partner_id` and `crm_user_id`. CONFIRMED. The CRM also reads Inventory's MySQL (per the CRM audit); this repo cannot show which tables. UNKNOWN.
- **Verifi:** no reference at all. CONFIRMED.

## Documentation index

| File | Contents |
|---|---|
| [SYSTEM-OVERVIEW.md](SYSTEM-OVERVIEW.md) | Stack, architecture, layout, entry points & menu, config, deployment, jobs, tests, existing docs |
| [FEATURES.md](FEATURES.md) | 20 features (F1–F20) with pages, endpoints, tables, roles, limitations |
| [DATABASE.md](DATABASE.md) | Connections, table inventory, ER diagram, enums, identifiers, audit columns, data quality, overlap |
| [API-INTEGRATIONS.md](API-INTEGRATIONS.md) | Conventions, full endpoint catalogue, examples, CRM/PMS integrations, files, cross-app dependencies |
| [AUTH-PERMISSIONS.md](AUTH-PERMISSIONS.md) | Login/session, roles, role × module matrix, unprotected write endpoints, SSO, API keys, risks |
| [WORKFLOWS.md](WORKFLOWS.md) | W1–W11 end-to-end workflows with status transitions and UI-only controls |
| [DEPENDENCIES.md](DEPENDENCIES.md) | Packages, versions, overlaps, infrastructure, unused items |
| [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md) | P1 security/integrity, P2 defects, P3 maintainability, dead code |
| [MIGRATION-READINESS.md](MIGRATION-READINESS.md) | Readiness, overlaps, identity, common entities, risks, migration order, open questions, **Appendix A: answers to CRM-audit questions** |

## Key findings

1. **Inventory is a second writer of CRM job orders.** It updates CRM `job_orders.dispatch_status`, `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation` and ~10 other columns directly over PostgreSQL. CONFIRMED — `app/Http/Controllers/JobOrderController.php:756-775`, `ForDispatchCrmController.php:580-591`.
2. **Inventory inserts and deletes CRM job orders.** OSP JOs are inserted into CRM; deleting a JO in Inventory deletes the CRM row. CONFIRMED — `JobOrderController.php:1431-1443,1203-1205,1769`.
3. **No API, API key or SSO between Inventory and CRM.** No HTTP client code exists. CONFIRMED — grep of `app/`, `routes/`, `config/`.
4. **Partner IDs are not shared.** Inventory has its own `partners.id`; the CRM id lives in `partners.crm_partner_id` and is translated on every CRM write. CONFIRMED — `2026_09_18_112854_add_crm_partner_id_to_partners_table.php:15`, `ForDispatchCrmController.php:590`.
5. **`cct_jo_id` is not validated.** It is taken from browser-posted CRM data and used as the upsert key. CONFIRMED — `ForDispatchCrmController.php:271,295,321`.
6. **Cross-database writes are not atomic.** Some CRM/PMS writes run outside any transaction on that connection. CONFIRMED — `JobOrderController.php:394,756`; `PullOutController.php:29,174`.
7. **Role checks are missing on PMS-writing and JO-deleting endpoints, and the reports role check never applies.** CONFIRMED — `routes/web.php:223,298-305`.
8. **The schema is not in the repo.** Core tables have no create-migration. CONFIRMED — `database/migrations/`.
9. **Inventory also writes the PMS DB** (JOs, NAP ports/audits, material usage), and PMS stores Inventory JO ids. CONFIRMED — `PmsNapPortController.php:320-339`, `JobOrderController.php:542`.
10. **Verifi is not referenced anywhere.** CONFIRMED.
11. **Test coverage is minimal** — one Playwright spec for technician declarations. CONFIRMED — `tests/e2e/declarations.spec.ts`.

## High-risk integration concerns

| # | Concern | Evidence | Label |
|---|---|---|---|
| 1 | Two systems write the same CRM JO fields; last write wins | `JobOrderController.php:756-775` | CONFIRMED (code) / INFERRED (race) |
| 2 | Inventory can delete CRM JOs and null CRM `technical_logs.job_order_id` | `JobOrderController.php:1197-1205,1769` | CONFIRMED |
| 3 | CRM schema or status vocabulary changes break Inventory writes | `ForDispatchCrmController.php:286-293,562-569` | CONFIRMED |
| 4 | Partial failures leave CRM, PMS and Inventory out of sync | `ForDispatchCrmController.php:610-611`; `JobOrderController.php:756` | CONFIRMED (code) / INFERRED (effect) |
| 5 | Unvalidated `cct_jo_id` can link a local JO to the wrong CRM JO | `ForDispatchCrmController.php:295,321` | CONFIRMED |
| 6 | Partner id translation fails when `crm_partner_id` is null (writes NULL or errors) | `ForDispatchCrmController.php:590`; `JobOrderController.php:774` | CONFIRMED (code) / INFERRED (effect) |
| 7 | CRM reads Inventory MySQL; unknown which tables | — | UNKNOWN |
| 8 | Subscribers duplicated between apps without a shared key | `ForDispatchCrmController.php:301-318` | CONFIRMED |
| 9 | PMS depends on Inventory JO ids (`nap_audits.ims_job_order_id`) | `JobOrderController.php:542` | CONFIRMED |
| 10 | Any staff account can write PMS NAP data via unprotected `/api/nap-ports/*` | `routes/web.php:298-305` | CONFIRMED |

## Open questions (summary)

The top items (full list in [MIGRATION-READINESS § Unresolved questions](MIGRATION-READINESS.md#11-unresolved-architecture-questions)):

1. Which Inventory tables/columns does the CRM read? (UNKNOWN)
2. Which system is master for each JO field? (UNKNOWN)
3. Does the production CRM DB user have write/delete rights? (UNKNOWN)
4. What is Verifi, and does it reach Inventory data through CRM or PMS? (UNKNOWN)
5. Should Inventory keep the right to delete CRM JOs? (UNKNOWN)
6. Should scope exclusions apply to this audit? (Written as "None"; confirm.)

## Audit gaps

- **Large files mapped, not read line by line:** `JobOrderController.php` (2,579 lines; read fully for CRM/PMS write paths, validation and delete; export section 2274+ skimmed), `WarehouseDashboardController.php` (1,976; mapped by route and table; CRM queries checked), `ReportController.php` (1,891; mapped by route, table and template), `MonitoringController.php` (1,118; CRM reads and partner scoping checked; point formula not re-verified), `UsageController.php` (stock movement lines located by grep). Large React pages (`Dispatched/Index.tsx`, `EditJoModal.tsx`, `SAR/Form.tsx`) were mapped by route usage, not reviewed.
- **No live database access.** Column lists for core tables come from models and queries. Row counts and orphan tables are from the untracked `docs/system-reference.md` and are UNKNOWN.
- **Nothing was executed.** Test results, build success, and runtime behaviour are not verified.
- **CRM, PMS and Verifi code were not available.** Anything about how those apps use Inventory data is UNKNOWN.
- **Production config is not in repo** (hosting, versions, credentials, cron).
- The 6 pipe-data artisan commands were identified by name and signature only.
