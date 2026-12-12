# 0002: Job order lifecycle

**Status:** ACCEPTED (2026-11-21)

## Context

Today one customer installation lives in three places with three status vocabularies.

**CRM sales pipeline.** A `call_card_tracker` row moves through `current_stage` Sales Agent → OMD → CX → Dispatch. Each stage has its own status column (`sales_status`, `omd_status`, `cx_status`) with DB CHECK values (`docs/audit/crm/WORKFLOWS.md § 1.2`). All transitions go through one endpoint, `PUT /api/call-card-tracker/:id` (`docs/audit/crm/WORKFLOWS.md § 1.3`). Any role allowed on PUT can set `omd_status` or `cx_status` (`docs/audit/crm/WORKFLOWS.md § 1.3` Validation, INFERRED). `workflow_status` and `current_stage` never reach Completed or Cancelled (`docs/audit/crm/WORKFLOWS.md § 1.5`).

**CRM job order.** CX "For Installation" creates or reuses a job order with `dispatch_status='For Dispatch'` (`docs/audit/crm/WORKFLOWS.md § 1.4`). `dispatch_status` has 11 values in a JS allow-list and no DB CHECK (`docs/audit/crm/WORKFLOWS.md § 2.1`). The CRM UI never changes it (`docs/audit/crm/WORKFLOWS.md § 2.2`).

**The external writer.** Inventory writes `dispatch_status` and the dispatch/completion/activation dates straight into the CRM database (`docs/audit/inventory/MIGRATION-READINESS.md § Appendix A` Q1). This is the "unknown writer" from the CRM audit (`docs/audit/crm/README.md § High-risk` H4).

**Inventory execution.** Inventory's own `job_orders.dispatch_status` accepts Pending, Dispatched, FOC Installed, Activated, Resolved, Cancelled, Full Nap, Overspan, Rescheduled, plus For Dispatch. A separate `system_status` (Created, Done, Cancelled) tracks whether materials were encoded (`docs/audit/inventory/WORKFLOWS.md § W6`). Server rules exist for each status (`docs/audit/inventory/WORKFLOWS.md § W6` rule table).

**Conflicting side effects.** When a JO becomes Cancelled, Full Nap or Rescheduled:
- the DB trigger (registered twice) sends the call card to OMD;
- the CRM API sends Cancelled/Full Nap to Sales Admin and Rescheduled/FOC Installed to CX;
- the trigger's own comment describes a third behaviour (`docs/audit/crm/WORKFLOWS.md § 2.3`, `docs/audit/crm/TECHNICAL-DEBT.md § P1` D6).

Inventory writes directly to the DB, so in production **only the trigger fires**: the card lands in the OMD queue while `omd_status` still says Validated (`docs/audit/crm/WORKFLOWS.md § 2.3`, INFERRED).

**Vocabulary drift.** CRM `jo_description` uses "For Activation", Inventory uses "Activation" (`docs/audit/inventory/WORKFLOWS.md § W5`). "Modem Pull Out" vs "Modem Pull Outs" broke a delete branch (`docs/audit/inventory/TECHNICAL-DEBT.md § P2-1`). The CRM frontend counts a "Completed" dispatch status that does not exist (`docs/audit/crm/TECHNICAL-DEBT.md § P2` D24).

**No history.** CRM overwrites in place (`docs/audit/crm/DATABASE.md § 6`). Inventory keeps one log row per dispatch date and deletes future-dated rows on edit (`docs/audit/inventory/DATABASE.md § 6`).

## Options

1. **Keep stage columns** (sales/omd/cx/dispatch status) on one row. Mirrors legacy, but keeps four vocabularies and the "which column is current?" problem.
2. **One `status` column plus an optional `hold_reason`.** `status` decides whose queue the JO is in. `hold_reason` records why a JO is waiting inside that queue (For Compliance, For Payment, …) without creating a new state. Every change to either writes a history row.
3. **One `status` column with every hold as its own state.** About 20 states. The diagram and the transition table become hard to review.

## Decision

Option 2.

### Type

`job_orders.type` (enum): `ACTIVATION`, `REPAIR`, `SITE_TRANSFER`, `RELOCATION`, `VISIT`, `REWIRING`, `IPTV`, `MODEM_PULL_OUT`, `OSP`.
These are the values evidenced in `docs/audit/crm/FEATURES.md § F6` and `docs/audit/inventory/WORKFLOWS.md § W5, W9`. The full live list of `jo_description` values is UNKNOWN. Data profiling during import may add values. "For X" and "X" spellings map to the same type.

