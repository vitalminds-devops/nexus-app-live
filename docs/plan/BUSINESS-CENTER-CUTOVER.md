# Business Center and Network cutover

The UI is available under Business center and Outages. It uses the Phase 5 API for communication logs, dispatch job orders, ADS/PDS subscriber lists and call-outs, PIS/PRS surveys, CX logs, inquiries, and outages. Communication logs can be edited and can open a field job order in the same save. Outbound, survey, CX, and inquiry records are append-only. Outages use an affected area and a resolution timestamp. The NAP registry, map, and geocoding remain deferred.

## Legacy reference data

The local `Documents/crm-schema.sql` schema dump confirms the allowed values below. The [CRM workflow audit](../audit/crm/WORKFLOWS.md#31-validation-rules) confirms the inbound action matrix. Compare both with the deployment snapshot before loading tenant options. Use the existing Settings log options or the `/log-options` API, creating actions before concerns so the matrix can reference action IDs.

| Kind | Values from the schema |
|---|---|
| Channels (9) | Viber GC, Walk-In, Website - Umnico, Inbound Call, FB Page - BIDA, FB Page - FiberX, Email, Collection Filing, Monitoring |
| Concerns (20) | No Connection, Intermittent Connection, SAG Cable Drop, Browsing Issue, Relocation, Site Transfer, Add Ons Package, Change Plan, Password Change, Package Name Change, Termination, Service Follow-Up, Change of Name, Contact Details Change, Bill Rebate, SOA (Statement of Account), Payment Posting, Transfer of Payment, Collection Recover, Tax Vat |
| Actions (4) | Hard Reset, System Refresh, Ticket Creation, Refer to Dispatch |
| CX categories (13) | FiberX - Active, FiberX - Sublisting, FiberX - ADS, FiberX - PDS, BIDA - Sublisting, BIDA - ADS, BIDA - PDS, SME Active, SME - ADS, Dormant S2S, S2S, Email, Others |

Set `forcesJobOrder` on Ticket Creation. Configure the named action lists as follows. The general API rule requires an action for all technical logs. For other concerns and After Sales, the API uses its existing rules without an explicit action list.

| Concern | Technical action list | Non-technical action list |
|---|---|---|
| No Connection | Hard Reset, System Refresh, Ticket Creation | Hard Reset, System Refresh |
| Add Ons Package | Ticket Creation, Refer to Dispatch | |
| Change Plan | Ticket Creation, Refer to Dispatch | |

| CRM outcome | Nexus outcome |
|---|---|
| Contacted | `CONTACTED` |
| Uncontacted - Busy Tone | `BUSY_TONE` |
| Uncontacted - CBR | `CBR` |
| Uncontacted - Dropped Call | `DROPPED_CALL` |
| Uncontacted - Incorrect Number | `INCORRECT_NUMBER` |
| Uncontacted - PJR | `PJR` |

Survey fields use the schema column order in [`SURVEY_RATING_FIELDS`](../../packages/shared/src/business-center.ts). The UI uses short labels derived from those columns. Confirm the original prompts, the meaning and direction of the 1–5 scale, and the wording for `did_technicians_demanded` with the Business Center. For historical contacted surveys, report records missing any of the nine ratings for review. The later four legacy rating columns were nullable. Report duplicate surveys per job order and type and cases where the historical job order link is missing or ineligible.

## Subscriber identity and status

The local schema documents `ACT` (Active), `ADS`, `PDS`, `APL` (Applied), `CNL` (Cancelled), and `DEA` (Deactivated) in a comment on the nullable `subscribers.subscriber_status_code` column. `ACT` maps to `ACTIVE`. `ADS` and `PDS` retain their codes. Profile the actual values in staging and confirm the disposition of `APL`, `CNL`, `DEA`, null, and any undocumented codes with the business. Nexus has `PROSPECT` and `TERMINATED` lifecycle states, so decisions must account for customers who already have an account and why a status was assigned.

The CRM foreign key from `subscribers.client_id` to `clients.id` permits multiple subscribers per client. Profile a staging snapshot to determine whether that occurs and resolve account identity under [ADR 0007](../decisions/0007-customer-identity.md) before importing. Confirm the account number overlap and reconcile tenant ownership and duplicate keys.

## Callback and recovery integrity

A callback that opens a job order stays in `FOR_JO`. Business Center can continue editing remarks and other fields allowed by the concern and action rules. Callback edits and conversion share a PostgreSQL row lock. The API reads the current log once it acquires the lock. An attempted status change away from `FOR_JO` or a second conversion returns HTTP 409. A successful conversion saves the link, job order and initial job history together. The Phase 5 rehearsal checks that both refusals preserve the saved log and that Dispatch sees exactly one linked order after a remarks edit. [Callback integrity plan](../superpowers/plans/2026-12-13-phase-5-callback-integrity.md)

If an existing log was linked with a different status before the fix, an authorized edit must explicitly save `FOR_JO` to restore it. This keeps the original job-order association.

New equipment recoveries validate an active receiving location of any type and a non-deleted customer in the same tenant. The serial must be installed at that customer. Historical recovery records still show the recorded location after deactivation. The Phase 4 Warehouse remediation protects a serial from competing installation changes, including swaps and recovery. [Phase 5 recovery plan](../superpowers/plans/2026-12-12-phase-5-business-center-and-outages.md) · [Phase 4 Warehouse plan](../superpowers/plans/2026-12-12-phase-4-warehouse-integrity.md)

**Open business decision.** Business Center and Warehouse owners need to confirm whether a recovery already in progress may finish if the receiving location is deactivated or the customer is soft-deleted after validation. The audit identified this as conditional on commit-time eligibility. [Independent re-audit](../../PHASE-RE-AUDIT.md#phases-4-and-5)

## Go-live gates

- Review the vocabulary and mappings with the tenant. Populate the tenant's active log options and confirm its survey prompts and scale.
- Implement the Phase 5 import and rehearse it against a staging snapshot under [ADR 0012](../decisions/0012-cutover-strategy.md). Reconcile source and target counts, inbound-to-job-order links, subscriber and actor links, duplicate or incomplete surveys, and outage timestamps. Use the legacy timezone when combining dates and times.
- Confirm the import mapping for legacy `Rewiring` and `IPTV Installation` transactions and reconcile them with Nexus `REWIRING` and `IPTV` job orders.
- In a staging rehearsal, have one employee open a callback for editing and another convert it. Verify that a stale status change is refused, that a fresh remarks edit succeeds, and that the log stays `FOR_JO` with the same order visible to Dispatch.
- Schedule the module switch after the job-order core and customer identity are ready. Agree on disabling the corresponding legacy screens and on rollback with the business.
- Confirm which receiving locations staff should use and check the launch role restrictions under [ADR 0003](../decisions/0003-roles-and-permissions.md). Verify that the intended BC role has access to Business Center, customer search, and recovery creation. Have a BC officer record an installed test unit in **Business center → Recoveries**, then have Inventory Staff verify that the same serial is **Terminated** at the selected location. Confirm that the BC officer can read the recovery after reload and that their role has no Warehouse access. Record staff acceptance separately from the synthetic CI rehearsal.
