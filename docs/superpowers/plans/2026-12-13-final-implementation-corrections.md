# Nexus final implementation corrections

> Apply Superpowers executing-plans, test-driven-development and code review in finding order.

**Base:** `c4137005ade3001855b6ed8a71f637d67a79db8f` from fetched `origin/main`. Branch `fix/final-implementation-corrections`.

**Source:** [Final independent re-audit](../../../PHASE-FINAL-RE-AUDIT.md), [ADR 0005](../../decisions/0005-auth.md) and [ADR 0002](../../decisions/0002-job-order-lifecycle.md).

### F-01 — Account edits

- [x] Queue administrative updates on a held PostgreSQL user row. Verify effective role and activity changes, token versions, refresh families and attributed audit rows. Exercise rotation, activation and rejected writes.
- [x] Use the existing user-first lock order in update, reset and soft-delete. Reload the scoped target and calculate changes inside the transaction. Preserve ordinary profile updates.
- [x] Run the focused account and auth API suites and request independent review before recording results.

### S-01 — Prospect replays

- [x] Reproduce sequential and concurrent mismatched replays in Sales API tests. Exercise same intent, rollback, lost acknowledgement and creator/tenant scope. Assert persisted counts and attribution.
- [x] Store an additive nullable fingerprint of normalized business fields. Check both replay paths. Provide explicit scoped recovery for committed IDs, including older rows with no fingerprint. Keep creation atomic.
- [x] Add explicit recovery and new-submission choices to the browser, preserving the current form values and replay key after ambiguous responses. Run focused API/browser suites and request independent review.

### D-01 — Attempt identity

- [x] Pause a field result after validation and replace its attempt using the same timestamp. Assert conflict, exact history, and preserved replacement roster and schedule. Retain different-time and reschedule checks.
- [x] Require the expected attempt ID for outcomes from DISPATCHED. Lock the job order, reload scoped state and validate the ID and schedule before closing that row in the status transaction. Bind browser forms to the attempt displayed when opened.
- [x] Update callers and rehearsal payloads. Run Dispatch, lifecycle and SAR regressions and request independent review.

### Verification and handoff

- [x] Extend affected rehearsals, retain existing CI and count source tests once. Run frozen install, generation, migration validation and clean deployment, build, lint, typecheck, all test suites and eight syntax checks. Run seven Compose rehearsals where supported.
- [x] Evaluate review feedback against source and behavior, verify the final diff, commit by finding, and record results and deployment ordering in the progress report and relevant docs. Keep the branch local.

### Pre-fix runtime evidence

| Finding | Reproduction in the API E2E suite | Observed before the fix |
|---|---|---|
| F-01 | Hold the PostgreSQL user row and observe both admin writes queue before releasing it. | The competing role edits ended at token version 1 instead of 2. An activation followed by deactivation ended at version 0 instead of 1. |
| S-01 | Replay a changed customer, then queue competing inserts behind a customer table lock. Test the lead-key and customer-account uniqueness paths. | Sequential replay returned 201 instead of 409. Both races returned two 201 responses. |
| D-01 | Pause the outcome at transaction entry while closing A and dispatching B through the API. Give B the same dispatch timestamp. | The paused outcome returned 200 instead of 409. The different-timestamp control already returned 409. The regression now sends the original attempt ID. |

### Independent code review

- Foundation review checked user-first lock order and post-lock state. The lifecycle transactions explicitly request Read Committed. The authentication suite also passed with Repeatable Read configured as the default on a disposable database. The cumulative review found that uppercase route UUIDs could skip a self-management restriction. The route comparison now normalizes casing, with rejections for self-demotion, deactivation and deletion. The existing guard admits actors per request.
- Sales review reproduced a Unicode email pair that JavaScript case folding equated while the disposable PostgreSQL database treated it as distinct. The fingerprint now preserves email spelling. The regression also checks replay after later customer and lead edits. Quick-add interprets birthdays without an offset in UTC for stable intent across writers.
- Dispatch review checked a stale field cancellation arriving after the order reentered a sales stage, the reverse schedule/outcome ordering, and technician visibility with a replacement roster. The API checks an obsolete attempt token before interpreting a different non-field transition, and tests verify both rosters and history.