### Status

| Status | Queue | Legacy source |
|---|---|---|
| `FOR_VERIFICATION` | Sales | `sales_status` For Verification / For Compliance |
| `FOR_VALIDATION` | OMD | `omd_status` For Validation / For Compliance |
| `FOR_CONFIRMATION` | CX | `cx_status` For Confirmation / For Payment / For Callback / Rescheduled / Unreachable |
| `BLACKLISTED` | — (terminal) | `omd_status` Blacklisted |
| `FOR_DISPATCH` | Dispatch | `dispatch_status` For Dispatch |
| `DISPATCHED` | Dispatch | Dispatched |
| `PENDING` | Dispatch | Pending |
| `RESCHEDULED` | Dispatch (non-activation) or CX (activation) | Rescheduled |
| `FULL_NAP` | Dispatch (non-activation) or OMD (activation) | Full Nap |
| `OVERSPAN` | Dispatch | Overspan |
| `FOC_INSTALLED` | Dispatch | FOC Installed |
| `ACTIVATED` | — (terminal) | Activated |
| `RESOLVED` | — (terminal) | Resolved |
| `CANCELLED` | — (terminal; an ACTIVATION JO can be reopened, Q0002-3) | Cancelled |

`hold_reason` (nullable enum), allowed only with these statuses:

| hold_reason | Allowed with |
|---|---|
| `FOR_COMPLIANCE` | `FOR_VERIFICATION`, `FOR_VALIDATION` |
| `FOR_PAYMENT`, `FOR_CALLBACK`, `CUSTOMER_RESCHEDULED`, `UNREACHABLE` | `FOR_CONFIRMATION` |

Dropped legacy values:
- `Done` (CRM `dispatch_status`, Inventory `system_status`): materials encoding is not a lifecycle state. It becomes `job_orders.materials_encoded_at`. Import maps a CRM `Done` row to `ACTIVATED` (activation type) or `RESOLVED` (other types) and flags it.
- `current_stage`, `workflow_status`: derived from `status`. Not stored.
- `system_status` Created/Cancelled: derived.

Non-sales JOs (repair, pull-out, OSP, …) start at `FOR_DISPATCH`. Only `ACTIVATION` JOs from a close deal start at `FOR_VERIFICATION`. Leads that never close are not job orders (they stay in the Phase 2 `leads` table).

### State diagram

```mermaid
stateDiagram-v2
    [*] --> FOR_VERIFICATION: close deal (ACTIVATION)
    [*] --> FOR_DISPATCH: other types / instant install
    FOR_VERIFICATION --> FOR_VALIDATION: verify
    FOR_VALIDATION --> FOR_VERIFICATION: OMD cancel
    FOR_VALIDATION --> FOR_CONFIRMATION: validate
    FOR_VALIDATION --> BLACKLISTED
    FOR_CONFIRMATION --> FOR_VALIDATION: CX cancel
    FOR_CONFIRMATION --> FOR_DISPATCH: confirm + schedule
    FOR_DISPATCH --> DISPATCHED: assign crew
    DISPATCHED --> PENDING
    DISPATCHED --> RESCHEDULED
    DISPATCHED --> OVERSPAN
    DISPATCHED --> FULL_NAP
    DISPATCHED --> CANCELLED
    DISPATCHED --> FOC_INSTALLED: ACTIVATION
    DISPATCHED --> ACTIVATED: ACTIVATION
    DISPATCHED --> RESOLVED: non-ACTIVATION
    FOC_INSTALLED --> ACTIVATED
    PENDING --> FOR_DISPATCH: new schedule
    OVERSPAN --> FOR_DISPATCH: new schedule
    RESCHEDULED --> FOR_DISPATCH: non-ACTIVATION
    RESCHEDULED --> FOR_CONFIRMATION: ACTIVATION (Q0002-1)
    FULL_NAP --> FOR_DISPATCH: non-ACTIVATION
    FULL_NAP --> FOR_VALIDATION: ACTIVATION (Q0002-2)
    CANCELLED --> FOR_VALIDATION: reopen ACTIVATION (Q0002-3)
    BLACKLISTED --> [*]
    ACTIVATED --> [*]
    RESOLVED --> [*]
    CANCELLED --> [*]
```

### Transition table

