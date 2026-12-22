# Legacy parity gaps: design

**Date:** 22 December 2026. **Status:** draft, awaiting owner approval. **Source:** [`docs/plan/LEGACY-PARITY.md`](../../plan/LEGACY-PARITY.md) and the owner's list of eleven gaps. The next step after approval is `superpowers:writing-plans`.

## Intent and why

Close the gaps between Nexus and the two legacy systems before the staging rehearsal, so staff do not hit a missing screen or report on day one. Eleven gaps were listed. Nine can be built today. Two (the legacy data importers and the NAP registry) cannot be built honestly yet, because no legacy snapshot is in the workspace and NAP has no design. They get designs and a rehearsal harness, not product code.

## Goals

1. Warehouse staff can list and open past transfers.
2. Warehouse staff can correct serialized and reel stock, and fix a serial's MAC or number, without editing history.
3. Warehouse staff can reverse a wrongly entered delivery.
4. Warehouse has an Overview with low and zero stock, stock by location and crew, usage for a period and open exceptions.
5. Inventory summary and tool-declaration data export to Excel; IBAS accepts XLSX; the sales-agent attendance, liquidation and combined-workbook reports exist **if** the audits can define them.
6. Creating a customer or lead warns about a probable duplicate (decision 0007).
7. The importers and the NAP registry are designed, with a no-write rehearsal harness for the stock and customer merge rules.

## Non-goals

- Running or building a production importer, loading any legacy data, or building the NAP registry, map or import.
- Background processing of IBAS files (stays deferred).
- Edit or delete of any delivery, transfer or adjustment. A mistake is corrected by another document.
- Tenant-specific sales forecasts, OSP task fields, PMS usage tables, the declaration idempotency token.

## Anti-goals (a failure even if it works)

- Stock that can go negative, or a correction that leaves ledger and balance disagreeing.
- A warning that blocks, or a "possible duplicate" list that leaks another tenant's customers.
- Charts, trend deltas or donuts on the warehouse Overview, or any number the system does not store (surface brief and PRODUCT.md principle 3).
- Report columns guessed for the three legacy reports. A report the audits cannot define is cut and returned as an open question.
- A new visual language, a modified `components/ui/*` file or a new UI dependency.

## Constraints

- CLAUDE.md applies: every endpoint guarded, tenant scoping on the server, business rules on the server, migrations through `prisma migrate` (additive), no hard deletes of job orders, users or financial records, files private, ESM `.js` imports, Vitest and PostgreSQL tests for permissions, tenant isolation, transactions and the concurrent case, Playwright in light and dark with keyboard and focus checked, `pnpm test:governance` green.
- Stock changes only through `move()` in `apps/api/src/warehouse/stock.ts`; balances stay `>= 0`.
- Operate mode on the incumbent warehouse surface (`.impeccable/surfaces/src-app-app-warehouse.md`): gray canvas, white cards, underline tabs, Geist, Geist Mono for serials, MACs and reel numbers, colour only in status badges.
- New Warehouse tabs are a navigation change. The owner approved Transfers and Overview in the brainstorm on 22 December 2026.

## Approaches considered

**Stock corrections.** A1 extend `stock_adjustments` with a `kind` and add a `delivery_reversals` document. A2 one document table per correction. A3 movements only, reason on the movement. **Owner picked A1**: fewest tables, keeps documents-with-lines, structured reasons.

**Duplicate check.** B1 a check endpoint called before save. B2 matches returned after create. **Owner picked B1**: the warning arrives before the duplicate exists.

**Dashboard.** C1 a `warehouse` method in the dashboards service plus an Overview tab. C2 a Warehouse-only endpoint. **Owner picked C1**: same permission scoping as the other dashboards.

**Delivery fix.** Reversal document, adjustments only, or remarks and files only. **Owner picked the reversal document.**

