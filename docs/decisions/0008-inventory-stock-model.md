# 0008: Inventory items, serials and stock

**Status:** ACCEPTED (applies in the warehouse phase, not Phase 1)

## Context

- **Materials.** Primary key is a manually entered string `code` (`docs/audit/inventory/DATABASE.md § 2.3`).
- **Counters.** Stock is three counters: `materials.system_inventory`, `materials.available_for_request` (main warehouse) and `allocations.quantity` (per location) (`docs/audit/inventory/WORKFLOWS.md § W2`).
- **Location column.** `serials.location` and `reels.location` mix a location id with the literals `main` and `installed` (`docs/audit/inventory/DATABASE.md § 8` #3).
- **Serial states.** Good, Defective, Pulled Out, Terminated Subscriber (`docs/audit/inventory/DATABASE.md § 4`). The full lifecycle is in `docs/audit/inventory/WORKFLOWS.md § W2`.
- **Locking.** Transfers lock rows and check stock. Usage encoding has no stock check and no locks, so counters can go negative (`docs/audit/inventory/TECHNICAL-DEBT.md § P1-10`).
- **Pipe strings.** Transferred serials are stored as a pipe string (`docs/audit/inventory/DATABASE.md § 8` #2).
- **Reels.** New reels always get 2000 m (`docs/audit/inventory/FEATURES.md § F5`).
- **Zero allocations.** Creating a location or material inserts zero allocation rows for every pair (`docs/audit/inventory/FEATURES.md § F4`).
- **CRM copies.** The CRM stores modem and bundle-box serials as free text on the job order (`docs/audit/crm/DATABASE.md § 8`).

## Options

1. Port the counters as they are.
2. **Movement ledger + balance table.** Every stock change is a row in `stock_movements`. `stock_balances` (material × location) is updated in the same transaction, under a row lock, with a CHECK `quantity >= 0`.

## Decision

Option 2.

- `materials`: UUID PK. `code` unique per tenant (kept as the business key).
- `stock_locations`: real rows for every place, including the main warehouse. `main` becomes a location of type `WAREHOUSE`. No literal strings.
- `serials`: `status` enum (`GOOD`, `INSTALLED`, `DEFECTIVE`, `PULLED_OUT`, `TERMINATED`) plus `location_id` (NULL while `INSTALLED`) and `customer_id` / `job_order_id` while installed. `serial_no` unique per tenant + material. `mac_address` unique per tenant when not null.
- `reels`: `total_meters`, `remaining_meters` (CHECK ≥ 0). Initial length comes from the delivery line, defaulting to 2000.
- `stock_movements`: one row per change. Type (`DELIVERY`, `TRANSFER_OUT`, `TRANSFER_IN`, `USAGE`, `USAGE_REVERSAL`, `PULL_OUT`, `TERMINATION`, `ADJUSTMENT`), material, location, quantity, optional serial or reel, and the source document (delivery, transfer, usage…).
- A serial moved by a transfer gets one row per serial in a child table. No pipe strings.
- Balance rows are created on first movement, not pre-filled with zeros.
- Job-order serial fields (`modem_serial_id`, `bundle_box_serial_id`) are foreign keys to `serials` once the warehouse module is live. Phase 1 keeps them as text, because the warehouse data is not imported yet.

## Consequences

- Negative stock becomes impossible. Every number on a report can be traced to movements.
- Import needs an opening-balance movement per material and location, taken from live counters at cutover. Serial history before cutover is not reconstructed.
- Legacy counters that are already negative or that disagree with serial counts go to the reconciliation report.
