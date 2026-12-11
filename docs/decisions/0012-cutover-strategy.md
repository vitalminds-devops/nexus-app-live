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
- **Warehouse (Phase 4):** launch with Cutover A, as confirmed on 2026-12-11. Rehearse the stock import before the freeze and reconcile the final stock snapshot before opening Nexus for warehouse writes. See the [Warehouse cutover checks](../plan/WAREHOUSE-CUTOVER.md).
- **Phases 5 and later:** each module is imported and switched separately. The legacy screens for that module are turned off.
- **Rollback window for Cutover A:** legacy apps stay read-only, not deleted, for 30 days.

## Consequences

- Nobody uses Nexus in production until Phase 3 is done.
- Warehouse and job orders switch together so staff can encode usage in Nexus when operations resume. Warehouse import and reconciliation are part of the Cutover A readiness decision.

## Questions for you

- **Q0012-1:** Is a single weekend freeze of both legacy apps acceptable to the business?
- **Q0012-2:** Answered on 2026-12-11. Warehouse goes live with Cutover A.
