# Legacy report column specifications

**As of 28 December 2026. Owner sign-off: PENDING.**

Three legacy Excel reports are deferred. This page records what the frozen audits say about each one. A report is built only when every column is CONFIRMED by an audit line or supplied by the owner, and the module, date basis and grouping are stated. No column below is taken from memory, from another Nexus report or from the web screens.

| Report | Verdict | Owner sign-off |
| --- | --- | --- |
| Sales-agent attendance (CRM) | NOT BUILT, open question | PENDING |
| Liquidation (Inventory) | NOT BUILT, open question | PENDING |
| Combined workbook (CRM `all`) | NOT BUILT, open question | PENDING |

## Sales-agent attendance (CRM `sales_agent_attendance`)

| Item | Evidence | Status |
| --- | --- | --- |
| It exists as an `exportType` with a start and end date | [crm/FEATURES.md:200, 206](../audit/crm/FEATURES.md#f23-reports) | CONFIRMED |
| Roles: Administrator, SAd, OMD | crm/FEATURES.md:206 | CONFIRMED |
| Source tables | crm/FEATURES.md:206 lists eight tables for a group of six reports, not for this one | UNKNOWN |
| Columns | None listed | UNKNOWN |
| What "attendance" means, date basis, grouping | None listed | UNKNOWN |
| Still in use | [crm/TECHNICAL-DEBT.md:65](../audit/crm/TECHNICAL-DEBT.md) lists the `SalesAgentAttendanceReport` component as unused frontend code | UNKNOWN |

**Question for the owner:** Is this report still used? If so, please supply a redacted sample. What does one row stand for (an agent, an agent per day), what counts as attendance, and which records does it come from?

## Liquidation (Inventory `liquidation-new`)

| Item | Evidence | Status |
| --- | --- | --- |
| It exists as an export | [inventory/API-INTEGRATIONS.md:148](../audit/inventory/API-INTEGRATIONS.md#26-reports-reports) | CONFIRMED |
| It fills a template, `MANUAL-LIQUIDATION-REPORT-NEW-FORM.xlsx` | inventory/API-INTEGRATIONS.md:272, [inventory/DEPENDENCIES.md:83](../audit/inventory/DEPENDENCIES.md), [inventory/FEATURES.md:185](../audit/inventory/FEATURES.md) | CONFIRMED (path); whether the file is deployed is UNKNOWN |
| The template itself | Not in this repository | UNKNOWN |
| Cells, columns, totals, date basis, grouping | None listed | UNKNOWN |

**Question for the owner:** Please supply the template file and one redacted, filled-in copy. For each filled cell, which record does the value come from?

## Combined workbook (CRM `all`)

| Item | Evidence | Status |
| --- | --- | --- |
| It exists as an `exportType`, Administrator only, with eight operational sheets | crm/FEATURES.md:207 | CONFIRMED |
| Names and order of the eight sheets | None listed | UNKNOWN |
| Columns per sheet | None listed | UNKNOWN |

**Question for the owner:** Which eight sheets, in which order, with which columns? Do the existing separate Nexus reports already cover them, so that a combined file is not needed?

## Built with a Nexus-defined shape

The legacy tool-declaration exports (`/manage/tech-declaration-logs/export` and `/manage/tech-declarations/export-summary`, inventory/FEATURES.md:150) also have no documented layout. The approved design builds them from the audited table columns ([inventory/DATABASE.md:80-82](../audit/inventory/DATABASE.md)):

- **Tool declarations:** created, technician, category, issue date, items (good, defective, missing, returned per tool), number of evidence files, remarks. One row per declaration.
- **Declaration summary:** declarations, good, defective, missing, returned. **One row per tool is the Nexus choice; the legacy grouping is UNKNOWN.**

**Inventory summary** exports the same figures as the Inventory summary screen. The legacy columns are UNKNOWN.

**Question for the owner:** Do the declaration summary per tool and these inventory summary columns fit how Warehouse staff use them?

## Other legacy reports without a column list

Not in scope of this work and not built: Inventory `defective-modem`, `terminated-subscriber`, `technical-team-attendance` and `full-nap` (inventory/API-INTEGRATIONS.md:149-152). Technical-team attendance is a different report from the CRM sales-agent attendance.

The Inventory usage, delivery and transfer summary exports (inventory/API-INTEGRATIONS.md:145-147) are not built either, and the audits list no columns.

**Question for the owner:** Does the Nexus stock movements report cover the usage, delivery and transfer summaries?
