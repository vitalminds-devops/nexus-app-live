# Phase 4 Warehouse Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Restore installation provenance through swap reversal, serialize conflicting installed-unit transitions, and publish declarations atomically with their evidence.

**Architecture:** Keep usage, serial changes, and balance changes in the existing movement transaction. Record the previous installation on the zero-quantity swap movement and condition the transition on the installation read by that transaction. Use the private file service and commit declaration and file metadata together, with a transaction lock to resolve ambiguous commits before compensating.

**Tech Stack:** NestJS, Prisma, PostgreSQL, Vitest, Playwright, GitHub Actions, Compose and MinIO.

**Spec:** [Phase re-audit findings](../../../PHASE-RE-AUDIT.md), [ADR 0008](../../decisions/0008-inventory-stock-model.md), and [Warehouse usage design](../specs/2026-11-24-warehouse-usage-tab-design.md).

## Global constraints

- Preserve ADR 0008 balances and append-only movement history, tenant and role boundaries, and all seven rehearsals.
- Keep historical audits intact and avoid guessing prior assignments. Keep legacy declaration replay tokens deferred.
- Use disposable database and file storage. Commit on `fix/phase-4-warehouse-integrity`.

## Review focus

- Distinguish an installed serial with a known null job order from a pre-deploy movement with unknown assignment.
- Assert the losing swap rolls back its own replacement, including its previously written stock and usage.
- Cover both race winner orders for swaps against recovery, and swaps drawing on the same location balance.
- Refuse swaps that consume a serial being installed in the same request, and historical reversals that have lost the replaced serial reference.
- Exercise a storage write that saves bytes and then fails and a database commit that succeeds after the caller loses its acknowledgement.

## Task 1 — Restore installation provenance and protect transitions

**Files:** `apps/api/test/warehouse.e2e-spec.ts`, `apps/api/src/warehouse/warehouse.service.ts`, `apps/api/src/warehouse/stock.ts`, and `apps/api/prisma/{schema.prisma,migrations/}`.

- [x] Extend “checks stock at the location and returns a replaced unit as defective” with the exact fourth POST. Expect HTTP 200, both serials GOOD at the crew, balance 2, and exact USAGE / PULL_OUT / USAGE_REVERSAL rows.
- [x] Add “allows only the first transition to commit” for replacement versus replacement and versus termination recovery. Lock the installed row in a test PostgreSQL transaction and observe both API transitions waiting before releasing it. Put candidates in separate stock locations, then repeat both swaps with the same locked balance row. Assert winner HTTP 201, loser HTTP 409, and exact persisted serial assignments, balances, usages, and movements.
- [x] Run the focused Warehouse e2e tests against disposable PostgreSQL. Expect original reversal 409 and both competing writes to commit before the fix.
- [x] Extend `Movement` and `StockMovement` with nullable `previousCustomerId` and `previousJobOrderId` UUIDs. The previous customer marks a captured snapshot even when its previous job order is null. Generate an additive migration without backfill.
- [x] In `encodeUsage`, reject overlapping install and replacement IDs before writing. Read the old assignment before drawing stock and make the old-serial write conditional on tenant, status, and the observed assignment. Append the prior assignment only after the write succeeds. In `reverseUsage`, restore that assignment and raise a conflict for a swap movement missing its snapshot or replaced serial.
- [x] Verify an explicitly null prior job order, legacy swaps, and viewer and cross-tenant refusals. Verify that the movement HTTP response keeps its existing fields. Run the whole Warehouse API file. Expect all tests to pass.

## Task 2 — Publish declarations with complete evidence

**Files:** `apps/api/test/tool-declarations.e2e-spec.ts` and `apps/api/src/tool-declarations/tool-declarations.service.ts`.

- [x] Write “publishes no declaration when evidence upload fails” for failure on the first and second private disk put. Pause the failing put after persisting bytes, check staff visibility while it is in flight, then release it and expect zero declaration, item, metadata and object records. Retry the same multipart payload and assert one declaration, both exact evidence bodies and private access restrictions.
- [x] Add a lost-acknowledgement test that holds the real transaction before commit while returning an error to the app. Assert cleanup waits for it and preserves the saved declaration, file metadata and bytes.
- [x] Run the tool declaration e2e file. Expect the visibility and rollback assertions to fail before the fix.
- [x] In `ToolDeclarationsService.create`, write the declaration and file metadata in one interactive transaction via `FilesService.storeBytes`. Use a server-generated declaration ID to scope a PostgreSQL transaction advisory lock. On failure, await the pending upload and the same lock before calling `discardUnpublished`; log cleanup errors and preserve the original failure.
- [x] Run the tool declaration e2e file. Expect all tests to pass.

## Task 3 — Exercise the corrected behavior in CI and document cutover

**Files:** `apps/web/e2e/{usage,tool-declarations}.spec.ts`, `.github/{workflows/ci.yml,scripts/warehouse-smoke.mjs}`, `docs/plan/{PROGRESS-REPORT,WAREHOUSE-CUTOVER}.md`.

- [x] Add browser coverage for undoing the swap and original usage, and extend declaration submission to require evidence and assert both downloaded payloads.
- [x] Extend the Warehouse smoke script to reverse the swap before the original usage, retaining reel and bulk coverage. Submit a declaration without evidence and expect 400 and an empty list; then submit evidence and verify exact private bytes. Keep full API and Playwright runs in CI and add a smoke syntax check.
- [x] Document migration compatibility and cutover checks. Update the progress report with verified results and outstanding acceptance work.
- [x] Run frozen install, shared build, Prisma generate, production build, lint, typecheck, unit tests, API e2e, Playwright, and the applicable Compose rehearsal with disposable data. If Docker is unavailable, record the Compose limitation and exercise the same Warehouse script with local services.
- [x] Review the branch against this plan, run `git diff --check`, and prepare the verified change for `fix(warehouse): preserve serial provenance and declaration integrity`.

## Verification record

The baseline returned 409 on the original installation reversal, returned two successes in both serial races, and exposed declarations during failure of either upload. The review pass reproduced a stale same-location swap returning 400, self-replacements being accepted, a missing replaced-serial reference being skipped, and internal provenance appearing in the movement response.

The final diff passed the production build, lint with 31 existing warnings, type checking, 77 unit tests, 197 API integration tests, and 117 Chromium tests. The migrated database matched the Prisma schema. All rehearsal scripts passed syntax checks. The Warehouse smoke passed with disposable PostgreSQL and an S3 emulator configured to require signed requests. The containerized Compose rehearsal remains pending because Docker was unavailable.
