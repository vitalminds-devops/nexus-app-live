# Legacy-parity staging rehearsal checklist

**Status: not run.** Nobody has exercised any of this by hand in staging. Every item below is a step for a person to perform and tick; no box is ticked. Use a clean staging tenant with synthetic data. Never use real customer data, and never point a rehearsal at production.

Covers [PR 1](PROGRESS-REPORT.md) (Warehouse corrections, transfers history and Overview), PR 2 (Excel reports and IBAS XLSX), PR 3 (duplicate-customer warning), and the follow-ups of 29 December 2026 (restore a written-off serial, 409 on lock conflicts, the duplicate-check timer, `_xHHHH_` decoding and CSV/XLSX row-hash parity).

## Before you start

- [ ] Staging runs the revision under test; record its commit: `____________`.
- [ ] A tenant with an Administrator, an Inventory Staff, a Sales Agent, a Sales Support and a Viewer account, each with its own sign-in.
- [ ] Setup holds a unit, a Warehouse location, a crew location, one serialized material, one reel material and one bulk material.
- [ ] The migrations are applied by `prisma migrate deploy` (never `db push`); the last one is `20261229020000_serial_restore_shape`.

## PR 1: Warehouse corrections, transfers and Overview

As Inventory Staff:

- [ ] Deliver 3 serials, 1 reel and 50 of a bulk material to the Warehouse. The Stock tab shows them.
- [ ] Transfers lists the transfer you make (Warehouse to crew); opening it shows its lines; New transfer starts empty after a save.
- [ ] Write off one serial as Lost with a reason. It shows Defective, stock drops by 1, and Movements has an adjustment row.
- [ ] Restore that serial with a reason. It shows Good, stock is back, and the write-off is still in Movements. Restoring a Good serial is refused.
- [ ] Add a found serial with a new number; adding the same number again names the clash.
- [ ] Set a reel's remaining meters; the confirmation names the old and new meters.
- [ ] Fix a serial's MAC. Fixing the number of an installed serial is refused.
- [ ] Reverse a delivery that is untouched: its serials and reels leave stock. Reversing one whose stock has moved is refused with the blocking lines named.
- [ ] Overview shows low and zero stock (set a reorder level in Setup first), stock by location, usage and open exceptions.
- [ ] As a Viewer: no Adjust stock button and no row actions.
- [ ] Two people correct the same reel at once: one succeeds, the other is told to reload (409).
- [ ] Light and dark themes, keyboard only, and a phone-width screen.

## PR 2: Reports and IBAS XLSX

As Finance or Administrator:

- [ ] Reports lists 18 reports. Download the inventory summary, the tool declaration log and the declaration summary; each opens in Excel and the inventory summary agrees with the Stock screen.
- [ ] Import a **redacted** real IBAS workbook (XLSX) for one day. Rows and total match the file; importing it again adds nothing.
- [ ] Import the same export as CSV in a clean tenant, then the XLSX: the second adds nothing (the row hash agrees across formats).
- [ ] A workbook with a text cell holding an escape such as `_x0041_` shows `A`; a cell with `_x0000_` keeps the text as typed.
- [ ] A file with one bad amount is refused whole, naming the line.
- [ ] A 20 MB or 50,000-row file is accepted or refused cleanly; note how long it took and whether other screens stalled (the known limit is in [Collections cutover](COLLECTIONS-CUTOVER.md#historical-data-rehearsal)).

## PR 3: Duplicate-customer warning

- [ ] Create a customer with name, birthday and mobile. Create another with the same name (try `MA. TERESA` against `MA TERESA`), birthday and mobile in another format: the warning lists the first, with the last four digits of the mobile.
- [ ] "Use this customer" opens the existing record; "Save as new anyway" saves.
- [ ] As a Sales Agent: the warning shows a match created by someone else, says it cannot be opened, and still lets you save.
- [ ] Block the check (browser offline for that call) or make it slow: after 5 seconds the save goes through with no warning.
- [ ] A different birthday or mobile gives no warning.

## After the run

- [ ] Write down every step that failed or surprised you, with the screen and the time, and the revision. Do not fix anything on staging by hand.
- [ ] Record the result in [the progress report](PROGRESS-REPORT.md) with the date and your name; tick the matching "Checked by hand" boxes in [LEGACY-PARITY.md](LEGACY-PARITY.md) only for steps you saw work.