[Rollout and compatibility](../../plan/MIGRATION-PLAN.md#foundation-sales-and-dispatch-remediation-rollout)

The Sales fingerprint includes the effective default agent. An intervening role change that alters this default can make a POST a different intent. Creators who still have the required permissions can use scoped GET recovery. The equipment recovery eligibility decision remains with Business Center and Warehouse owners. Clean-tenant launch, Finance acceptance and representative workbook approval remain pending.

### Verification record

| Check | Local result |
|---|---|
| Runtime and dependencies | Node 24.23.0 and pnpm 12.15.0. Frozen install, shared build and Prisma client generation passed. |
| Disposable PostgreSQL | Prisma validation passed. All 20 migrations applied to a clean database, an existing test database accepted the additive migration, and Prisma reported zero schema drift. |
| Production build | Passed for shared, NestJS API and Next.js web. |
| Lint and typecheck | Passed. Lint reported 30 warnings and zero errors. |
| Unit tests | 69 passed, including eight shared source tests. Restricting shared discovery to `src` excludes compiled copies left in `dist`. |
| API E2E | 237 passed in 12 files. Includes the four previously accepted regression paths for Dispatch handoff, Warehouse reversal and both Collections integrity findings. |
| Chromium | 126 passed in the standard browser run, including lost-response recovery, changed-intent conflict, distinct submission, stale outcome forms, SAR and Warehouse reversal. |
| Rehearsal scripts and Git | All eight smoke scripts and the updated seed script passed syntax checks. The branch diff passed whitespace checks. |
| Compose and hosted CI | Docker was unavailable locally. All seven rehearsals remain configured. Hosted CI and its private MinIO checks are pending on the candidate. |

There are 432 distinct passing automated tests. Developer remediation is locally verified. Independent implementation acceptance and operational cutover remain separate.

### Changed files

```text
.github/scripts/business-center-smoke.mjs
.github/scripts/dispatch-smoke.mjs
.github/scripts/foundation-smoke.mjs
.github/scripts/reporting-smoke.mjs
.github/scripts/sales-smoke.mjs
.github/scripts/warehouse-smoke.mjs
.github/workflows/ci.yml
apps/api/prisma/migrations/20261213010000_prospect_intent_hash/migration.sql
apps/api/prisma/schema.prisma
apps/api/scripts/seed-warehouse-demo.mjs
apps/api/src/job-orders/dispatches.ts
apps/api/src/job-orders/job-orders.dto.ts
apps/api/src/job-orders/job-orders.service.ts
apps/api/src/leads/leads.controller.ts
apps/api/src/leads/leads.dto.ts
apps/api/src/leads/leads.service.ts
apps/api/src/reference-data/reference-data.service.ts
apps/api/src/users/users.service.ts
apps/api/test/auth.e2e-spec.ts
apps/api/test/dispatch.e2e-spec.ts
apps/api/test/job-orders.e2e-spec.ts
apps/api/test/sales.e2e-spec.ts
apps/api/test/sar.e2e-spec.ts
apps/api/test/warehouse.e2e-spec.ts
apps/web/e2e/business-center-recoveries.spec.ts
apps/web/e2e/dispatch.spec.ts
apps/web/e2e/sales.spec.ts
apps/web/e2e/sar.spec.ts
apps/web/e2e/usage.spec.ts
apps/web/src/app/(app)/sales/page.tsx
apps/web/src/components/transition-dialog.tsx
apps/web/src/lib/types.ts
docs/decisions/0002-job-order-lifecycle.md
docs/decisions/0005-auth.md
docs/plan/DATA-MODEL.md
docs/plan/MIGRATION-PLAN.md
docs/plan/PROGRESS-REPORT.md
docs/plan/WEB-UI.md
docs/superpowers/plans/2026-12-13-final-implementation-corrections.md
packages/shared/package.json
```
