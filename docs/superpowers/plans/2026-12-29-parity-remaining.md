# Legacy-parity remainder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Close the doable items left after PR 1 to PR 4, in three PRs, each reviewed by a fresh-context reviewer before merge.

**Architecture:** Extend existing services only. No new dependency. Data work only on `nexus_test`.

**Spec:** [legacy-parity gaps design](../specs/2026-12-22-legacy-parity-gaps-design.md), [decision 0015](../../decisions/0015-stock-corrections.md), [decision 0007](../../decisions/0007-customer-identity.md), Remaining lists in [PROGRESS-REPORT.md](../../plan/PROGRESS-REPORT.md).

## Global Constraints

- Stock changes go through `move()`; no hard deletes; every new endpoint has `@Roles()`; tenant scope from the caller.
- Migrations through `prisma migrate diff`, each with `down.sql`, applied to `nexus_test` only.
- Test first; real PostgreSQL for permissions, tenancy, rules and concurrency.
- Record only verified results.

## Review Focus

- A restore of a serial that is not DEFECTIVE, is installed, or is in another tenant is refused (409/404).
- Two concurrent restores of one serial: one wins, the other gets 409.
- A transfer and a usage that lock the same rows in opposite order return 409, never 500.
- An XLSX string containing `_x0000_`, a lone surrogate escape or a literal `_x005F_x0041_` must not turn into a control or invalid character.
- A duplicate check whose token refresh exceeds 5 seconds still lets the save through.

## PR 5: warehouse (`feat/parity-pr5-warehouse-restore-and-409`)

### Task 1: Restore a written-off serial (`SERIAL_RESTORE`)
- Files: `apps/api/prisma/schema.prisma` (`AdjustmentKind.SERIAL_RESTORE`), two migrations (add enum value; replace `stock_adjustments_kind_shape` CHECK, split because a new enum value cannot be used in the transaction that adds it), `packages/shared/src/warehouse.ts` + `labels.ts`, `warehouse.dto.ts`, `warehouse.service.ts`, `adjust-dialog.tsx`, `test/warehouse.e2e-spec.ts`, browser spec, decision 0015.
- Rule: DEFECTIVE serial with a location, not deleted, tenant-scoped, becomes GOOD at its current location, posts +1 through `move()`, requires `reason`; conditional update so a concurrent change is 409; adjustment row records the serial. Same roles as write-off.
- [ ] Failing e2e: restore after write-off returns stock to GOOD and +1; non-DEFECTIVE 409; unknown or other-tenant 404; missing reason 400; viewer 403; concurrent double restore (one 201, one 409); the serial can be written off again.
- [ ] Migrations, enum, DTO field rules, service `restoreSerial`, labels.
- [ ] Web: "Restore serial" kind in the adjust dialog, offered on a DEFECTIVE serial; Playwright in light and dark with keyboard and focus.

### Task 2: Lock-order conflicts become 409
- Files: `warehouse.service.ts` (transfer, encodeUsage, reverseUsage, adjust paths), `common/errors.ts` helper, e2e concurrency tests.
- Postgres `40P01` (deadlock) and `40001` surface through Prisma as `P2034`; map both to `ConflictException('Another stock change was in progress; retry')` in one helper used by every `$transaction` in the service.
- [ ] Failing test that forces opposite lock order (transfer with items A,B against transfer B,A, and usage against reel correction), asserts no 500.
- [ ] Helper and wiring; tests pass.

## PR 6: customers and IBAS (`feat/parity-pr6-duplicate-and-xlsx`)

### Task 3: Duplicate check timeout covers token refresh; middle-name and spacing rule
- Files: `apps/web` duplicate check caller, `customers.service.ts` normalization, `docs/decisions/0007-customer-identity.md`, tests.
- [ ] Failing browser/unit test: refresh slower than 5 s, then save goes through.
- [ ] Ruling recorded in 0007 (see Rulings below), with unit and e2e tests.

### Task 4: XLSX `_xHHHH_` decoding and CSV/XLSX row-hash parity
- Files: `collections/ibas-xlsx.ts`, `ibas-xlsx.spec.ts`, row hash in `ibas-csv.ts` or service.
- [ ] Failing unit tests for decoding, `_x0000_`, lone surrogates (kept literal), escaped `_x005F_`; and CSV vs XLSX of the same file give equal row hashes (numbers normalized, `100.50` equals `100.5`).

### Task 5: Review nits from the progress report
- Re-check after a sent lead on re-save; Sales Agent match message; edit-customer duplicate check is recorded as a ruling, not built unless small.

## PR 7: docs (`docs/parity-staging-checklist`)

### Task 6: Staging-rehearsal checklist for PR 1 to PR 3 (and PR 5 to PR 6), open questions, PROGRESS-REPORT and LEGACY-PARITY updates with verified results only.

## Rulings (decided here, recorded in the decision files)

- Restore is its own kind, not an edit of the write-off; history stays.
- Name matching: collapse repeated whitespace, trim, case-fold; `MA. TERESA` and `MA TERESA` match after punctuation (periods) are removed. Middle name stays out of the key (as shipped); the owner can add it later through decision 0007.
- Unbuilt, recorded as open: snapshot importers, NAP map, three legacy reports.
