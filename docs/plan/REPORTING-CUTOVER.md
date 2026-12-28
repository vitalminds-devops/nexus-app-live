# Phase 7 reporting cutover

## What Nexus provides

- **Dashboard** opens Sales, Dispatch and Business Center views according to the user's module permissions. Date ranges are inclusive calendar days in the selected tenant's timezone. Dispatch backlog and open outages are current counts. Sales roles with own scope see only their assigned activity. Business Center collections and outage figures follow Collections and Network read restrictions.
- **Reports** lists available exports from the API and shows the requester's 50 newest jobs for the selected tenant. Date-based exports take up to 366 inclusive days. Stock balances and the inventory summary are current snapshots. Users can download finished workbooks through the authenticated endpoint.
- **Settings → Activation targets** lists the selected year's targets. Sales Support can create a row, and administrators can also change the target count. Month, plan family and job order source identify the row. **Settings → Reference data → Plans** already displays and edits plan points, and the Sales dashboard uses those values.

## Legacy workbook review

The workspace [CRM feature audit](../audit/crm/FEATURES.md#f23-reports), [CRM API inventory](../audit/crm/API-INTEGRATIONS.md#24-targets-points-reports-dashboards), and [Inventory API inventory](../audit/inventory/API-INTEGRATIONS.md#26-reports-reports) identify the report types, source tables, controller locations and some legacy behavior. The audited MyFiNet CRM and MSP-IVS source checkouts, representative workbooks and Inventory liquidation template were unavailable in the workspace. Header order, worksheet names, formulas, formatting, and totals still need workbook samples and business sign-off.

| Area | Difference to review |
|---|---|
| CRM operational exports | Nexus generates an individual worksheet from each selected definition. ADS and PDS share one call-out report and are distinguished by call type. The legacy eight-sheet `all` workbook is deferred. |
| Sales activity and performance | Nexus uses job orders, plans and assigned agents. Compare legacy MTD sales tagging, close deals, and the month-over-month agent comparison against the Nexus close-deal and performance workbooks. Confirm grouping, point totals, treatment of freelance agents, and whether month-over-month comparison is required. |
| Targets and municipality | Nexus targets include every configured source and show Month, Plan family, Source, Target, Activations and Variance. The legacy target report used Converge only. Nexus applies the selected days to actuals and leaves monthly targets whole. Legacy activation-by-municipality and variance-by-plan ignored the selected range. |
| Business Center and collections | Compare call logs, surveys, productivity, payments and daily reconciliations against legacy outputs. Confirm grouping, date basis, rounding, and the workbook layouts used for handoff. |
| Inventory | Nexus offers stock balances, stock movements, an inventory summary (the same figures as the screen), a tool declaration log and a declaration summary with one row per tool. The Inventory audit lists dedicated usage/delivery/transfer summaries, defective modems, terminated subscribers, technical-team attendance, full NAP and template-backed liquidation. Confirm which dedicated outputs are required and whether stock movements or balances cover their operational use. |

Sales-agent attendance, NAP-port reports, the `all` workbook, the liquidation template and tenant-specific forecasts remain deferred under the migration plan. The audits give no columns for the attendance, liquidation and `all` reports; [LEGACY-REPORT-SPECS](LEGACY-REPORT-SPECS.md) holds the questions for the owner. CRM `ibas_data` and the Churn dashboard remain pending their separate audit and decision. Phase 6 IBAS audit rows and reconciliations are a separate data source.

## Activation target import review

[CRM database audit §2.8](../audit/crm/DATABASE.md) records one row per month and year with a column per product/source. [The Nexus catalogue](../../apps/api/seed-data/sales-catalog.json) contains FiberX, Bida and SME. Use the following candidates for reconciliation against a legacy snapshot and the tenant's actual catalogue.

| Legacy component | Candidate Nexus plan family | Candidate job order source |
|---|---|---|
| `fiberx_internal_target` | FiberX | `INTERNAL` |
| `fiberx_converge_target` | FiberX | `CONVERGE` |
| `bida_internal_target` | Bida | `INTERNAL` |
| `bida_converge_target` | Bida | `CONVERGE` |
| `sme_target` | SME | Pending business decision. The source cannot be inferred from the column. |

- Confirm the authoritative target store with the business and inspect the legacy snapshot. The audit describes `activation_targets_settings` as unrouted and lacking DDL. Confirm month/year encoding, zero versus blank values, invalid figures, and catalogue aliases. The audit shows no separate External client target column.
- Define how the one-to-many expansion is tracked in the legacy crosswalk. Its unique key permits one Nexus ID per legacy table/ID. Each expanded row needs a traceable source row and source column. Confirm actor mappings and reconcile counts and totals by tenant, month, product and source during staging rehearsal.
- Obtain representative legacy workbooks and reconcile agreed output against a tenant staging snapshot from the completed Phase 3–6 data feeds. Sign off on date boundaries, layout differences, role access, and the list of deferred reports before opening Phase 7 for operational use.

## Launch acceptance record

Status is **pending business confirmation and staging comparison**. The automated suites and clean synthetic Compose rehearsal verify the software against known fixtures. Fill in the launch choices from the launch tenant's configuration and staging activity.

| Decision to record | Staging evidence to attach | Status |
| --- | --- | --- |
| Day-one dashboards and individual report IDs, with a business owner for each | Named Sales, Dispatch, Business Center, Finance or Inventory representative confirms the pages and exports their team will use. | Pending selection |
| Roles and tenant restrictions for each selected item | Sign in with representative staff accounts. Record permitted dashboard tabs, own-assignment figures, visibility of Collections and Network figures, enabled exports and requester-only downloads. Check an empty staging range as well as populated activity. | Pending role review |
| Plan points and activation targets | Owner-approved catalogue and target list by month, plan family and job order source, with missing versus zero values explicit. Record fresh Settings and Sales dashboard readback. Confirm whether updated plan points should recalculate earlier activations and whether a partial period compares actuals with the full monthly target. | Pending values and rules |
| Workbook layout and calculations | For each representative export, pair the staging XLSX and a redacted legacy or business-approved expected workbook from the same activity and dates. Record file references, sheet names and order, column names and order, formulas or grouping, event/date basis and timezone, rounding, totals and variance. Document any accepted layout or calculation difference. | Pending samples and sign-off |
| Deferred report requirements | Confirm which deferred outputs are essential for launch and record the owner, impact and disposition of each. Treat any required additional report as a separate scope decision. | Pending business review |

For each item, record the staging tenant and date, decision owner, agreed result and evidence link. Keep the record open when confirmation or comparable evidence is missing.

## Post-remediation regression verification

On 13 December 2026, the Reporting audit used `origin/main` at `ef08893110a3eb00b3d2d1891c121f6694baae79`, after the six remediation merges. The branch `chore/phase-7-regression-verification` adds a database-backed stale-claim test and standard CI checks for the production build and Reporting smoke script syntax. The Reporting implementation verdict remains **Complete** for the documented clean-tenant scope. [Independent re-audit](../../PHASE-RE-AUDIT.md#phase-7--reporting) · [Phase 7 implementation plan](../superpowers/plans/2026-12-12-phase-7-reporting.md)

- (28 December 2026: 18 types, with the three added in PR 2 covered by the same fixtures.) The API suite downloads and opens all 15 Excel types against independently specified two-tenant fixtures. It compares worksheet names, ordered headers, row counts, typed values, money formatting and totals, including Manila day boundaries, Dispatch business dates, and the range-independent stock snapshot. It checks own-agent content for the three applicable exports, and requester and tenant isolation on downloads. [Workbook fixtures](../../apps/api/test/report-workbook-fixture.ts) · [Reporting API tests](../../apps/api/test/reports.e2e-spec.ts)
- Sales, Dispatch and Business Center dashboard totals are read from persisted activity, including saved plan points, target counts and net collections. API and browser checks cover Sales Support creation, administrator edits and agent restrictions. [Reporting API tests](../../apps/api/test/reports.e2e-spec.ts) · [Reporting browser tests](../../apps/web/e2e/reporting.spec.ts)
- Worker checks exercise the actual PostgreSQL recovery of an abandoned claim while a fresh claim stays active, and protect against publication by a superseded claim. Injected write and transaction failures leave a persisted `FAILED` state with HTTP 409 on download, remove unpublished objects and metadata, and preserve previously committed bytes. The lost-acknowledgement case waits for the publication transaction and reads the committed workbook. [Reporting API tests](../../apps/api/test/reports.e2e-spec.ts) · [Reporting worker](../../apps/api/src/reports/reports.worker.ts)

The source review traced the remediation changes through the guarded report routes, payment and stock data, and private file publication and downloads. The shared `FilesService` change gives KYC lookups a transaction client. Reporting still uses the shared transactional file write, unpublished-object cleanup and owner-scoped download functions. The API suite uses in-memory private storage and Chromium uses local private storage. [Reports service](../../apps/api/src/reports/reports.service.ts) · [Shared file service](../../apps/api/src/files/files.service.ts)

Local checks ran on Windows with Node 26.13.1, pnpm 12.15.0 and a disposable loopback PostgreSQL 19 instance. Unit totals come from a clean checkout with the verification changes applied. The workspace run also discovered eight pre-existing compiled copies of shared tests under `dist`.

| Command | Local result |
| --- | --- |
| `pnpm.cmd install --frozen-lockfile` | Passed. |
| `pnpm.cmd --filter @nexus/shared build` and `pnpm.cmd --filter @nexus/api db:generate` | Both passed. |
| `pnpm.cmd lint` and `pnpm.cmd typecheck` | Both passed. Lint reported 31 existing warnings. |
| `pnpm.cmd test` | 69 tests passed in the clean checkout, 8 shared and 61 API. |
| `pnpm.cmd test:e2e` | 222 tests passed across 12 files. All 19 migrations applied to the disposable database. |
| `pnpm.cmd --filter @nexus/api test:e2e test/reports.e2e-spec.ts` | All 14 Reporting cases passed on a separate disposable database. Increasing the stale threshold to 60 minutes in a temporary copy made the new test fail because the abandoned job stayed `RUNNING`. Restoring the audited worker let the same case publish the workbook. |
| `pnpm.cmd build` | Passed for shared, API and web with `NEXT_PUBLIC_API_URL=http://localhost:3000`. |
| `pnpm.cmd --filter @nexus/web exec playwright install chromium` | Passed. |
| `pnpm.cmd test:browser` | 124 Chromium tests passed, including all four Reporting cases. |
| `node --check` for `.github/scripts/*smoke.mjs` | All eight scripts passed syntax checking. The workflow parsed with all seven rehearsal entries and all standard suites. |
| `git diff --check origin/main...HEAD` | Passed. |

Docker was unavailable on the local Windows host. The hosted main run passed its standard check job. PR #20 ran all seven Compose rehearsals successfully on merge checkout `80f8baec1772699396d88875b3eabebccf9b4c3f`, whose tree matches the audited main revision. The Reporting job used PostgreSQL and private MinIO to verify persisted dashboard totals, three generated XLSX downloads, typed cell readback and anonymous object access refusal. That run covers the audited source and existing smoke assertions. The added verification checks were run locally. [Main CI run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48997867843) · [Seven Compose rehearsals](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48997167982) · [Reporting rehearsal log](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48997167982/job/150705017532)

Operational acceptance remains open under the launch record above. Use the launch tenant's timezone, roles and private storage to confirm dashboard totals and compare representative exports with business-approved expectations. Confirm plan points and target values, and record the disposition of deferred reports. Legacy workbook parity and historical target import still require samples and the agreed source and crosswalk. The fault-injection checks cover rollback and uncertain commit outcomes. Process death before cleanup or a storage deletion failure can still leave unpublished private objects. [File storage ADR](../decisions/0006-file-storage.md)
