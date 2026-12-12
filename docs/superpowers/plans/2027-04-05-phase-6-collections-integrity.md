# Phase 6 Collections Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Keep approved totals immutable and committed private uploads downloadable through transaction failures.

**Architecture** — Use the existing PostgreSQL tenant/day advisory lock across the reconciliation lifecycle. Payment edits and deletes lock and reload their payment before acquiring deduplicated day locks in date order. Upload compensation reacquires the publishing transaction’s day lock before checking committed metadata.

**Tech stack** — NestJS, Prisma, PostgreSQL, Vitest, Supertest and private MinIO storage.

**Spec** — [Independent Phase 6 re-audit](../../../PHASE-RE-AUDIT.md#phase-6--collections) at `492d18ba023421fe37fb2a514555fd92870baa04` and the Phase 6 remediation request.

## Global constraints

Preserve tenant and file-owner authorization, financial calculations, soft deletion, IBAS duplicate handling, distinct sign-off and audited reopening. Keep the seven Compose rehearsals, historical audits and Finance launch gate. Deliver on the local remediation branch.

## Review focus

Check first writes without summaries, stale writers after a date move, amount and EWT updates, approved-day refusal with evidence attached, and upload outcomes with missing acknowledgements. Confirm genuine rollback removes only the attempted upload and that failure to resolve the outcome retains bytes.

## Task 1 — Establish the regression failures

- [x] Add request and PostgreSQL transaction barriers in `apps/api/test/collections.e2e-spec.ts`. Assert first payment and summary creation serialize, a stale PATCH or DELETE after a move to an approved day returns 409, and concurrent amount `560` and EWT rate `7` persist net `525`.
- [x] Hold the DB commit after IBAS and evidence writes and surface an acknowledgement error to the request. Check committed metadata, import receipt and parsed rows, stored bytes and authorized downloads. Keep the genuine rollback and owner/tenant denial assertions.
- [x] Run `pnpm.cmd test:e2e test/collections.e2e-spec.ts` and observe the intended failures before production changes.

## Task 2 — Serialize payments, sign-off and compensation

- [x] In `collections.service.ts`, use `lockDay(tx, tenantId, day)` for every writer and sign-off transition. Use `lockPayment(tx, user, id)` before reading payment details and lock affected days in ascending order before invalidating verification or writing.
- [x] Use the upload transaction’s day lock as the outcome fence and preserve the existing tenant-scoped metadata check in `FilesService.discardUnpublished`. Keep the original request error and log unsuccessful compensation.
- [x] Rerun the Collections suite and confirm persisted state, bytes and authorization. Review the lock order and the reopen path.
- [x] Reproduce approval using an invalid day that JavaScript normalizes to a different calendar date. Apply the strict calendar-date validator already used by Reporting so each accepted date identifies one day lock.

## Task 3 — Rehearse and hand back

- [x] Extend `.github/scripts/collections-smoke.mjs` with approved-day payment create, edit and delete refusals and compare both business days and the private object inventory. Keep the PostgreSQL E2E suite and all seven isolated Compose rehearsals active in `.github/workflows/ci.yml`.
- [x] Update `docs/plan/PROGRESS-REPORT.md` and `docs/plan/COLLECTIONS-CUTOVER.md` with verification results, residual limits and pending Finance acceptance.
- [x] Run lint, typecheck, unit, full API E2E, Chromium, production build, rehearsal syntax and diff checks. Run Compose if Docker is available. Finish the branch locally with a conventional commit.

## Verification record

- Baseline PostgreSQL run — six expected failures. The first approved total changed from 0 to 1120, stale edits and deletes changed the destination balance, the rate edit restored a stale amount, and both committed uploads lost their stored bytes. Genuine rollback succeeded on both upload paths.
- Review regression — a nonexistent November 31 date approved the December 1 summary before strict validation. The fixed endpoint refuses the date and preserves saved sign-off.
- Final PostgreSQL run — 21 Collections tests and 185 full API tests passed. Tests used dedicated local test databases.
- Frozen install, shared build, Prisma generation, lint, typecheck, 77 unit tests, smoke script syntax and diff checks passed on Node 26.13.1 with pnpm 12.15.0. Lint reported existing warnings.
- The full Chromium suite passed all 116 tests before the strict-date follow-up. The production build and focused Chromium Collections journey passed on the final revision.
- Docker was unavailable locally. Hosted CI retains all seven Compose rehearsals with isolated synthetic data and disposable volumes.