`ADMIN` (own tenant) and `SUPER_ADMIN` may perform every transition. They are left out of the table. "Sales roles" means `SALES_SUPPORT` plus `SALES_AGENT` ([0003](0003-roles-and-permissions.md)), the agent limited to its own JOs.

| from → to | Allowed roles | Side effects and server checks |
|---|---|---|
| (new) → `FOR_VERIFICATION` | Sales roles, `BC_OFFICER` | Type `ACTIVATION`. Requires customer, plan, `installation_type`, `source_of_sales`, `closed_deal_at`; `plan_type` unless plan is S2S (`docs/audit/crm/FEATURES.md § F1–F4`). Source-of-sales subset per role enforced **on the server** (legacy enforced it only in the UI for agents). KYC files required unless plan is S2S, **on the server** (legacy: UI only). The 08:00–22:00 creation window becomes a tenant setting. Number generated per [0009](0009-business-numbers.md). |
| (new) → `FOR_DISPATCH` | `BC_OFFICER`, `DISPATCH` | Non-sales types, and instant installs. Number generated. An instant install (`ACTIVATION` with `instant_install`) requires plan, `installation_type` and `source_of_sales`, with the same per-role source subset and the plan's KYC files, all **on the server**; no `closed_deal_at` and no creation window. `instant_install` on another type is rejected. (User decision 2026-12-02.) |
| `FOR_VERIFICATION` → `FOR_VALIDATION` | `SALES_SUPPORT` | Set `verified_by/at`. Clear `hold_reason`. |
| `FOR_VALIDATION` → `FOR_VERIFICATION` | `SALES_SUPPORT` | OMD cancel. Clear `verified_by/at`. Note required. |
| `FOR_VALIDATION` → `FOR_CONFIRMATION` | `SALES_SUPPORT` | Set `validated_by/at`. |
| `FOR_VALIDATION` → `BLACKLISTED` | `SALES_SUPPORT` | Note required. Terminal. |
| `FOR_CONFIRMATION` → `FOR_VALIDATION` | `SALES_SUPPORT`, `BC_OFFICER` | CX cancel. Clear `validated_by/at`. Note required. |
| `FOR_CONFIRMATION` → `FOR_DISPATCH` | `SALES_SUPPORT`, `BC_OFFICER` | Requires `installation_schedule` (or `instant_install_at`). Set `confirmed_by/at`. Never creates a second JO (legacy could, `docs/audit/crm/TECHNICAL-DEBT.md § P2` D18). |
| `FOR_DISPATCH` → `DISPATCHED` | `DISPATCH` | Requires a crew (team, leader, members) when the dispatch date is today or earlier. A future dispatch date keeps the status `DISPATCHED` (`docs/audit/inventory/WORKFLOWS.md § W6`). Set `dispatched_at`. Creates a dispatch record (Phase 3). |
| `DISPATCHED` → `PENDING` / `OVERSPAN` | `DISPATCH` | Completion date/time required (`docs/audit/inventory/WORKFLOWS.md § W6`). |
| `DISPATCHED` → `RESCHEDULED` | `DISPATCH` | Note required. |
| `DISPATCHED` → `FULL_NAP` | `DISPATCH` | NAP code required. Completion date/time required. |
| `DISPATCHED` → `CANCELLED` | `DISPATCH` | Note required. Completion date/time required. |
| `DISPATCHED` → `FOC_INSTALLED` | `DISPATCH` | Type `ACTIVATION`. Completion date/time, plan, quality evaluation; substandard items if Substandard. |
| `DISPATCHED` / `FOC_INSTALLED` → `ACTIVATED` | `DISPATCH` | Type `ACTIVATION`. NAP code, port, modem SN, bundle-box SN, activation date, Converge JO number, customer account number. Date order JO ≤ dispatch ≤ completion ≤ activation (`docs/audit/inventory/WORKFLOWS.md § W6`). |
| `DISPATCHED` → `RESOLVED` | `DISPATCH` | Type ≠ `ACTIVATION`. Customer account number. `SITE_TRANSFER`: update the customer address. |
| `PENDING` / `OVERSPAN` → `FOR_DISPATCH` | `DISPATCH` | New schedule date required. |
| `RESCHEDULED` → `FOR_DISPATCH` | `DISPATCH` | Non-`ACTIVATION` only. New schedule date. |
| `RESCHEDULED` → `FOR_CONFIRMATION` | `SALES_SUPPORT`, `BC_OFFICER` | `ACTIVATION` only. Clear `confirmed_by/at`. |
| `FULL_NAP` → `FOR_DISPATCH` | `DISPATCH` | Non-`ACTIVATION` only. |
| `FULL_NAP` → `FOR_VALIDATION` | `SALES_SUPPORT` | `ACTIVATION` only. Clear `validated_by/at`. |
| `CANCELLED` → `FOR_VALIDATION` | `SALES_SUPPORT` | `ACTIVATION` only. Note required. |
| any sales-stage status → `CANCELLED` | `SALES_SUPPORT` | Customer withdrew. Note required. |

