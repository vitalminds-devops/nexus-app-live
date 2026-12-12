# Phase 7 reporting cutover

## What Nexus provides

- **Dashboard** opens Sales, Dispatch and Business Center views according to the user's module permissions. Date ranges are inclusive calendar days in the selected tenant's timezone. Dispatch backlog and open outages are current counts. Sales roles with own scope see only their assigned activity. Business Center collections and outage figures follow Collections and Network read restrictions.
- **Reports** lists available exports from the API and shows the requester's 50 newest jobs for the selected tenant. Date-based exports take up to 366 inclusive days. Stock balances are a current snapshot. Users can download finished workbooks through the authenticated endpoint.
- **Settings → Activation targets** lists the selected year's targets. Sales Support can create a row, and administrators can also change the target count. Month, plan family and job order source identify the row. **Settings → Reference data → Plans** already displays and edits plan points, and the Sales dashboard uses those values.

## Legacy workbook review

The workspace [CRM feature audit](../audit/crm/FEATURES.md#f23-reports), [CRM API inventory](../audit/crm/API-INTEGRATIONS.md#24-targets-points-reports-dashboards), and [Inventory API inventory](../audit/inventory/API-INTEGRATIONS.md#26-reports-reports) identify the report types, source tables, controller locations and some legacy behavior. The audited MyFiNet CRM and MSP-IVS source checkouts, representative workbooks and Inventory liquidation template were unavailable in the workspace. Header order, worksheet names, formulas, formatting, and totals still need workbook samples and business sign-off.

| Area | Difference to review |
|---|---|
| CRM operational exports | Nexus generates an individual worksheet from each selected definition. ADS and PDS share one call-out report and are distinguished by call type. The legacy eight-sheet `all` workbook is deferred. |
| Sales activity and performance | Nexus uses job orders, plans and assigned agents. Compare legacy MTD sales tagging, close deals, and the month-over-month agent comparison against the Nexus close-deal and performance workbooks. Confirm grouping, point totals, treatment of freelance agents, and whether month-over-month comparison is required. |
| Targets and municipality | Nexus targets include every configured source and show Month, Plan family, Source, Target, Activations and Variance. The legacy target report used Converge only. Nexus applies the selected days to actuals and leaves monthly targets whole. Legacy activation-by-municipality and variance-by-plan ignored the selected range. |
| Business Center and collections | Compare call logs, surveys, productivity, payments and daily reconciliations against legacy outputs. Confirm grouping, date basis, rounding, and the workbook layouts used for handoff. |
| Inventory | Nexus offers stock balances and stock movements. The Inventory audit lists inventory summary, dedicated usage/delivery/transfer summaries, defective modems, terminated subscribers, technical-team attendance, full NAP and template-backed liquidation. Confirm which dedicated outputs are required and whether stock movements or balances cover their operational use. |

Sales-agent attendance, NAP-port reports, the `all` workbook, the liquidation template and tenant-specific forecasts remain deferred under the migration plan. CRM `ibas_data` and the Churn dashboard remain pending their separate audit and decision. Phase 6 IBAS audit rows and reconciliations are a separate data source.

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
