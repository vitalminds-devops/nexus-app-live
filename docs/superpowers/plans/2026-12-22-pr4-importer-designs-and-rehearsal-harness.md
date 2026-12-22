# PR 4: Importer designs and rehearsal harness

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkboxes (`- [ ]`). Tasks 1 to 3 are documents, Tasks 4 to 7 are test-first code, Task 8 is docs bookkeeping.

**Goal:** Close Goal 7 of the legacy parity design: three design documents (stock opening-balance importer, customer merge importer, NAP registry) and a no-write rehearsal harness that applies the stock and customer-merge mapping rules to a snapshot export and prints a reconciliation report.

**Architecture:** Pure functions over parsed rows (`stock-rules.ts`, `customer-merge.ts`, `report.ts`) plus a thin CLI that reads CSV files and prints to stdout. No Prisma client, no database, no file writes. Mapping rules that depend on unknown legacy value lists are inputs (a JSON map file), never guesses. The designs, not the harness, are the product; the harness proves the rules on synthetic data only.

**Tech Stack:** TypeScript ESM (relative imports end in `.js`), Vitest (`**/*.spec.ts`, colocated), existing `parseCsv` from `apps/api/src/collections/ibas-csv.ts`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-legacy-parity-gaps-design.md`, "PR 4 (docs and harness)", Goal 7, Non-goals, Constraints.

## Spec conflicts (found in the repo)

1. **Decision 0007 contradicts itself.** Merge step 3 says Inventory subscribers match "by `account_number`, else exact normalized name", then "never auto-merged by name alone". The spec says no auto-merge by name alone. The harness and design treat a name-only match as a **candidate**, never a merge, and flag `needs_review` (Q-new-1 below).
2. **No opening movement type exists.** `MovementType` in `schema.prisma` has `DELIVERY, TRANSFER_OUT, TRANSFER_IN, USAGE, USAGE_REVERSAL, PULL_OUT, TERMINATION, ADJUSTMENT` (the DELIVERY_REVERSAL value is PR 1). WAREHOUSE-CUTOVER.md requires "one traceable opening movement". The design must choose between a new `OPENING` value (additive migration, outside this PR) or `ADJUSTMENT` with `source_type = 'OPENING_IMPORT'`. PR 4 adds no migration.
3. **No unique key can make an opening import idempotent.** `stock_movements.source_id` is a non-null UUID with only a non-unique index on `(source_type, source_id)`. The design therefore uses `legacy_id_map` (unique on `system, legacy_table, legacy_id`) as the replay guard, with the movement id as `nexus_id`. Note that table's unique index omits `tenant_id` even though the column exists; that matches decision 0010 and is fine for one home organization, but the design must say so.
4. **Customer name shape.** `customers.first_name` and `last_name` are required; legacy Inventory subscribers have one `name` column. The design must state the split rule or park it as an open question.
5. **Audit column limits.** The Inventory core tables have no DDL in the repo (`docs/audit/inventory/DATABASE.md` provenance warning); column names come from model `$fillable`. Fixtures are "audit-shaped" and prove the rules only. `materials.type`, `materials.status`, `sn_status` and subscriber codes are unknown lists.
6. **Shared normalizer.** The spec puts the duplicate-check normalizer in `packages/shared` in PR 3 (ordered before PR 4). I could not verify its export name. Task 6 must import it if PR 3 has merged, otherwise write a local copy marked `shortcut: replace with the @nexus/shared normalizer`.

## Global constraints (copied from the spec and CLAUDE.md)

- Non-goals: no production importer, no loading of legacy data, no NAP registry, map or import built. Harness writes nothing to tenant tables and does no database write.
- The harness does not claim real values: `sn_status`, `materials.type/status`, subscriber codes stay open questions until a snapshot exists.
- Anti-goals: no invented report columns, no new UI dependency, no edit of `components/ui/*`.
- A map component is a new UI dependency and an **owner escalation** (CLAUDE.md). The NAP design must present the no-new-dependency alternative.
- Decision 0007 merge order: CRM `subscribers`, then CRM `clients` (match by `account_number`, else `PROSPECT`), then Inventory `subscribers` (match by `account_number`, else `needs_review`, never auto-merged by name alone). Crosswalk is `legacy_id_map` (decision 0010). Naive legacy times are `Asia/Manila`; zero or unparseable dates become NULL and are listed.
- Stock (decisions 0008, WAREHOUSE-CUTOVER): one opening movement and balance per approved positive material and location, atomic, stable source identity, balances `>= 0`, only `GOOD` serials at stock locations count, `main` becomes a real `WAREHOUSE` row, reel check `total > 0` and `0 <= remaining <= total`.
- Home organization scoping per `docs/plan/DATA-MAPPING.md` section 1.1.
- ESM relative imports end in `.js`. Colocated `*.spec.ts`. `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Record only verified results in the progress report.
- No hard-coded tenant names. Script convention verified: `apps/api/src/scripts/*.ts`, built by `nest build` (`tsconfig.build.json` excludes `*spec.ts`), run as `node dist/scripts/<name>.js` through an `apps/api/package.json` script. Existing scripts have no tests; spec files elsewhere are colocated (for example `collections/ibas-csv.spec.ts`).

## Review Focus (each pinned by a test)

1. **Replay double-counts stock.** Source identity must be stable across reordered input and reruns. Pinned in Task 5 (`opening keys are stable and replay adds nothing`).
2. **A control check passes silently.** Balance versus GOOD serial count, reel balance versus remaining meters, and the `system_inventory` ledger sum must each fail on a crafted mismatch, and must not count `INSTALLED` or non-`GOOD` serials. Pinned in Task 5.
3. **Name-only auto-merge.** An Inventory subscriber with the same name but a different or missing account number is never merged. Pinned in Task 6.
4. **Rows vanish from the report.** For every table, `input = accepted + rejected + needs_review (+ merged)`, and unmapped enumerations are rejected, not guessed. Pinned in Task 7 (`counts reconcile`).
5. **The harness writes or talks to a database, or reads as real.** Pinned in Task 7 (`no-write guard` reads the harness source and fails on Prisma, `pg`, `generated/prisma` or fs write calls; report banner states "synthetic rules rehearsal, not real data" unless `--snapshot-label` is given).

## File structure

| File | Purpose |
|---|---|
| `docs/plan/STOCK-OPENING-IMPORTER.md` | Design (Task 1) |
| `docs/plan/CUSTOMER-MERGE-IMPORTER.md` | Design (Task 2) |
| `docs/plan/NAP-REGISTRY.md` | Design (Task 3) |
| `apps/api/src/scripts/rehearsal/types.ts` | Row and result types, `LegacyMap` config type |
| `apps/api/src/scripts/rehearsal/fixtures.ts` | Synthetic audit-shaped rows used by specs only |
| `apps/api/src/scripts/rehearsal/stock-rules.ts` + `.spec.ts` | Pure stock mapping, opening lines, control checks |
| `apps/api/src/scripts/rehearsal/customer-merge.ts` + `.spec.ts` | Pure merge in decision 0007 order, crosswalk entries |
| `apps/api/src/scripts/rehearsal/report.ts` + `.spec.ts` | Report model and text rendering, row accounting, no-write guard |
| `apps/api/src/scripts/rehearsal/snapshot.ts` + `.spec.ts` | CSV text to typed rows by header |
| `apps/api/src/scripts/rehearse-legacy-import.ts` | Thin CLI (reads a directory of CSVs and an optional map JSON, prints) |
| `apps/api/package.json` | Add `"rehearse-legacy-import": "node dist/scripts/rehearse-legacy-import.js"` |
| `docs/plan/PROGRESS-REPORT.md`, `docs/plan/LEGACY-PARITY.md`, `docs/plan/WAREHOUSE-CUTOVER.md` | Task 8 |

---

## Task 1: Stock opening-balance importer design

**Files:** Create `docs/plan/STOCK-OPENING-IMPORTER.md`.

**Interfaces:** Consumes nothing. Produces the design the harness (Tasks 4 to 7) implements; the document names the harness functions it relies on.

The document must contain these sections, each citing its source lines:

- [ ] **Purpose and scope.** Home organization only. Source: WAREHOUSE-CUTOVER.md "Stock import requirements" first paragraph, DATA-MAPPING.md 1.1, decision 0012 lines 24-25 and 32.
- [ ] **Source tables and fields.** `materials` (`code`, `unit_id`, `category_id`, `type`, `status`, `system_inventory`, `available_for_request`), `allocations` (`location_id`, `material_code`, `quantity`), `locations`, `serials` (`serial_no`, `mac_address`, `status`, `location`), `reels` (`reel_no`, `serial_no`, `total_meter`, `remaining_meter`, `location`). Source: `docs/audit/inventory/DATABASE.md` lines 31-61 (state the provenance warning at line 5: DDL missing), 161 (`serials.location` mixes ids with `main` and `installed`), 177 (status literals).
- [ ] **Mapping rules.** Table copied from the WAREHOUSE-CUTOVER.md table and "Serial status authority" (`Good`, `Defective`, `Pulled Out`, `Terminated Subscriber`; `installed` to `INSTALLED` with null location; anything else `needs_review`), decision 0008 (movement ledger, balance `>= 0`, `main` to a `WAREHOUSE` row), and the Nexus schema (`MaterialKind`, `Serial`, `Reel`, `StockBalance`, `StockMovement`). Opening balance source: main from `available_for_request`, others from `allocations.quantity`, control against `system_inventory`.
- [ ] **Opening movement and idempotency.** One movement per approved positive pair, atomic with the balance through `move()` in `apps/api/src/warehouse/stock.ts`. Stable source identity = `OPENING|<lowercased material code>|<location legacy key>`, recorded in `legacy_id_map` (`system INVENTORY`, `legacy_table 'stock_opening'`, `nexus_id` = movement id), whose unique key blocks a second run. Present both movement-type options from Spec conflict 2 and ask. Zero balances get no row (decision 0008: "created on first movement").
- [ ] **Reconciliation controls.** Four from WAREHOUSE-CUTOVER.md: ledger sum versus balance versus approved amount versus stock view; `available_for_request + sum(allocations)` versus `system_inventory`; serialized balance versus count of GOOD serials; reel balance versus sum of remaining meters. Report categories: negative, missing, duplicate, out of range, conflicting.
- [ ] **Not imported / double-count rule.** Historical documents and usage are not replayed; encoded job orders must not draw stock again (WAREHOUSE-CUTOVER.md closing paragraph of the table section). Serial history before cutover is not reconstructed (decision 0008 Consequences).
- [ ] **What a legacy snapshot must provide.** Consistent copy scoped to the home organization, CSV per table above with header names, a profile of distinct `materials.type`, `materials.status`, `serials.status`, `serials.location`, `modem_pull_out.sn_status`, `terminated_subscribers.sn_status`, `used_materials.oldSN_status/newSN_status` with row counts (WAREHOUSE-CUTOVER.md "Serial status authority" second paragraph), row counts per table, and the `locations` to crew links.
- [ ] **Open questions.** Q-stock-1 `materials.type`/`status` value lists. Q-stock-2 `sn_status` values and dispositions. Q-stock-3 movement type (Spec conflict 2). Q-stock-4 are tool and declaration balances in scope. Q-stock-5 `installed` reels. Q-stock-6 whether to load legacy stock at all, given `PROGRESS-REPORT.md` says the first tenant starts clean and `LEGACY-PARITY.md` open question on "clean database or load stock". Q-stock-7 fractional legacy quantities (Nexus `quantity` is `Int`), handling proposed: reject.
- [ ] Commit: `docs(plan): stock opening-balance importer design`.

## Task 2: Customer merge importer design

**Files:** Create `docs/plan/CUSTOMER-MERGE-IMPORTER.md`.

**Interfaces:** Produces the design for Task 6.

Must contain:

- [ ] **Sources and target.** CRM `subscribers` (DDL per BUSINESS-CENTER-CUTOVER.md "Subscriber identity and status"), CRM `clients` (`docs/audit/crm/DATABASE.md` line 53), Inventory local `subscribers` (`docs/audit/inventory/DATABASE.md` line 48, section 8 #4-5, `TECHNICAL-DEBT.md` P1-14). Target: `customers` (schema line 417, including existing `needs_review` and `account_number` partial unique).
- [ ] **Merge order and rules.** Decision 0007 "Import merge order", with the correction from Spec conflict 1: Inventory name-only matches are candidates for review, not merges. Include the duplicate-key rules (account number compared trimmed and case-insensitively; same account with conflicting names is `needs_review`) and the existing-Nexus-customer case (rows already in Nexus are not overwritten).
- [ ] **Crosswalk.** Entries in `legacy_id_map` per decision 0010: one per imported legacy row (`system CRM`, `legacy_table 'subscribers' | 'clients'`; `system INVENTORY`, `legacy_table 'subscribers'`), a merged customer gets two or three entries. Audit columns point to the per-tenant `legacy-import` system user; legacy dates read as Asia/Manila (0010).
- [ ] **Status mapping.** `ACT` to `ACTIVE`, `ADS`, `PDS` kept, others unmapped (BUSINESS-CENTER-CUTOVER.md line 37); unmapped codes give `needs_review` and a value profile. Name split (Spec conflict 4).
- [ ] **needs_review workflow.** Who clears it and where (an owner question), and that the count gates cutover (0007 Consequences).
- [ ] **What a snapshot must provide.** The three tables with headers, `subscribers.client_id`, `subscribers.subscriber_status_code` distinct values and counts, account-number overlap counts, count of Inventory subscribers (claimed 17.3k, unverified: DATABASE.md section 8 #13).
- [ ] **Open questions.** Q0007-1 (status codes `APL`, `CNL`, `DEA`, null), Q0007-2 (a client linked to more than one subscriber; if yes, customer and account become two tables, which changes the target), Q-new-1 (exact normalized name match in step 3: review or merge; decision text conflicts), Q-new-2 (name split), Q-new-3 (who clears `needs_review`).
- [ ] Commit: `docs(plan): customer merge importer design`.

## Task 3: NAP registry design

**Files:** Create `docs/plan/NAP-REGISTRY.md`.

**Interfaces:** Standalone. Refers to existing job-order `nap_code`, `actual_nap_code`, `nap_port_number` (schema lines 517-519), `TerminatedSubscriberRecovery.nap_code` (line 1403) and the existing outages module.

Must contain:

- [ ] **Legacy behavior.** `docs/audit/crm/FEATURES.md` F18 (lines 173-179): registry, Leaflet map with clustering, unauthenticated `/api/geocode` proxy to Nominatim, CSV/XLSX import row by row with no dedup, `.xls` unreadable, no FKs. `DATABASE.md` line 65 (fields), line 151 (inferred link `nap_ports.lcp_id`), line 216 (hard deletes), line 197 (`imported_by`).
- [ ] **Fields and schema.** A tenant-owned `nap_ports` table with the F18 fields (`region, province, municipality, barangay, subdivision, olt_code, lcp_id, poi_name, longitude, latitude, rfs_date, deployed_ports`), UUID PK, the five audit columns, `deleted_at`, `tenant_id`; natural key `(tenant_id, lcp_id)` partial unique where not deleted (fixes "no natural-key UNIQUE"). PSGC codes reuse the existing location codes if the owner wants them (open question). Coordinates validated numeric ranges. Source line: CRM DATABASE.md line 65.
- [ ] **Tenant scoping and permissions.** Guard and `@Permission` pattern per CLAUDE.md rules; roles that used it in the legacy (FEATURES.md line 40: Adm/Dsp/BC/CX/SAd/OMD) mapped to Nexus roles by proposal; writes limited, tenant never taken from the client.
- [ ] **Screens.** List with filters and search, detail sheet, create and edit form, soft delete, in the incumbent Operate-mode surface and DESIGN-SYSTEM.md; a navigation change, so owner approval.
- [ ] **Import.** CSV and XLSX via the existing `exceljs` and the `ibas-csv.ts` shared-parser pattern; all-or-nothing validation, row cap, dedup by `lcp_id`, report of rejected rows; never `.xls`; uploaded files private.
- [ ] **Links.** Job order picks a NAP by `lcp_id` (keeps `nap_code` text as today, adds nullable `nap_port_id` only if the owner agrees), outage gets an optional affected-NAP link (LEGACY-PARITY.md row F19 says the free-text affected NAP was dropped); technical log link. Show each as an option, not a decision.
- [ ] **Map options (escalation).** Option A, no new dependency: a "View on map" link out to an external map by coordinates (a plain anchor, no embedded tiles, no geocode proxy, so the unauthenticated proxy defect is not carried over). Option B: an embedded map needs a new UI dependency (Leaflet in the legacy), which CLAUDE.md lists as an owner escalation along with governance exceptions (`apps/web/ui-governance.json`). State the question to the owner: approve a map dependency or choose A. Geocoding is out of scope either way.
- [ ] **What a snapshot must provide.** CRM `nap_ports` export (counts, duplicate `lcp_id` count, coordinate validity, null coordinate count), the distinct values in the four NAP code columns (DATABASE.md line 151) to measure orphan codes.
- [ ] **Open questions.** Q-nap-1 map dependency or link out. Q-nap-2 link NAPs to job orders and outages or keep free text. Q-nap-3 who may edit the registry. Q-nap-4 PSGC codes versus text. Q-nap-5 is the import needed at launch, given the first tenant starts clean.
- [ ] Commit: `docs(plan): NAP registry design`.

## Task 4: Types and snapshot reader (test first)

**Files:** Create `apps/api/src/scripts/rehearsal/types.ts`, `snapshot.ts`, `snapshot.spec.ts`.

**Interfaces:**
Produces
```ts
// types.ts
export type Row = Record<string, string>;          // header name -> raw cell, trimmed
export interface LegacyMap {                        // supplied by the owner; nothing is guessed
  materialType: Record<string, 'SERIALIZED' | 'REEL' | 'BULK'>;   // keys lower-cased raw values
  materialActive: Record<string, boolean>;
  subscriberStatus: Record<string, 'ACTIVE' | 'ADS' | 'PDS' | 'TERMINATED' | 'PROSPECT'>;
  mainLocationId: string;                           // legacy location key that 'main' is merged into, if any
}
export interface Rejection { table: string; key: string; reason: string }
// snapshot.ts
export function rowsFromCsv(text: string, required: string[]): { rows: Row[]; missing: string[] };
```
Consumes `parseCsv(text: string): string[][]` from `../../collections/ibas-csv.js` (verify at execution that importing it does not require a database; it only uses `Prisma.Decimal` as a type for `netAmount`).

- [ ] Step 1: write `snapshot.spec.ts`: header matched case-insensitively and trimmed; missing required headers are returned in `missing` (not thrown); blank lines skipped; quoted comma preserved; short rows padded with empty strings. Run `pnpm --filter @nexus/api exec vitest run src/scripts/rehearsal/snapshot.spec.ts`, expect fail.
- [ ] Step 2: implement `rowsFromCsv` over `parseCsv`. Run, expect pass.
- [ ] Step 3: commit `feat(api): rehearsal snapshot reader`.

## Task 5: Stock rules (test first)

**Files:** Create `fixtures.ts`, `stock-rules.ts`, `stock-rules.spec.ts` in `apps/api/src/scripts/rehearsal/`.

**Interfaces:**
Consumes `Row`, `LegacyMap`, `Rejection` (Task 4).
Produces
```ts
export interface OpeningLine { sourceKey: string; materialCode: string; locationKey: string; quantity: number }
export interface StockResult {
  lines: OpeningLine[];              // approved positive pairs only
  rejected: Rejection[];             // reasons: UNMAPPED_TYPE, NEGATIVE, NON_INTEGER, MISSING_REF, DUPLICATE_PAIR, REEL_OUT_OF_RANGE, DUPLICATE_SERIAL, DUPLICATE_MAC, DUPLICATE_REEL
  needsReview: Rejection[];          // unrecognized serial status/location combination, serial 'installed' with unusable status, 'installed' reel
  controls: ControlCheck[];
  counts: Record<'materials'|'locations'|'allocations'|'serials'|'reels', { input: number; accepted: number; rejected: number; review: number }>;
}
export interface ControlCheck { name: 'SYSTEM_INVENTORY_SUM' | 'SERIAL_COUNT' | 'REEL_METERS' | 'LEDGER_SUM'; key: string; expected: number; actual: number; ok: boolean }
export function applyStockRules(input: { materials: Row[]; allocations: Row[]; serials: Row[]; reels: Row[]; locations: Row[] }, map: LegacyMap): StockResult;
export function replay(lines: OpeningLine[], existingKeys: Set<string>): { added: OpeningLine[]; skipped: OpeningLine[] };
```
Key format: `OPENING|<material code lower-cased>|<location key>` where `main` is `map.mainLocationId`.

- [ ] Step 1: write the failing specs, built from `fixtures.ts` (synthetic, labelled in a header comment: "Synthetic rows shaped from docs/audit/inventory/DATABASE.md. They prove the rules, not real data."):
  - serialized, reel and bulk materials each map through `map.materialType`; an unmapped `type` rejects the material with `UNMAPPED_TYPE` and its balances with `MISSING_REF`.
  - main balance from `available_for_request`, other locations from `allocations.quantity`; zero produces no line; negative, fractional and duplicate pairs rejected.
  - **SYSTEM_INVENTORY_SUM** fails when `available_for_request + sum(allocations)` differs from `system_inventory`.
  - **SERIAL_COUNT**: balance 3 with 2 `Good` serials at that location fails; an `installed` serial and a `Defective` serial at the same location are not counted (Review Focus 2).
  - **REEL_METERS**: balance versus the sum of `remaining_meter`; `remaining > total`, `total = 0` rejected; `installed` reel goes to needs-review.
  - case-insensitive duplicate serial per material and duplicate non-null MAC rejected; serial literals map per WAREHOUSE-CUTOVER.md, unknown combination goes to needs-review.
  - **`opening keys are stable and replay adds nothing`** (Review Focus 1): shuffled input gives the same `sourceKey` set; `replay(lines, new Set(keys))` returns `added = []`; **LEDGER_SUM** check equals approved quantity per pair after one replay and after two.
  - counts: `input = accepted + rejected + review` per table.
- [ ] Step 2: run, expect fail. Step 3: implement `applyStockRules` and `replay` as pure functions (no I/O, no Date.now, no Math.random). Step 4: run, expect pass. Step 5: commit `feat(api): rehearsal stock rules`.

## Task 6: Customer merge rules (test first)

**Files:** Create `customer-merge.ts`, `customer-merge.spec.ts` in the same folder; extend `fixtures.ts`.

**Interfaces:**
Consumes `Row`, `LegacyMap`, `Rejection`. Normalizer: from `@nexus/shared` if PR 3 merged (verify name with `grep -rn "normalize" packages/shared/src`), else a local `normalizeName(s)` (lower-case, strip accents and punctuation, collapse spaces) and `normalizeAccount(s)` (trim, lower-case), marked as a shortcut.
Produces
```ts
export interface MergedCustomer { key: string; status: string; needsReview: boolean; reasons: string[];
  sources: { system: 'CRM' | 'INVENTORY'; table: 'subscribers' | 'clients'; id: string }[]; candidateKeys: string[] }
export interface MergeResult { customers: MergedCustomer[]; crosswalk: { system: string; table: string; id: string; customerKey: string }[];
  rejected: Rejection[]; statusProfile: Record<string, number>; clientsWithManySubscribers: string[];
  counts: Record<'crmSubscribers'|'crmClients'|'invSubscribers', { input: number; created: number; merged: number; rejected: number; review: number }> }
export function mergeCustomers(input: { crmSubscribers: Row[]; crmClients: Row[]; invSubscribers: Row[] }, map: LegacyMap): MergeResult;
```
Row headers (audit-shaped): CRM subscribers `id, client_id, acctno or account_number, subscriber_status_code, name...` (verify the exact column spelling in `docs/audit/crm/DATABASE.md` and BUSINESS-CENTER-CUTOVER.md before writing fixtures; record any column that is only inferred); clients `id, first_name, last_name, birthday, contact_number, account_number`; Inventory subscribers `id, account_number, name, status`.

- [ ] Step 1: failing specs:
  - step order: subscribers first; a client with a matching account number merges (two crosswalk entries, one customer); a client without a match becomes `PROSPECT`.
  - account comparison trims and ignores case; blank account never matches.
  - **Inventory name-only match is not merged** (Review Focus 3): customer count unchanged except the new row, which has `needsReview = true`, `reasons` contains `NAME_ONLY_CANDIDATE` and `candidateKeys` names the existing customer. Inventory row with a matching account merges; with no match at all it is imported with `needsReview = true`.
  - same account, conflicting normalized names across sources gives `needsReview`.
  - unmapped subscriber status (`APL`, `CNL`, `DEA`, null, other) gives `needsReview` and shows in `statusProfile` with raw value and count; nothing is silently mapped.
  - a client referenced by two subscribers is listed in `clientsWithManySubscribers` (Q0007-2 evidence).
  - `counts` reconcile: `input = created + merged + rejected` for each source.
- [ ] Step 2: run, expect fail. Step 3: implement pure. Step 4: pass. Step 5: commit `feat(api): rehearsal customer merge rules`.

## Task 7: Report, CLI and no-write guard (test first)

**Files:** Create `report.ts`, `report.spec.ts`, `apps/api/src/scripts/rehearse-legacy-import.ts`; modify `apps/api/package.json`.

**Interfaces:**
Consumes `StockResult`, `MergeResult`.
Produces
```ts
export interface Reconciliation { banner: string; sections: { title: string; lines: string[] }[]; failures: number }
export function buildReport(stock: StockResult | null, merge: MergeResult | null, opts: { snapshotLabel?: string }): Reconciliation;
export function renderReport(r: Reconciliation): string;
```
CLI usage: `node dist/scripts/rehearse-legacy-import.js --dir <folder of CSVs> [--map <json>] [--snapshot-label <text>]`. Expected files: `materials.csv, allocations.csv, locations.csv, serials.csv, reels.csv, crm_subscribers.csv, crm_clients.csv, inv_subscribers.csv`. A missing file or required header is reported and skips that rule set. Exit code 1 on unreadable input or a missing `--map` entry the data needs; failing control checks print and set `failures`, exit code 0 (a rehearsal result is a finding, not a crash). Output goes to stdout only.

- [ ] Step 1: failing `report.spec.ts`: sections for counts, rejected rows with reasons, needs-review rows, the four control checks with expected versus actual; **`counts reconcile`** asserts the invariant for every table of a fixture run (Review Focus 4); banner says "synthetic rules rehearsal, not real data" without a label and shows the label when given; failures count equals the number of `ok = false` controls.
- [ ] Step 2: failing **no-write guard** test (Review Focus 5): read every `.ts` under `apps/api/src/scripts/rehearsal/` and `rehearse-legacy-import.ts` (excluding `*.spec.ts`) with `node:fs` and assert none matches `/generated\/prisma|@prisma|PrismaClient|from 'pg'|writeFile|appendFile|createWriteStream|rm\(|unlink/`.
- [ ] Step 3: implement `report.ts`, the CLI (reads with `readFile`, prints with `console.log`), and the package script `"rehearse-legacy-import": "node dist/scripts/rehearse-legacy-import.js"`.
- [ ] Step 4: run `pnpm --filter @nexus/api exec vitest run src/scripts/rehearsal`, then `pnpm --filter @nexus/api typecheck`, `pnpm lint`. Run the built CLI once against a temp folder of fixture CSVs written under the scratchpad directory (not committed) and keep the actual output for Task 8. Commit `feat(api): rehearsal harness CLI and report`.

## Task 8: Docs and progress

**Files:** Modify `docs/plan/PROGRESS-REPORT.md`, `docs/plan/LEGACY-PARITY.md`, `docs/plan/WAREHOUSE-CUTOVER.md`; optionally one pointer line in decision 0007 under "Questions for you" (leave its status line alone).

- [ ] Step 1: `LEGACY-PARITY.md`: update the rows "Opening stock from the legacy system" (line 101), "Importing legacy users, customers, job orders and files" (line 62), "F18 NAP registry, map and import" (line 46) and "F14 NAP audit and ports" (line 95): status stays DEFERRED, add links to the three designs and the harness, and state that the harness runs on synthetic data only. Update the "As of" date only if other rows changed in the same PR.
- [ ] Step 2: `WAREHOUSE-CUTOVER.md`: where it says the importer and rehearsal are "pending", say the design and a no-write rule harness exist, and the importer and the real-snapshot rehearsal are still pending.
- [ ] Step 3: `PROGRESS-REPORT.md`: new dated entry (status date updated per CLAUDE.md) that lists what was added and what was verified: the exact Vitest, typecheck and lint results copied from real runs, the harness output from Task 7 labelled synthetic, the open questions (Q0007-1, Q0007-2, Q-new-1..3, Q-stock-1..7, Q-nap-1..5) and remaining launch work (snapshot, production importer, NAP build and the map escalation). Do not write hosted check or merge results; those go to a docs-only follow-up PR.
- [ ] Step 4: run `pnpm lint && pnpm typecheck && pnpm test`; note any failure honestly. Commit `docs: record importer designs and rehearsal harness`.