Rules that apply to **every** transition:
- The API rejects any pair not in this table (HTTP 409) and any role not listed (HTTP 403). The UI only hides buttons.
- The update is conditional on the current status (`UPDATE … WHERE id = $1 AND status = $from`). If it changed meanwhile, the API returns 409. No last-write-wins.
- A field result from `DISPATCHED` requires `expectedDispatchId` in `POST /job-orders/:id/transitions`. Job-order reads and transition responses expose `openDispatchId`. Use the ID from the order displayed when the outcome form opens. The API locks the job order, reloads the attempt and its schedule, closes only that attempt, and returns 409 if the identified attempt or schedule changed during the operation. A missing ID for an otherwise valid field outcome returns 400.
- One row is written to `job_order_status_history`: `from_status`, `to_status`, `from_hold_reason`, `to_hold_reason`, `note`, `changed_by`, `changed_at`. A `hold_reason`-only change also writes a row.
- Status, side effects and history are written in one DB transaction.
- `TECHNICIAN` performs no transition in Phase 1. Field updates from technicians (SAR) arrive in Phase 3 and go through `DISPATCH`.

The transition map lives once, in the API job-orders module. The web app asks `GET /job-orders/:id/transitions` for the allowed next statuses. It does not keep a copy.

Editing an open attempt uses the same job-order lock as transitions. A crew-only edit keeps the stored board day. The API validates the crew against the day being saved, including the roster requirement for today or earlier. If the request names an attempt that was replaced, the API returns 409.

## Consequences

- Replaces the external writer, the API-key endpoint `PUT /api/job-orders/:id/description`, the double trigger, and Inventory's six copies of the CRM mirror logic (`docs/audit/inventory/TECHNICAL-DEBT.md § P3-3`).
- Queues become plain queries on `status` (plus type for `RESCHEDULED`/`FULL_NAP`). No client-side filtering of 1,000-row pages (`docs/audit/crm/TECHNICAL-DEBT.md § P2` D16).
- The legacy "reuse the latest JO" logic disappears. A JO goes back to an earlier queue instead.
- Import needs one mapping table: CRM (`current_stage`, three stage statuses, `dispatch_status`) + Inventory (`dispatch_status`, `system_status`) → (`status`, `hold_reason`). See DATA-MAPPING.
- An instant install skips Verification, Validation and Confirmation, so the checks that protect activation reports and compliance (plan, source of sales, installation type, KYC) run when it is created instead (2026-12-02).
- History starts at import. Inventory `jo_dispatched_logs` rows are imported as history. CRM has nothing to import.

## Questions for you

- **Q0002-1:** Answered 2026-11-21: CX (`FOR_CONFIRMATION`). Original question: When an activation JO is Rescheduled in the field, should it go back to CX (`FOR_CONFIRMATION`) as the CRM API does, or to OMD as the trigger does today in production? Proposed: CX.
- **Q0002-2:** Answered 2026-11-21: OMD (`FOR_VALIDATION`). Original question: When an activation JO hits Full Nap, where should it go? CRM API says Sales Admin (`FOR_VERIFICATION`). The trigger (production behaviour) says OMD. Proposed: OMD (`FOR_VALIDATION`).
- **Q0002-3:** Answered 2026-11-21: reopen allowed. Original question: Is a field-cancelled activation JO final, or can OMD reopen it (legacy reuses cancelled JOs, `docs/audit/crm/WORKFLOWS.md § 1.4`)? Proposed: reopen allowed, by `SALES_SUPPORT`, back to `FOR_VALIDATION`.
- **Q0002-4:** Answered 2026-11-21: dropped. Original question: The CRM API sends FOC Installed back to CX for confirmation (`docs/audit/crm/WORKFLOWS.md § 2.3`). Is that a real business step, or a bug? Proposed: drop it. FOC Installed only moves to Activated.
