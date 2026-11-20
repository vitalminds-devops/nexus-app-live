# 0001: System of record per entity

**Status:** ACCEPTED (one open question, see the end)

## Context

The CRM and Inventory both hold users, partners, teams, customers and job orders. They disagree in places.

- The CRM audit could not see who writes job-order dispatch fields. It guessed Inventory (`docs/audit/crm/WORKFLOWS.md § 2.2`, `docs/audit/crm/MIGRATION-READINESS.md § 11` Q1–Q2).
- The Inventory audit confirms it. Inventory writes CRM `job_orders` directly over PostgreSQL: status, dispatch/completion/activation dates, NAP, serials, Converge JO number, partner. It also inserts OSP job orders into the CRM and deletes CRM job orders (`docs/audit/inventory/MIGRATION-READINESS.md § Appendix A` Q1, Q6; `docs/audit/inventory/WORKFLOWS.md § W6`).
- Inventory copies CRM job orders into its own `job_orders`, keyed by `cct_jo_id` (`docs/audit/inventory/WORKFLOWS.md § W5`).
- Partners: Inventory keeps its own table with its own IDs. Each row must point to an existing CRM partner via `crm_partner_id` (`docs/audit/inventory/MIGRATION-READINESS.md § Appendix A` Q4).
- Users: each app has its own `users`. The only link is the optional, manually picked `users.crm_user_id` (`docs/audit/inventory/AUTH-PERMISSIONS.md § 2.3`). About 35 CRM foreign keys point at CRM `users.id` (`docs/audit/crm/AUTH-PERMISSIONS.md § 2.5`).
- Technicians exist only in Inventory, in a separate `technicians` table (`docs/audit/inventory/DATABASE.md § 2.1`).
- Teams: CRM teams are sales teams. Inventory teams are technician crews. Same name, different meaning (`docs/audit/crm/DATABASE.md § 10`).
- Customers: CRM owns `clients` (prospects) and `subscribers`. Inventory keeps a thin local `subscribers` copy (name, account number) with no CRM id. It matches by lower-cased name or account number and auto-creates (`docs/audit/inventory/DATABASE.md § 8` #4–5).
- The CRM `subscribers` module was excluded from the CRM audit. Its full schema is UNKNOWN (`docs/audit/crm/README.md § Scope exclusions`).
- Cross-database writes are not atomic, so the two copies of a job order may already disagree (`docs/audit/inventory/API-INTEGRATIONS.md § 4.1`).

## Options

1. **One system wins everything.** Simple, but wrong: neither system holds all job-order fields.
2. **Per entity, and per field group for job orders.** Matches how the legacy systems actually split the work.

## Decision

Option 2. When the two systems disagree, this table decides.

| Entity | Wins | Rule |
|---|---|---|
| Users (staff) | **CRM** | CRM `users` is the base. Inventory `users` are merged into it: first by `crm_user_id`, then by normalized email, then by manual review. Inventory-only staff become new Nexus users. See DATA-MAPPING § Duplicate users. |
| Technicians | **Inventory** | No CRM equivalent. Each `technicians` row becomes a Nexus user with role `TECHNICIAN`. |
| Partners | **CRM** | CRM `partners` is the base. Inventory partners are matched through `crm_partner_id`. Inventory rows with a NULL or duplicate `crm_partner_id` go to manual review. How partners become tenants is decided in [0004](0004-tenancy.md). |
| Sales teams, freelance agents | **CRM** | Inventory has none. |
| Technician crews (teams, members) | **Inventory** | CRM has none. |
| Customers | **CRM** | CRM `clients` + `subscribers` are the base. Inventory local subscribers are matched by account number, then by exact name, else imported as flagged duplicates for review. See [0007](0007-customer-identity.md). |
| Job order: sales and customer fields (client, call card, plan at close, source, agent, `jo_source`, `jo_number` of CRM-created JOs, `datetime_of_jo`) | **CRM** | The CRM creates these. |
| Job order: dispatch and execution fields (status, dispatch/completion/activation dates, team, members, NAP code/port, modem and bundle-box serials, Converge JO number, quality evaluation, remarks classifications) | **Inventory** | Inventory is the editor and writes them back to the CRM. Its copy is never older than the CRM copy, except after a failed cross-DB write, where Inventory's local commit happened first (`docs/audit/inventory/API-INTEGRATIONS.md § 4.1`). |
| Job order: plan after install | **Inventory** | Inventory overwrites CRM `call_card_tracker.plan/plan_type` on edit (`docs/audit/inventory/WORKFLOWS.md § W6`). |
| OSP job orders | **Inventory** | Inventory creates them (`docs/audit/inventory/WORKFLOWS.md § W9`). |
| Job order history | **Inventory** | `jo_dispatched_logs` is the only history in either system (`docs/audit/inventory/DATABASE.md § 6`). The CRM keeps none (`docs/audit/crm/DATABASE.md § 6`). |
| Dispatch call logs | **CRM** | The CRM table is the store. Inventory keeps only a pointer row (`docs/audit/inventory/DATABASE.md § 2.2`). |
| Modem pull-out | **Merge** | CRM row (visit record) + Inventory row (serial movement), joined on the job order. |

Every disagreement found during import is written to a reconciliation report. Nothing is silently dropped.

## Consequences

- The import must load both job-order copies and join them on Inventory `cct_jo_id` = CRM `job_orders.id`. `cct_jo_id` was never validated (`docs/audit/inventory/TECHNICAL-DEBT.md § P1-9`), so join failures and duplicates are expected and go to the report.
- After cutover there is one job order and one writer (Nexus). The direct DB writes, the API-key endpoint and the trigger are all retired.
- Users who exist only in Inventory, and Inventory partners with no CRM mapping, need a human decision before import.

## Open question

- Q0001-1: The CRM `subscribers` schema is UNKNOWN because the module was excluded from the audit. Before Phase 2 import, someone must provide its DDL (or extend the CRM audit to it).
