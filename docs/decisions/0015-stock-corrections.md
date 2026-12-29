# 0015: Stock corrections and delivery reversal

**Status:** PROPOSED, accepted when the owner approves the legacy-parity design and PR 1

## Context

- **Bulk-only adjustments.** `adjust` in `warehouse.service.ts` only changes bulk balances. Serials and reels cannot be corrected.
- **No delivery reversal.** A delivery cannot be edited or undone. The legacy audit found no delivery edit either (`docs/audit/inventory/FEATURES.md § F5`).
- **Total unique keys.** The unique keys on serials and reels are total, so a wrongly entered serial can never be entered again correctly.

## Options

1. A table per correction type (A2). Rejected: several near-identical tables and screens for one idea.
2. Movements only, with no correction document (A3). Rejected: no record of who corrected what and why, and nothing for a reversal to point at.
3. **Extend `stock_adjustments` with a `kind`, and add a `delivery_reversals` document (A1).**

## Decision

Option 3. Every stock change still goes through `move()` (0008).

- **Kinds.**
  - `COUNT`: bulk, signed delta, as today.
  - `SERIAL_WRITE_OFF`: the serial is `GOOD` at a tenant location. It posts `-1` and the serial becomes `DEFECTIVE`. A reason code (`LOST`, `DAMAGED`, `OTHER`) plus the free `reason` are recorded. No new `SerialStatus`, so the importer mapping is unchanged.
  - `SERIAL_FOUND`: serialized material. It creates a `GOOD` serial at a location and posts `+1`.
  - `REEL_SET`: the reel is locked. New remaining meters are `0..total` and different from the current value, with `expectedMeters` from the caller. It posts the signed difference and updates `remaining_meters` in the same transaction.
  - `SERIAL_RESTORE` (added 29 December 2026): a `DEFECTIVE` serial in stock, for example one written off as `LOST` that turned up, becomes `GOOD` at the location it sits in and posts `+1`. It is a new document with a required reason and no reason code; the write-off stays in history, and the serial can be written off again. It never creates a second serial, so the total unique keys cannot clash.
  - A concurrent change returns 409, through conditional updates.
- **Serial and MAC fix.** `PATCH /serials/:id`, reason required, no movement, audit log with before and after. The serial number is refused while the serial is installed, referenced by a job order (`modem_serial_id`, `bundle_box_serial_id`) or by a pull-out (`modem_pull_outs.serial_id`), because those keep a text copy. A MAC edit is allowed in any status.
- **Reversal rule.** `delivery_reversals` holds one row per delivery. Lines come from the delivery's own movements (`sourceType = 'DELIVERY'`, `type = 'DELIVERY'`). The request requires a reason. Every line must be undoable, or the whole request is 409 naming the lines:
  - a serial is `GOOD` at the delivery location and has no other movement;
  - a reel has `remaining = total`, is at the location and has no other movement;
  - a bulk balance is at least the delivered quantity.

  The reversal posts `DELIVERY_REVERSAL` movements (same `sourceType` and `sourceId`, negative), soft-deletes the delivered serials and reels, writes the row and an audit entry. It never edits or deletes the delivery or its movements.
- **Soft-deleted serials and reels.** They get `deleted_at`. Partial unique indexes `WHERE deleted_at IS NULL` for serial number, MAC and reel number replace the total ones. They are hidden from stock lists, lookups and pickers, and stay visible through Movements and the delivery sheet by id.
- **Reorder level.** Nullable `materials.reorder_level`, in the material's own unit (meters for reels). It is compared with the sum of balances in `WAREHOUSE` locations only, and a material is low when that sum is at or below the reorder level. Per-location levels are not built. Zero stock means an active material with no warehouse stock and at least one `DELIVERY` movement whose delivery has no reversal.

## Consequences

- The first two rollback scripts refuse while data would be lost. The third (`material_reorder_level`) drops every reorder level.
- The stock importer must write live rows (`deleted_at` null). It does not use the old compound keys, and nothing in `apps/api/src` does.
- Reversal movements share the delivery's `source_type` and `source_id`, so every read meaning "the delivery's own lines" must filter `type = 'DELIVERY'`: `delivery()`, the reversal itself and the zero-stock query.
