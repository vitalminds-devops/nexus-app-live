# Stock opening-balance importer: design

**As of 28 December 2026. Design only.** No importer is built and no legacy data was loaded. The mapping rules run today only in a [no-write harness](#what-the-harness-proves), on made-up rows. Every value list below marked open stays open until a legacy snapshot exists.

Citations: `[I:FILE:n]` is a line in `docs/audit/inventory/FILE.md`; "Cutover" is [WAREHOUSE-CUTOVER.md](WAREHOUSE-CUTOVER.md).

## Purpose and scope

Load the legacy stock position once, at Cutover A, as the first entry of the Nexus ledger. After that every number comes from Nexus movements ([0008](../decisions/0008-inventory-stock-model.md), Consequences).

- **When.** Rehearse on a consistent copy before the freeze, then run on a fresh snapshot after it. Warehouse launches with Cutover A ([0012](../decisions/0012-cutover-strategy.md), Decision and Consequences; Cutover, "Stock import requirements").
- **Whose data.** The home organization only ([DATA-MAPPING.md § 1.1](DATA-MAPPING.md#11-partners-not-imported-see-0004)). **Problem:** the audited columns of `materials`, `allocations`, `locations`, `serials` and `reels` include no partner id [I:DATABASE:57-62], [I:DATABASE:31]. Only `teams` links a partner to a location [I:DATABASE:29]. Stock ownership must be confirmed (Q-stock-9).
- **Whether at all.** The [progress report](PROGRESS-REPORT.md) says the first tenant starts clean. This design is needed only if the owner decides to load stock (Q-stock-6).

## Source tables and fields

**Provenance warning.** The repository has no DDL for these tables. The column names come from the models' `$fillable` lists and from queries; the live schema is unknown [I:DATABASE:5]. Compare them with a schema introspection before coding.

| Table | Columns used | Source |
|---|---|---|
| `materials` | `code` (string primary key), `description`, `unit_id`, `category_id`, `unit_price`, `type`, `status`, `system_inventory` (total), `available_for_request` (main warehouse) | [I:DATABASE:57] |
| `units`, `categories` | `id`, name, `status` | [I:DATABASE:58-59] |
| `allocations` | `id`, `location_id`, `material_code`, `quantity` | [I:DATABASE:60] |
| `locations` | `id`, `name`, `description`, `status` | [I:DATABASE:31] |
| `serials` | `id`, `material_code`, `serial_no`, `mac_address`, `status`, `location` | [I:DATABASE:61] |
| `reels` | `id`, `material_code`, `reel_no`, `serial_no`, `total_meter`, `remaining_meter`, `location` | [I:DATABASE:62] |

`serials.location` and `reels.location` hold a location id **or** the words `main` or `installed` [I:DATABASE:161]. The four known `serials.status` words are Good, Defective, Pulled Out and Terminated Subscriber [I:DATABASE:177].

## Mapping rules

Load order: units, categories, materials, locations, serials and reels, then opening balances. Each row gets one disposition: accepted, rejected or needs review. Codes and serials are compared the way Nexus compares them, ignoring case. When a key appears more than once, **every** row that shares it is rejected; "first one wins" would depend on the export order.

| Input | Nexus target | Rule |
|---|---|---|
| `materials` | `Material` | Keep `code`. `type` → `SERIALIZED`, `REEL` or `BULK`, and `status` → active or not, only through the owner's approved list. An unlisted value rejects the material. A duplicate code or a missing unit rejects it. |
| `locations` | `StockLocation` | One row each. The type (`WAREHOUSE`, `CREW`, `OTHER`) and the crew link are confirmed by hand. `main` becomes a real `WAREHOUSE` row, or merges into a legacy location the owner names. Names are unique per tenant. |
| `serials` | `Serial` | See the next table. Reject duplicate numbers within a material, and duplicate non-empty MACs within the tenant. |
| `reels` | `Reel` | Whole meters, `total > 0`, `0 <= remaining <= total`; otherwise reject. A reel marked `installed` needs review (Q-stock-5). The 2,000 m default is for new receipts only. |
| `materials.available_for_request` | `StockBalance` and `StockMovement` at the main warehouse | Whole number, zero or more. |
| `allocations.quantity` | the same, at that location | Whole number, zero or more. |

If `main` merges into a legacy location, that location may also have an allocation row. Legacy creates a zero row for every pair [I:FEATURES:62], so a zero row there is ignored. A non-zero one means two sources claim the same pair, and both are rejected.

**Serial status** (Cutover, "Serial status authority"):

| `status` | `location` | Nexus |
|---|---|---|
| Good | `main` or a known location | `GOOD` there; counts toward opening stock |
| Defective / Pulled Out / Terminated Subscriber | `main` or a known location | `DEFECTIVE` / `PULLED_OUT` / `TERMINATED`; not counted |
| Good | `installed` | `INSTALLED` with no location; not counted. Customer and job order come from the crosswalk and the usage evidence; an unresolved link needs review. |
| anything else, including other spellings | any | needs review |

A serial on a material that is not serialized, or a reel on one that is not a reel material, also needs review.

Live unique keys on serials and reels are partial over rows that are not soft-deleted ([0015](../decisions/0015-stock-corrections.md)). The importer writes live rows and must not depend on the old compound keys.

## Opening movement and idempotency

For each approved positive material and location, write **one** movement for the whole quantity and its balance, in one transaction, through `move()` in `apps/api/src/warehouse/stock.ts`, the only writer of stock. A zero balance gets no movement and no balance row (0008: "created on first movement"). The movement covers the pair, so an imported serial or reel starts with no movement of its own; its earlier history is not rebuilt.

**Identity.** `OPENING|<material code, lower case>|<legacy location key>`, for example `OPENING|cable-01|7`. It depends on neither row order nor run time.

**Replay guard.** `stock_movements` has no unique key that could stop a second import: `(source_type, source_id)` is only an index. So the guard is `legacy_id_map`, unique on `system, legacy_table, legacy_id`:

| Column | Value |
|---|---|
| `system` | `INVENTORY` |
| `legacy_table` | `stock_opening` (a synthetic name, not a legacy table) |
| `legacy_id` | the identity above |
| `entity`, `nexus_id` | `stock_movement`, the movement id |

- The crosswalk row is written in the **same transaction** as the movement and balance. A second run hits the unique key and adds nothing.
- That unique key does **not** include `tenant_id`, although the column exists. This follows [0010](../decisions/0010-keys-time-and-import-crosswalk.md) and is safe while one home organization is imported. Importing a second organization needs a new decision first.
- A second run with a **different** quantity for the same key must not be skipped silently. The importer compares the stored movement with the new amount and reports a mismatch.

**Changes the importer needs in existing code** (none made here):

1. `move()` returns nothing today. It must return the movement id for `nexus_id`.
2. Its `sourceType` list needs `OPENING_IMPORT`, and `source_id` is a required UUID. Proposal: one UUID per import run, so all openings of a run can be listed together.
3. The Overview flags zero stock only for a material that has a `DELIVERY` movement (`reports/dashboards.service.ts`). A material that arrived only through the opening import would never show as zero. That query must also count opening movements.

**Movement type (Q-stock-3).** `MovementType` has no opening value.

| Option | For | Against |
|---|---|---|
| A. New `OPENING` value | The ledger says plainly what the row is; easy to filter and report | Additive migration, a down script, a shared constant and labels |
| B. `ADJUSTMENT` with source `OPENING_IMPORT` | No migration | Opening stock looks like a correction wherever only the type is shown. Every other `ADJUSTMENT` has a `stock_adjustments` document; this would not. |

Recommendation: A.

## Reconciliation controls

From Cutover, "Opening balances" and the paragraph after its table.

| # | Control | Harness name |
|---|---|---|
| 1 | For every pair: ledger sum = balance = approved source amount = stock view | `LEDGER_SUM` checks in memory that running the import again adds nothing. It cannot fail because of bad data. |
| 2 | `available_for_request + sum(allocations)` = `system_inventory`, per material, from the raw counters | `SYSTEM_INVENTORY_SUM` |
| 3 | Serialized balance = number of `GOOD` serials there | `SERIAL_COUNT` |
| 4 | Reel balance = sum of remaining meters there | `REEL_METERS` |

Controls 3 and 4 also check places that have units but no balance. The report lists every problem as negative, missing, duplicate, out of range or conflicting. A failed control is a finding for the Warehouse owner to settle; the importer never corrects a number. Legacy usage had no stock check or locks [I:TECHNICAL-DEBT:18], so failures are likely.

Control 4 assumes that legacy cable counters are in meters. The audit does not say: a delivery adds "qty" to the counters and separately creates 2,000 m reels [I:WORKFLOWS:32-34]. If the counters hold reels, the control fails everywhere for the wrong reason (Q-stock-8).

## Not imported

- Deliveries, transfers and usage are **not** replayed as movements. On top of the opening snapshot they would count the stock twice (Cutover, "Stock import requirements"). Whether they are kept as history is a separate scope question.
- Job orders imported as already encoded must not draw stock again. The rehearsal must try this, including orders whose usage exists only in the legacy archive.
- Serial history before cutover is not rebuilt (0008, Consequences).

## What a legacy snapshot must provide

1. A consistent copy, taken at one moment, and the date and time it was taken.
2. A schema export of the Inventory database, because the DDL is missing.
3. One CSV per table: UTF-8, comma-separated, a header row with the column names above, values quoted when needed (a quote inside a value is doubled), and NULL exported as an empty field. The harness refuses a file with a stray quote, because rows could disappear unseen. For the harness: `materials.csv`, `allocations.csv`, `locations.csv`, `serials.csv`, `reels.csv`.
4. Row counts per table from the database itself, to compare with the "input" figures in the report.
5. Distinct values with row counts, including nulls, blanks and spelling variants, of: `materials.type`, `materials.status`, `serials.status`, `serials.location`, `modem_pull_out.sn_status`, `terminated_subscribers.sn_status`, `used_materials.oldSN_status`, `used_materials.newSN_status`.
6. The crew linked to each location (`teams.location_id`), with `teams.partner_id`, and which warehouse `main` is.

A snapshot holds business data. Keep it out of the repository.

## What the harness proves

`apps/api/src/scripts/rehearsal/stock-rules.ts` has `applyStockRules` (the rules and controls) and `replay` (the replay guard). `rehearse-legacy-import.ts` reads the CSVs and an approved value map, and prints the report. It has no database client and writes no file.

```bash
pnpm --filter @nexus/api build
node apps/api/dist/scripts/rehearse-legacy-import.js --dir <folder of CSVs> --map <map.json> --snapshot-label "<which copy>"
```

The map holds the owner's decisions. A value that is not listed is reported, never guessed, and the command exits with 1. The names in angle brackets are placeholders:

```json
{
  "materialType": { "<raw type>": "SERIALIZED", "<raw type>": "REEL", "<raw type>": "BULK" },
  "materialActive": { "<raw status>": true, "<raw status>": false },
  "subscriberStatus": { "ACT": "ACTIVE", "ADS": "ADS", "PDS": "PDS" },
  "mainLocationId": ""
}
```

Without `--snapshot-label` the report calls itself synthetic, so always label a real copy. A failed control is a finding, not an error: the exit code stays 0.

It does **not** cover: units and categories, location types and crew links, the customer and job order of installed serials, or the balance and stock-view half of control 1. Those need the importer and a disposable database.

## Open questions

| Id | Question | Who |
|---|---|---|
| Q-stock-1 | What values do `materials.type` and `materials.status` hold, and what does each mean? The audited delivery code branches on Modem, Cable and Other [I:WORKFLOWS:30-33]. That is a lead, not a mapping. | Inventory owner, after the snapshot |
| Q-stock-2 | What values do the `sn_status` fields hold, and what should happen to each? | Inventory owner, after the snapshot |
| Q-stock-3 | New `OPENING` movement type (recommended), or `ADJUSTMENT`? | Owner |
| Q-stock-4 | Are tool quantities and open tool declarations also loaded? | Warehouse |
| Q-stock-5 | Do `installed` reels exist, and are they stock, used up or an error? | Warehouse |
| Q-stock-6 | Load legacy stock at all, or start clean and count by hand? | Owner |
| Q-stock-7 | Nexus stock is whole numbers. Proposed: reject a fractional quantity and correct it at the source. Agreed? | Warehouse |
| Q-stock-8 | Do the counters for cable count meters or reels? | Warehouse |
| Q-stock-9 | Do these tables hold other partners' stock? If so, how is it told apart? | Inventory owner |