**Shipping.** Three themed PRs (owner's pick), plus a docs-and-harness PR that follows from the importer and NAP scope choice (see below).

## Design

### PR 1: Warehouse screens and corrections

**Transfers list and detail.**
- `GET /transfers` (cursor paging, filters: from location, to location, date range) and `GET /transfers/:id` (header plus lines, which are the movements with source `TRANSFER`, with serial and reel numbers). `@Permission('WAREHOUSE', 'R')`, tenant scoped.
- Web: a **Transfers** tab between Deliveries and Movements, built like Deliveries: filter row, table, row opens a sheet with the id in the URL (`?open=`), a "New transfer" button for roles with `WAREHOUSE` create. Saving a new transfer links to its sheet, as New delivery does.

**Corrections (A1).**
- Additive migration: enum `AdjustmentKind` (`COUNT`, `SERIAL_WRITE_OFF`, `SERIAL_FOUND`, `REEL_SET`), `stock_adjustments.kind` (existing rows `COUNT`), nullable `serial_id` and `reel_id`, a write-off reason code (`LOST`, `DAMAGED`, `OTHER`). `reason` stays required. `POST /stock-adjustments` takes a body discriminated by `kind`; permission stays `WAREHOUSE` update.
- `COUNT`: bulk only, as today.
- `SERIAL_WRITE_OFF`: the serial must be `GOOD` at a tenant location. It posts `-1`, the serial becomes `DEFECTIVE` with the reason on the adjustment. No new `SerialStatus` value, so the legacy import mapping is untouched.
- `SERIAL_FOUND`: the material must be serialized. It creates a `GOOD` serial at the chosen location and posts `+1`. Serial number and MAC uniqueness errors name the field.
- `REEL_SET`: the reel is locked; new remaining meters must be `0..total` and different from the current value. It posts the signed meter difference at the reel's location and updates `remaining_meters` in the same transaction.
- A change to a concurrently modified serial or reel returns 409, using conditional updates like `recover()`.
- **Serial and MAC fix.** `PATCH /serials/:id` with `serialNo` and/or `macAddress` and a required reason. No movement. Written to the audit log with before and after. Uniqueness enforced. `WAREHOUSE` update.
- Web: the existing Adjust stock dialog gets a kind selector (Count, Write off, Found, Reel remaining). Serial and reel pickers reuse the Serials & reels lookups. The Serials & reels row menu gets "Fix serial or MAC" and "Write off". Confirm step and single-submit guard as in the current dialog.

**Delivery reversal.**
- Additive migration: table `delivery_reversals` (`delivery_id` unique, `reason`, tenant and audit columns), `MovementType` value `DELIVERY_REVERSAL`, serials and reels get `deleted_at`. The unique key on serials and reels becomes a partial unique index where `deleted_at IS NULL`, so a wrongly entered serial can be entered correctly afterwards.
- `POST /deliveries/:id/reversal` with a reason. In one transaction it checks that **every** line can be undone, else 409 naming the lines: serials still `GOOD` at the delivery's location, reels with `remaining = total` still at that location, bulk balance at least the delivered quantity. Then it posts a negative movement per line, soft-deletes the delivered serials and reels, and writes the reversal row. One reversal per delivery. Stock lists exclude soft-deleted rows; Movements still shows them.
- Web: the delivery sheet gets "Reverse delivery" for `WAREHOUSE` update, a confirm dialog with a required reason, an inline list of blocking lines on a 409, and a "Reversed" badge with the reason after.

**Warehouse Overview.**
- Additive migration: nullable `materials.reorder_level` (in the material's own unit, meters for reels). Set from Warehouse → Setup → Materials.
- `DashboardsService.warehouse(user, query)` and its route beside sales, dispatch and BC, gated by the Warehouse module read permission. Sections: **Low and zero stock** (low means on hand at or below the reorder level; zero means no stock and at least one movement ever), **Stock by location** (warehouses and crews), **Usage this period** (materials used per material and crew, same period control as the other dashboards), **Open exceptions** (modem pull-outs not yet received; live usages whose swap pull-out lacks the replaced serial, per `WAREHOUSE-CUTOVER.md`).
- Web: an **Overview** tab placed before Stock. Tables and plain counts only, no charts, each row linking to the Stock, Serials, Usage or Movements view that explains it. Empty and error states with Retry, as elsewhere.

### PR 2: Reports and IBAS XLSX

- **New report definitions** in `reports/definitions.ts` with access in `reports/access.ts`: `inventory_summary` (same data as `GET /stock/summary`), `tool_declarations` (technician, category, issue date, items, evidence count, created) and a declaration summary whose shape is derived from the legacy F15 export in `docs/audit/inventory`. They appear through the existing report job and download flow.
- **Three legacy reports.** The sales-agent attendance, liquidation and combined-workbook reports are derived from the audits only. Work starts with a column specification per report, written from `docs/audit`, which the owner signs off before code. The liquidation report depends on a template file that is not in the repo. A report whose columns the audits cannot confirm is not built; it is returned to the owner as an open question.
- **IBAS XLSX.** Allow XLSX for the IBAS upload kind (`files.service.ts` allowed types; the byte sniffer already detects XLSX). Read the first worksheet with the installed `exceljs` into a grid and feed it to the existing header-alias parser, refactored so CSV and XLSX share one path (`ibas-csv.ts`). Same all-or-nothing validation, same `MAX_IBAS_ROWS` and upload size limits, applied before the sheet is materialized where possible. Numeric and date cells become the same normalized strings a CSV would hold. No new dependency. Background processing stays deferred.

### PR 3: Duplicate-customer warning

- One shared normalizer in `packages/shared`: name lower-cased, accents and punctuation removed, whitespace collapsed; mobile reduced to its last ten digits so `09…`, `+639…` and `639…` agree; birthday compared as a date.
- `POST /customers/duplicate-check` with name, birthday, mobile and an optional id to exclude. POST so personal data stays out of URLs. The rule from decision 0007: all three present and equal, within the caller's tenant, excluding soft-deleted rows. If any of the three is missing there is no match. It queries by tenant and birthday, then compares normalized name and mobile in code, so no schema change is needed. Returns at most five matches with id, name, account number, status and the last four digits of the mobile. The owner chose tenant-wide matches with these limited fields: a Sales Agent sees matches beyond their own records, because that is the only way to catch a duplicate someone else created. Permission follows the roles that may create customers and leads. It never blocks and never writes.
- Web: the new-customer form and the new-lead form (new customer inline) call it on submit. With matches, an alert dialog "Possible existing customer" lists them, with "Use this customer" (lead form selects it; customer form opens it) and "Save as new anyway". Without matches or on a failed check the save proceeds, and a failed check is not shown as a duplicate. Focus returns to the form after the dialog, and double submit is guarded.
- Decision 0007 is updated with the exact rule and its status line left for the owner. Q0007-1 and Q0007-2 stay open.

### PR 4 (docs and harness): importers and NAP

- Design documents in `docs/plan/`: stock opening-balance importer (from `WAREHOUSE-CUTOVER.md`), customer merge importer (from decision 0007's merge order and 0010's crosswalk) and NAP registry (schema, screens, import, and whether a map needs a new UI dependency, which is an owner escalation).
- A **rehearsal harness**: a script under `apps/api/src/scripts/` that reads a snapshot export, applies the mapping rules and prints the reconciliation report. It writes nothing to tenant tables, and it is tested on synthetic fixtures built from the audit schema. It does not claim to know real values; value lists (`sn_status`, subscriber codes) stay open questions until a snapshot exists.

### Decisions and docs touched

A new decision `0015-stock-corrections` (kinds, reversal rule, soft-deleted serials and reels, reorder level) is written **before** PR 1 code, as CLAUDE.md requires. `LEGACY-PARITY.md` rows and `PROGRESS-REPORT.md` are updated in each PR. Verified results only.

## Evidence

- API: Vitest and PostgreSQL tests per endpoint with the denial, tenant isolation, the concurrent case and the rollback of a partly failing document (for example a reversal where one line is blocked).
- Web: Playwright against the isolated test API, light and dark, keyboard and focus, screenshots inspected, desktop and phone width for the new tabs.
- Reports: a generated workbook per new type read back in a test.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:governance`, `pnpm test:e2e`, `pnpm test:browser` pass before each merge, and an independent fresh-context review per PR.

## Calls I made (owner can overrule)

- Write-off maps to `DEFECTIVE`, not a new `LOST` status.
- Serials and reels from a reversed delivery are soft-deleted and the unique index becomes partial.
- Serial and MAC edits are allowed in any status and audited.
- Duplicate rule needs all three fields; no weak "name only" match.
- Zero stock means no stock and at least one past movement; low stock needs a reorder level.
- Overview exceptions are the two derivable ones; nothing is shown that the system does not store.
- Order: PR 1, then PR 3, then PR 2, then PR 4. PR 3 is small and needs no migration.
- A fourth PR exists for the docs and harness.

## Settled after the builder check

Answered by the code (`warehouse.service.ts`, `stock.ts`, `schema.prisma`):
- **Transfer lines.** The movement `sourceType` is `'TRANSFER'`. A transfer posts a `TRANSFER_OUT` and a `TRANSFER_IN` per item, so the detail view lists the `TRANSFER_OUT` rows as the lines and shows each item once, with its from and to location.
- **On hand.** On hand means the stock balance. It is the same number as `GET /stock/summary`'s `usable`. A written-off serial posts `-1`, so balance and the count of `GOOD` serials agree by construction. `DEFECTIVE`, `PULLED_OUT`, `TERMINATED` and `INSTALLED` serials are counted separately, as in the summary today.
- **Compound keys.** Nothing in `apps/api/src` uses the Prisma compound unique keys for serials or reels, so replacing them with partial unique indexes in migration SQL breaks no lookup. The designed importers rely on a source identity per row, not on these keys.

Calls I made:
- **Reversal lines.** A reversal reads the delivery's own movements (`sourceType = 'DELIVERY'`, `sourceId`), which carry the serial and reel ids. No `delivery_id` column and no backfill. A serial or reel is reversible only if it is `GOOD` at the delivery's location **and has no movement other than this delivery's**, so one that was transferred away and back is blocked, not guessed at.
- **Soft-deleted rows.** Soft-deleted serials and reels are hidden from Stock, Serials & reels, lookups and pickers. They stay visible through Movements and the delivery sheet, which link by id.
- **Zero stock.** Zero means an active material with no stock in warehouse locations that has at least one delivery movement not covered by a reversal. A reversed wrong delivery alone does not flag it.
- **Low stock.** Low means total usable stock across warehouse-type locations is at or below the reorder level. Crew holdings are shown in Stock by location but do not count toward low stock. For reels the level is in meters and is compared to the balance in meters. A per-location reorder level is not built.
- **Serial number edit.** Changing a serial **number** is refused while the serial is installed or referenced by a job order (`modem_serial_id`, `bundle_box_serial_id`), because the job order keeps a text copy (`modem_serial_number`) that would disagree. The error tells the user to correct the job order's serial instead. A **MAC** edit is allowed in any status, because no other table copies it.
- **Legacy reports.** If the audits cannot define the three, PR 2 ships only `inventory_summary`, the declaration exports and IBAS XLSX.

## Settled after the plans (22 December 2026)

- **Sales Agent and "Use this customer".** Access rules do not change. For a match the agent cannot open, the dialog says they may not have access and offers "Save as new anyway".
- **Declaration summary.** One row per tool.
- **Dashboard gate.** The Overview follows the repo: `REPORTS` read plus read access to the warehouse module, as the other dashboards do. This replaces "gated by the Warehouse module read permission" above.
- **Legacy reports.** Expected to come back as not built, because the audits give no columns. A column specification goes to the owner first.
- **Execution.** Subagent-driven, in the order PR 1, PR 3, PR 2, PR 4.

## Left to the builder

File and component names, test fixtures, exact column order and labels, empty-state wording, query shapes, down scripts for the migrations, and the final column list of each new report.
