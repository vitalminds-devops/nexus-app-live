# 0011: Teams and workforce

**Status:** PROPOSED (freelance agents need a decision)

## Context

**CRM `teams` are sales teams.**
- A team is auto-created as "Team &lt;first_name&gt;" when a full-time Sales Agent is created (`docs/audit/crm/AUTH-PERMISSIONS.md § 2.5`).
- Sales users carry `employment_type`, `step` (TL / Step 1–3), `team_id` and `destinations` (BC office) (`docs/audit/crm/DATABASE.md § 2.1`).
- Team and freelance-agent writes have no role check (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D10).

**CRM freelance agents.**
- Kept in `freelance_agents` and cannot log in. A second representation exists as `users` with `employment_type='Freelance Agent'` (`docs/audit/crm/AUTH-PERMISSIONS.md § 2.5`).
- Reports match them to users by a "LAST, FIRST" string (`docs/audit/crm/FEATURES.md § F23`).

**Inventory `teams` are technician crews.**
- A crew has a leader, a driver, members, a partner, an area and a stock location (`docs/audit/inventory/DATABASE.md § 2.1`).
- Crew membership per JO and per dispatch day is copied into `jo_members` and `jo_logs_members` (`docs/audit/inventory/DATABASE.md § 2.2`).

**The overlap.** Same word, different meaning (`docs/audit/crm/DATABASE.md § 10`).

## Decision (proposed)

- **`sales_teams`** (Phase 2). Sales users get `sales_team_id`, `employment_type`, `sales_step`, `office` as nullable columns on `users`. These are workforce attributes, not separate identities.
- **`crews`** (Phase 3): `tenant_id`, `partner_id`, `name`, `area`, `stock_location_id`, `leader_id`, `driver_id`, `status`. Plus **`crew_members`**. Leader, driver and members are `TECHNICIAN` users.
- **Per-dispatch crew snapshot.** When a JO is dispatched, the crew at that moment is copied into the dispatch record (`job_order_dispatches` + `job_order_dispatch_members`). Later crew changes do not rewrite history. This matches the legacy `jo_logs_members` behaviour.
- **Freelance agents:** see Q0011-1. Until answered, they are imported as rows of `external_agents` (`tenant_id`, name, step, `sales_team_id`, status). They have no login. Leads reference them by id, never by name string.
- **Auto-created teams.** Nexus does not create a sales team when an agent is created. An admin creates teams explicitly.

## Consequences

- The name collision ends. Reports join on ids.
- Auto-created "Team &lt;first_name&gt;" rows from the CRM are imported as they are. Cleanup is a business task.

## Question for you

- **Q0011-1:** Should freelance agents get Nexus logins (as `SALES_AGENT` users), or stay non-login records attached to leads? Proposed: stay non-login (`external_agents`). Those who already have CRM logins stay users.
