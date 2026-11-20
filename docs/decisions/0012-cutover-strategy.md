# 0012: Cutover strategy

**Status:** PROPOSED

## Context

- **Two writers.** The CRM and Inventory write the same CRM job-order rows today (`docs/audit/inventory/MIGRATION-READINESS.md § 8` B2). Inventory also inserts and deletes CRM rows (`docs/audit/inventory/TECHNICAL-DEBT.md § P1-1`).
- **Coupling.** The CRM reads Inventory's MySQL directly. The tables it reads are listed in `docs/audit/crm/API-INTEGRATIONS.md § 4.1`, which answers `docs/audit/inventory/MIGRATION-READINESS.md § 11` Q1.
- **One lifecycle.** The sales pipeline and dispatch are one job-order lifecycle ([0002](0002-job-order-lifecycle.md)).

If Nexus went live for sales while dispatch stayed in Inventory, Nexus would need to keep feeding the CRM tables that Inventory reads and writes. That would mean a third writer of the same rows.

## Options

1. **Module by module, live.** Each phase goes live as soon as it is built. Needs temporary two-way sync between Nexus and the legacy DBs for job orders. That is the same fragile coupling the audits warn about.
2. **One cutover for the job-order core.** Phase 1 import runs as repeated rehearsals against copies of production, not live. Sales (Phase 2) and dispatch/field (Phase 3) go live together, in one weekend, after a legacy freeze. Warehouse and the other later modules then go live one at a time, because they hang off job orders but are not shared with the other legacy app.
3. **Big bang.** Everything at once. Longest time before any value, highest risk on the day.

## Decision (proposed)

Option 2.

- **Phase 1 and 2:** import scripts run nightly into a staging Nexus from production snapshots. Reconciliation reports are reviewed every run.
- **Cutover A (end of Phase 3):** freeze both legacy apps (read-only). Run the final import. Switch users to Nexus for identity, job orders, sales and dispatch. Revoke Inventory's CRM DB credentials the same day.
- **Later phases:** each module is imported and switched separately. The legacy screens for that module are turned off.
- **Rollback window for Cutover A:** legacy apps stay read-only, not deleted, for 30 days.

## Consequences

- Nobody uses Nexus in production until Phase 3 is done.
- Warehouse (Phase 4) depends on job orders. Between Cutover A and the warehouse go-live, usage encoding must stay possible. Either Phase 4 ships together with Cutover A, or Inventory keeps running for warehouse work, reading job orders from Nexus. Q0012-2.

## Questions for you

- **Q0012-1:** Is a single weekend freeze of both legacy apps acceptable to the business?
- **Q0012-2:** Should the warehouse module (Phase 4) go live together with Cutover A, so the legacy Inventory app can be switched off in one step? Proposed: yes, if the schedule allows.
