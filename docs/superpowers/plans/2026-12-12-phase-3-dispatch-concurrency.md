# Phase 3 Dispatch Concurrency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep an open dispatch attempt's saved roster valid for its board day when dispatchers edit it concurrently.

**Architecture:** Serialize edits on the existing job-order row lock and resolve the effective schedule and roster from the locked state. Make each board sequence write conditional on its requested day and tenant, with all writes committed together.

**Tech Stack:** NestJS, Prisma, PostgreSQL, Vitest, Supertest, Playwright, Docker Compose.

**Spec:** [Independent Phase Re-audit](../../../PHASE-RE-AUDIT.md), [ADR 0002](../../decisions/0002-job-order-lifecycle.md), and the [Phase 3 Dispatch and Field plan](2026-12-12-phase-3-dispatch-and-field.md).

## Global Constraints

- Keep the existing dispatch state machine and API. Today or earlier requires a crew, leader, and at least one member.
- Preserve expected-attempt protection, board date, grouping, sequence, remarks, and classifications unless explicitly edited. Preserve technician visibility, status history, and actor attribution.
- Retain the full API and browser suites, both historical audits, and all seven Compose rehearsals. Commit locally on `fix/phase-3-dispatch-concurrency` from `origin/main`.

## Review Focus

- An omitted date uses the recorded board day, including after a tenant timezone change.
- An edit with a valid roster can still apply after another dispatcher changes the date on the same attempt.
- A replaced attempt conflicts before any roster or schedule updates persist.
- A field outcome conflicts if its dispatch timestamp changes after validation.
- An old board sequence request rolls back every write if a row moves to a different date.
- A rejected edit preserves inactive historical classifications, both actor fields, history, and technician access.

### Task 1: Protect the roster and board day

**Files:** `apps/api/test/dispatch.e2e-spec.ts`, `apps/api/src/job-orders/job-orders.service.ts`, `apps/api/src/job-orders/dispatches.ts`, `apps/api/src/dispatch/dispatch.service.ts`.

**Interfaces:** `PUT /job-orders/:id/dispatch` keeps `dispatchedAt` and `expectedDispatchId` optional. `PUT /dispatches/sequence` keeps `date` and `dispatchIds` and returns 400 when a row is outside that day.

- [x] Gate transaction entry in the API E2E suite. Cover an empty handoff paused while a complete reschedule commits today, the inverse commit order, and a complete paused handoff that remains valid. Assert the job and attempt timestamps, board day, persisted roster, history and Today visibility. Gate another edit while its attempt is replaced, then assert 409 and unchanged snapshots. Gate a two-row sequence write while its second row moves to another day, then assert 400 and unchanged sequence data.
- [x] Run `pnpm test:e2e dispatch.e2e-spec.ts` with `TEST_DATABASE_URL` set to the disposable test database. Expect the stale incomplete handoff and stale sequence tests to fail after receiving 200.
- [x] In `updateDispatch`, acquire the conditional job-order row lock, load the open attempt, check the expected ID, and determine the final timestamp and board day before invoking `resolveCrew` with the transaction client. Preserve omitted remarks and classifications after validation. For a missing open attempt, use the timestamp from the locked job order. In `setSequence`, scope each update by tenant, ID, and date and roll back on a mismatch. Acquire row locks in stable ID order and keep sequence values based on the submitted order.
- [x] Pause a `PENDING` transition after it accepts the original schedule, then move the attempt past the proposed completion timestamp. Verify the old path returns 200. Match the validated dispatch timestamp on transitions from `DISPATCHED` and verify the stale request returns 409 with unchanged history and an open attempt.
- [x] Verify that lowercase and uppercase versions of a UUID cannot occur in the same board sequence. Normalize before rejecting duplicate UUIDs or sorting lock acquisition.
- [x] Rerun the focused API suite. Expect all tests to pass. The final full API run also includes these cases.

### Task 2: Rehearse and document the workflow

**Files:** `.github/scripts/dispatch-smoke.mjs`, `.github/workflows/ci.yml`, `docs/decisions/0002-job-order-lifecycle.md`, `docs/plan/PROGRESS-REPORT.md`, `docs/plan/WEB-UI.md`.

**Interfaces:** The rehearsal uses the unchanged dispatch and technician HTTP routes from Task 1 and the existing Dispatch Compose matrix entry.

- [x] Extend the rehearsal after the existing handoff. Rebook the same attempt to a future date with an optional roster, reject an incomplete reschedule to today, and rebook it to the original day with the replacement roster. Read the order, attempt, board and Today to verify persistence before continuing field evidence, SAR and resolution checks.
- [x] Document the locked schedule and roster rules, CI coverage, local evidence and staging acceptance status. Review `.github/workflows/ci.yml` for full-suite commands and all seven matrix entries.
- [x] Run `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, and `pnpm test:browser`. Use separate disposable databases if running the API and browser suites concurrently. Check `node --check .github/scripts/dispatch-smoke.mjs`, `git diff --check`, and the original audit scenarios. Run the Dispatch Compose rehearsal if Docker is available and record its outcome.
- [x] Review the branch and commit verified changes with `fix(dispatch): validate crew against locked dispatch schedule`.

## Local verification

- Before the fix, the audited handoff and the stale reorder returned HTTP 200. The stale field outcome also returned HTTP 200 before adding the timestamp guard. Independent review caught duplicate UUID spellings in the new sequence write, and the focused test failed before normalization was added.
- The final runs passed 77 unit tests, 26 focused Dispatch and SAR tests, 206 API E2E tests, and 121 Chromium tests. Build, lint, type checking, smoke-script syntax and whitespace checks passed. Lint emitted existing warnings.
- The Dispatch smoke script passed with a clean PostgreSQL database and a private S3-compatible emulator. Docker and the staging acceptance run remain pending.
