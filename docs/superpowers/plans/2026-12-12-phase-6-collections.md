# Phase 6 — Collections Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans after plan approval. Steps use checkboxes for tracking.

**Goal** — Close the Collections sign-off blocker and prove the payment, IBAS and reconciliation workflow on a clean tenant.

**Architecture** — Publish IBAS sources and reconciliation evidence under the existing day lock. Commit file metadata together with the Collections change and discard only unpublished bytes after rollback. Use the existing owner-scoped download routes, permissions and private storage.

**Tech stack** — NestJS, Prisma and PostgreSQL, Next.js, Vitest and Supertest, Playwright Chromium, Docker Compose and MinIO.

**Specification** — [Phase 6 audit](../../../PHASE-AUDIT.md#phase-6), [Collections sign-off blocker](../../../PHASE-AUDIT.md#sign-off-blockers), [rollout requirements](../../plan/PROGRESS-REPORT.md#progress-by-phase), [UI-6](../../plan/WEB-UI.md#ui-6-collections-phase-6), [Collections cutover](../../plan/COLLECTIONS-CUTOVER.md), and [ADR 0006](../../decisions/0006-file-storage.md).

## Findings on origin/main

Audited `2b2487b32ab6b41d871d2f88652b850f2610af66` after fetching `origin/main`. The Collections service, Files service, Collections UI, role matrix and two Collections suites have no diff from the audit’s code baseline. PR #11 merged at this SHA and its standard `check` plus the Phase 1, Phase 2, Phase 3 and Phase 5 Compose rehearsals all succeeded. [PR #11](https://github.com/vitalminds-devops/nexus-app-live/pull/11) · [baseline Actions run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48929757353) · [workflow](../../../.github/workflows/ci.yml)

The current local baseline passed all seven Collections API tests and the one Collections Chromium test, run in that order against local `nexus_test` on Node 26.13.1. All six tests in `ibas-csv.spec.ts` also passed.

| Finding | Code and current test evidence |
|---|---|
| Payments and daily totals already have coverage. | The payment screen and API support configured types, banks and IBAS codes, session collector, OR uniqueness, EWT net amounts, edits and soft deletion. Existing API cases cover validation, deletion and the Manila business-day boundary. The Chromium journey covers a Check payment, bank validation, edit and reconciliation match flags. [Payment UI](<../../../apps/web/src/app/(app)/collections/page.tsx#L52>) · [payment writes](../../../apps/api/src/collections/collections.service.ts#L73) · [totals](../../../apps/api/src/collections/collections.service.ts#L208) · [API tests](../../../apps/api/test/collections.e2e-spec.ts#L62) · [Chromium](../../../apps/web/e2e/collections.spec.ts#L18) |
| An approved-day import can leave an orphaned source. | The UI submits a date and multipart CSV and refreshes rows and totals. The service validates bytes and parses before writing. `FilesService.store` then puts the object and creates the file row with the root Prisma client. Only afterward does the import transaction call `touchDay`, create `IbasImport`, insert deduplicated rows and update counts. An approved-day 409 rolls back the transaction, leaving the file row and object already written. The same earlier writes survive a later transaction failure. An authorized read resolves the tenant-scoped import followed by its file owner and ID. [IBAS UI](<../../../apps/web/src/app/(app)/collections/ibas/page.tsx#L32>) · [import and download](../../../apps/api/src/collections/collections.service.ts#L151) · [file write order](../../../apps/api/src/files/files.service.ts#L45) |
| The existing IBAS case tests validation and deduplication, with a gap in rollback and source assertions. | Parser tests cover quoted fields, BOM, embedded newlines, legacy aliases, normalized hashes and invalid amounts or headers. API tests cover a malformed later row, missing amount header, rejected PNG, repeat counts, tenant row scope, a successful CSV response and other-tenant 404. The invalid CSV is rejected during parsing. The approved-day case checks 409. The suite lacks a forced post-write database rollback and snapshots of import rows, parsed rows, file metadata and stored bytes around refusals. Chromium already checks repeat counts and one visible receipt. [Parser cases](../../../apps/api/src/collections/ibas-csv.spec.ts#L5) · [import and lock cases](../../../apps/api/test/collections.e2e-spec.ts#L116) · [Chromium](../../../apps/web/e2e/collections.spec.ts#L61) |
| Evidence can change after approval or clear verification on failure. | The UI submits attach and removal, reloads the day query and fetches downloads with authorization. Attach commits the day lock, summary upsert and verification clear before putting the object and creating metadata. Remove commits the clear before looking up and soft-deleting the file. A missing file or failed write can therefore invalidate verification; another staff member can verify and approve in the gap before a file edit publishes. Verify/approve use conditional summary updates; they already enforce distinct actors. Reopen is administrator-only and audited. Existing tests cover a successful attachment invalidating verification and sequential sign-off, with gaps for successful removal, failed edits and overlap. [Reconciliation UI](<../../../apps/web/src/app/(app)/collections/reconciliation/page.tsx#L88>) · [sign-off and evidence service](../../../apps/api/src/collections/collections.service.ts#L245) · [soft delete](../../../apps/api/src/files/files.service.ts#L120) · [API tests](../../../apps/api/test/collections.e2e-spec.ts#L149) |
| An initial import can run without a summary row to lock. | `touchDay` selects an existing summary `FOR UPDATE`. On a fresh day it locks zero rows, so a concurrent save or attachment can create the summary and permit sign-off while the import is still in flight. The sign-off test starts by saving a summary. Cover the initial-import ordering while closing the audited import gap. [Day lock](../../../apps/api/src/collections/collections.service.ts#L328) · [summary creation and sign-off](../../../apps/api/src/collections/collections.service.ts#L236) · [test](../../../apps/api/test/collections.e2e-spec.ts#L149) |
| The authorization paths exist. Add proof through direct HTTP and after reload. | `BC_OFFICER` and `ADMIN` can write and sign off, `VIEWER` has read access, and the global guard enforces module restrictions. The read routes resolve the parent in tenant scope and use owner-specific file lookup. Each current file endpoint has a cross-tenant 404 test. Chromium uses separate care, admin and viewer sessions, checks an authorized download filename and hides write controls from a viewer. It does not reload the approved day and check the same totals, evidence bytes and sign-off. The IBAS screen displays rows and import counts; the source is downloadable via the existing API. [Role matrix](../../../packages/shared/src/permissions.ts#L110) · [auth guard](../../../apps/api/src/auth/auth.guard.ts#L27) · [tenant scope](../../../apps/api/src/common/tenant-scope.ts#L1) · [file routes](../../../apps/api/src/collections/collections.controller.ts#L60) · [API tests](../../../apps/api/test/collections.e2e-spec.ts#L132) · [Chromium](../../../apps/web/e2e/collections.spec.ts#L75) |

## Recommended scope and decisions

- Use existing `FilesService.storeBytes` and `discardUnpublished`, following the SAR transaction pattern. Writing bytes under the lock extends the transaction by one private object write. This gives a refused approved-day request zero puts and prevents sign-off from overtaking an accepted edit. Pre-staging bytes would shorten lock time but need a storage write and cleanup even on an approved day. [File primitives](../../../apps/api/src/files/files.service.ts#L50) · [SAR precedent](../../../apps/api/src/job-orders/sar.service.ts#L215)
- **Zero-row IBAS retry.** Recommend preserving the existing successful import receipt and downloadable source, even when all rows are skipped. Finance can trace exactly what was submitted. An alternative is to skip storing the attempt, which changes the persisted history and requires an explicit response contract because `IbasImport.fileId` is required. Today a successful zero-row retry also clears verification on a verified day. Keep that behavior in this plan and record any request to change it during approval. [Import code](../../../apps/api/src/collections/collections.service.ts#L165) · [required file relation](../../../apps/api/prisma/schema.prisma#L1727)
- **Evidence retention.** Finance still needs to confirm how long committed evidence is kept. Follow ADR Q0006-1 in the meantime. Successful removal soft-deletes metadata and keeps its private object, and failed uploads clean up their own unpublished bytes. [ADR 0006](../../decisions/0006-file-storage.md#questions-for-you)
- **IBAS at launch.** Finance needs to confirm whether IBAS CSV imports are in the launch workflow. If yes, require a representative redacted export and validate the parser and reconciliation basis with Finance. Record acceptance separately from synthetic checks. [Cutover checklist](../../plan/COLLECTIONS-CUTOVER.md)

## Global constraints

- Plan approval precedes branch creation and implementation. Open the PR after local verification and commits. Merge requires separate approval.
- Keep all four Compose rehearsals on main and add Phase 6 as a fifth matrix entry. Use a disposable tenant, synthetic data, existing permission rules and a private MinIO bucket.
- Use existing Playwright fixtures and a dedicated local PostgreSQL database named exactly `nexus_test`. Run all database-resetting suites sequentially.
- Keep legacy migration, XLSX import, background processing, Excel export and unrelated phase changes outside this plan.

## Review focus

- An import refused on an approved day leaves even unpublished storage unchanged. A failed transaction after publication work rolls back all DB rows and discards only its own object. Task 1.
- An import for a day without a summary cannot be overtaken by the initial save and sign-off. Task 1.
- A failed storage write or invalid removal attempt preserves exact verifier identity and time, summary and evidence. Task 2.
- Real PostgreSQL contention proves the evidence set seen by the verifier and approver. A later approved-day refusal leaves stored state intact. Task 2.
- File rights are checked by owner, tenant and module, including after a fresh page read. Tasks 2–4.

## Execution

### Task 0 — Establish the approved execution baseline

- [ ] Fetch `origin/main` again, verify the working tree and carry this plan onto a fresh `phase-6-collections` branch from the fetched tip. Review any intervening Collections and CI diffs before using the line references in this plan.
- [ ] Confirm the resolved `TEST_DATABASE_URL` has a loopback host and exact path `/nexus_test` without printing credentials. Check ports 3100 and 3101 before Playwright so it exercises the branch API and web. Read the applicable app agent instructions before editing.

### Task 1 — Publish IBAS source and import together

Modify `apps/api/src/collections/collections.service.ts` and `apps/api/test/collections.e2e-spec.ts`. Reuse `FilesService.storeBytes(tx, user, owner, kind, id, name, bytes)` and `discardUnpublished(tenantId, ids)`.

- [ ] Extend the existing import case. Assert the successful source response equals `IBAS_CSV` byte for byte and has attachment disposition with the original name, CSV type, `nosniff` and `private, no-store`. Check the persisted import’s file ID, tenant, owner and storage key. On the recommended retry policy, assert the retry has its own source and the same CSV bytes, counts `0/2` and no new parsed rows. Keep the existing validation, deduplication and tenant assertions.
- [ ] Add `refuses an approved-day import without changing rows, files or bytes`. Snapshot the tenant’s ordered imports, parsed rows and file metadata plus object keys and bytes using the existing in-memory `StorageDisk` (list by tenant prefix and read bodies). Seed an existing source first, approve with BC Officer and Admin, then submit a valid, different CSV. Expect 409, no put, unchanged snapshots and unchanged summary and totals.
- [ ] Add `rolls back an IBAS import after its source and rows were written`. On a verified unapproved day wrap one interactive transaction callback so the real callback writes metadata, import and rows and then throws before commit. Expect 500, equivalent before/after snapshots, and the original verification and prior source bytes. Restore the transaction spy in `finally`.
- [ ] Add `serializes the first IBAS import with creation of the day summary`. Start a fresh-day upload and pause the real `StorageDisk.put`. Start `PUT /collection-days/:date` and observe it waiting on the import transaction before releasing the disk gate. Then assert 201 and 200, verify and approve with the two users, and read back the imported amount in the approved day. Use the bounded PostgreSQL waiting pattern in Task 2.
- [ ] Run `pnpm.cmd test:e2e test/collections.e2e-spec.ts`. The approved-day case should expose an extra file and object on the baseline, the injected rollback should expose survivors, and the initial-summary test should expose missing serialization.
- [ ] Move file metadata creation into the import transaction. Preserve validation and parsing before the transaction. Allocate separate import and file UUIDs, take the day lock, call `storeBytes` with the transaction and kind `IBAS_EXPORT`, then create the import, insert and count deduplicated rows, and commit. Preserve the existing timeout and response shape. Track the allocated file ID only when attempting the put via `storeBytes`. On transaction failure, await the upload attempt settling if needed and use `discardUnpublished`; preserve the original error and log cleanup failures, following SAR.
- [ ] Add `lockDayCreation(tx: Prisma.TransactionClient, tenantId: string, date: string): Promise<void>` using a transaction-scoped PostgreSQL advisory lock keyed by the Collections tenant/date, for example `hashtextextended` over a prefixed key. Take it before `touchDay` in the import and the two summary-creation paths, `saveDay` and attachment. This closes the ordering gap when there is no summary row while leaving the existing row lock in place. Use the same lock order for all three paths. Sign-off still requires an existing summary and uses its conditional row updates.
- [ ] Rerun the focused suite and the existing IBAS parser unit tests with `pnpm.cmd --filter @nexus/api test src/collections/ibas-csv.spec.ts`. Expect all cases to pass. Commit the IBAS transaction and tests together, including the small change to summary creation.

### Task 2 — Commit evidence edits with sign-off state

Modify `apps/api/src/collections/collections.service.ts`, `apps/api/src/files/files.service.ts` and `apps/api/test/collections.e2e-spec.ts`. Reuse the storage snapshot and transaction pattern from Task 1.

- [ ] Extend the sequential evidence coverage. After attaching to a verified day, assert cleared verifier fields and exact authorized bytes. Reverify, remove the file and assert 204, cleared verifier fields, empty evidence list, file download 404, a soft-deleted row with the editor recorded and unchanged private object bytes. Reverify after that removal.
- [ ] Add `preserves verified evidence when storage or removal fails`. On a verified day with evidence, mock one put to write its bytes and then reject. Expect 500, preserved summary and evidence, exact prior metadata and objects, and no new key. Attempt removal of a nonexistent valid UUID and of a live file owned by a different day in the same tenant. Expect 404 and identical snapshots. Restore spies in `finally`.
- [ ] Add `serializes an evidence upload with verification and approval`. Start with a saved unverified day and existing evidence. Start a second upload and pause `StorageDisk.put` before the real write. Start a real BC Officer verify request while the upload is paused. Use an independent query against `pg_stat_activity` and `pg_blocking_pids(pid)` to observe the summary UPDATE blocked by the upload transaction. Match the relevant statement and blocker and fail if verify responds before the lock wait is observed. Use a bounded poll, eagerly start Supertest requests via promises, and release the upload in `finally` before draining both requests. No timing-based assumption about request ordering is needed. Expect upload 201, then verify 200 with both IDs in its response. Approve with a distinct Admin and assert a fresh read has exactly those IDs, both actors and timestamps, and persisted bytes.
- [ ] In that approved state, issue an otherwise valid additional upload and DELETE of a live evidence ID. Expect 409 for each, no put on the refused upload, and identical summary, file metadata and disk snapshots. Retain the existing same-user denial and administrator-only audited reopen cases.
- [ ] Run `pnpm.cmd test:e2e test/collections.e2e-spec.ts`. Expect the failure-preservation and overlap assertions to expose the split transactions. Set an explicit test timeout that leaves room for the bounded wait and ensures cleanup on failure.
- [ ] In `attachToDay`, validate the upload before the transaction. Hold the creation guard and existing summary row lock through summary upsert and `storeBytes(tx, user, owner, 'COLLECTION_EVIDENCE', fileId, name, bytes)`. Use the rollback cleanup pattern from Task 1. Keep any storage retry or timeout bounded by the transaction budget.
- [ ] Make `FilesService.remove(user, ownerType, ownerId, id, db = this.prisma): Promise<void>` accept an optional `Pick<Prisma.TransactionClient, 'file'>` for the existing live-owner lookup and soft delete. Preserve default callers. In `removeDayFile`, run `touchDay` and the owner-checked soft delete against the same transaction. Leave bytes retained on successful removal per ADR 0006.
- [ ] Rerun the focused suite and repeat the overlap test to check it uses the lock condition consistently. Expect all cases green. Commit the evidence transaction and regression tests.

### Task 3 — Verify persisted UI and permission boundaries

Modify `apps/api/test/collections.e2e-spec.ts` and `apps/web/e2e/collections.spec.ts`. Reuse `resetAndSeed`, `signIn`, `captureFailures`, and the existing CSV, PNG and multi-session workflow. Production UI edits are conditional on a reproduced failure in this journey.

- [ ] Add a same-tenant `VIEWER` session to the focused API coverage. Verify authorized readback of both file types. On an editable day expect 403 for payment creation, IBAS upload, saving reconciliation, evidence attach/remove and verify/approve/reopen. Assert denied writes leave state unchanged. After a tenant administrator restricts `COLLECTIONS` for `VIEWER`, expect 403 even on the two file GETs.
- [ ] Retain both other-tenant 404 checks and add anonymous 401 to both downloads. For evidence attempt the other-tenant read with the owning tenant ID in the query and still expect 404. Provide the other tenant its own same-date summary so the file-owner lookup is exercised. Preserve successful download by the authorized staff.
- [ ] Extend the existing Chromium case. After approval, reload the admin page, reselect the fixed day if the date returns to today, and assert persisted notes, all three totals, both match flags, verifier Bea Reyes, approver Ana Lopez, approved and locked status, and the evidence filename. Compare the authenticated UI download bytes to the uploaded fixture using Playwright’s saved download. Assert attach, remove and save controls are absent while approved.
- [ ] Cover the viewer’s read-only controls while the day is editable, for example in the existing flow after Admin reopens it. Assert evidence remains visible, write and sign-off buttons remain absent, and the viewer cannot see the IBAS upload or new payment entry points. Reuse existing payment, import, totals, separate actors and Dispatch denial assertions.
- [ ] Run `pnpm.cmd test:e2e test/collections.e2e-spec.ts` and wait for it to exit before running `pnpm.cmd test:browser collections.spec.ts`. Expect both to pass with current permission gates and the persisted evidence changes. Commit coverage and any verified scoped UI fix.

### Task 4 — Add a clean-tenant Phase 6 Compose rehearsal

Create `.github/scripts/collections-smoke.mjs`. Modify `.github/workflows/ci.yml` to append `Phase 6 Collections Compose rehearsal` with matrix phase `collections`. Use `bootstrap`, `createStaff`, `json`, `request` and `storage` from `.github/scripts/compose-smoke.mjs`. Follow Phase 5’s clean-tenant setup and Sales’ private MinIO check.

- [ ] Create a clean synthetic `collections-rehearsal` tenant in `Asia/Manila`, using the existing valid PSGC fixtures for a synthetic customer. Create a BC Officer and a distinct Admin. Configure Cash, Check with `requiresBank: true`, a synthetic bank and a synthetic IBAS code via `POST /log-options`. Confirm the BC Officer sees them through `GET /payments/options`.
- [ ] As BC Officer record one Check payment, `1120.00` gross with EWT 2 and expected net `1100.00`, at `2026-11-20T02:00:00Z` for the Manila day `2026-11-20`. Import a synthetic CSV with one receipt and amount `1100.00`. Upload it twice, assert counts `1/0` then `0/1`, and check fresh payment and IBAS row reads and exactly one parsed receipt. Under the recommended retry policy also check both import receipts persist.
- [ ] Save manual total `1100.00` and a synthetic note. Upload synthetic evidence and read back all totals, both match flags and its file ID. Verify as BC Officer, reject approval by that same user, approve as Admin and assert persisted file, totals, notes and both actor IDs.
- [ ] Download the original CSV and evidence through the API with staff auth, compare bytes and check private headers. Assert anonymous API requests return 401 and raw MinIO object URLs return 403 for each. Use existing private bucket setup and never log credentials.
- [ ] With the day approved, attempt a second evidence upload, removal of the existing evidence and import of a different valid CSV. Expect 409 and compare fresh day state, import receipts, parsed rows and payment to their pre-refusal values. Download both existing files again. Use authenticated `mc ls` via the existing MinIO client image with disposable runner credentials to compare the tenant object-key inventory before and after the refusals. API regressions also check the full metadata and byte snapshots.
- [ ] Run `node --check .github/scripts/collections-smoke.mjs`. Run the rehearsal locally when Docker is available, with an isolated project and disposable volumes, using the same build/bootstrap/script/teardown sequence as CI. Keep all four existing matrix entries and `fail-fast: false`. Commit the verified rehearsal.

### Task 5 — Record Finance acceptance and finish verification

Modify `docs/plan/PROGRESS-REPORT.md` with a Phase 6 follow-up linking to `docs/plan/COLLECTIONS-CUTOVER.md`. Record decisions or their pending status in the cutover checklist.

- [ ] Keep an explicit Finance acceptance checklist for actual enabled payment types, which require a bank, active bank values, IBAS code labels and uses, and configured role restrictions with named roles for recording, verification, approval and reopening. Capture sample payment and reconciliation sign-off with two distinct staff. If IBAS import is planned for launch, capture a representative redacted CSV validation, headers, amount basis including non-cash treatment, counts and tie-out to IBAS. Record Finance owner, date and result when supplied. Record the evidence-retention decision or open Q0006-1, along with the agreed zero-row retry policy. Synthetic success leaves Finance acceptance pending until Finance confirms.
- [ ] Run the following standard checks from the repository root in order, waiting for each resetting suite to exit before the next starts. Use the repo’s Node 24 CI baseline where available, and record the actual local version used.

  ```powershell
  pnpm.cmd install --frozen-lockfile
  pnpm.cmd --filter @nexus/shared build
  pnpm.cmd --filter @nexus/api db:generate
  pnpm.cmd lint
  pnpm.cmd typecheck
  pnpm.cmd test
  pnpm.cmd test:e2e
  pnpm.cmd --filter @nexus/web exec playwright install chromium
  pnpm.cmd test:browser
  node --check .github/scripts/collections-smoke.mjs
  git diff --check origin/main
  ```

- [ ] Review the diff against the audit and this plan. Commit the rollout documentation and plan with the observed local results. Confirm the branch has the intended changes and a clean tree.
- [ ] Push the branch and open a PR against `main`. Include confirmed gaps, scope, local command outcomes, and Finance acceptance status in the PR body.
- [ ] Monitor the latest PR head’s standard `check` and all five Compose rehearsals to completion. Investigate failures, fix in scope and verify the final head. Record the conclusion and Actions links for each check in the PR, including Phase 1, Phase 2 Sales, Phase 3 Dispatch and Field, Phase 5 Business Center and Outages, and Phase 6 Collections.
- [ ] Hand back the PR and its verification results for merge approval.

## Implementation notes

- The upload paths share one transaction and cleanup helper. The application buffers uploads and the S3 adapter uses a single cancellable PUT for the entire accepted Collections size range. This avoids a separate multipart abort while the day is locked. The existing 20 MiB IBAS acceptance limit supplies the S3 threshold.
- The overlap tests identify the paused upload’s PostgreSQL backend and verify that this exact backend blocks the concurrent request. The Compose inventory comparison checks the full key relative to the tenant prefix.

## Local verification

Frozen install, shared build, Prisma generation, lint, type checks and the rehearsal syntax check passed on Node 26.13.1. The full run passed 77 unit tests, 172 API tests and 116 Chromium tests. The API and browser suites ran sequentially against local `nexus_test`. The 13-test Collections API suite passed again after the final review changes. A transport check confirmed that the maximum-size IBAS upload uses one S3 PUT. Docker was unavailable locally. The pull request records the GitHub Actions and Compose results.
