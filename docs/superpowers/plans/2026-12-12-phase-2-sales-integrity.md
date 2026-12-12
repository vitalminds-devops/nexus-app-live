# Phase 2 Sales Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkboxes for tracking.

**Goal.** Serialize lead writes and make quick-add prospect creation safe to retry.

**Architecture.** Lock the lead row before a scoped edit or close reads its lifecycle and attribution. Close creates the activation order, writes its initial history and links the lead in one transaction. PostgreSQL commits the quick-add prospect and lead together or rolls both back. A submission UUID identifies the committed pair for replay.

Retaining the customer ID across the original two requests would still require recovery for a lost response to each write. The combined endpoint needs one transaction and one retry key, and keeps the customer and lead discoverable through their existing lists.

**Tech stack.** NestJS, Prisma, PostgreSQL, Next.js, Vitest, Playwright and Docker Compose.

**Spec.** [Phase re-audit](../../../PHASE-RE-AUDIT.md), [Phase 2 Sales plan](2026-12-12-phase-2-sales.md), [lifecycle](../../decisions/0002-job-order-lifecycle.md), [permissions](../../decisions/0003-roles-and-permissions.md), [tenancy](../../decisions/0004-tenancy.md) and [customer identity](../../decisions/0007-customer-identity.md).

## Constraints and review focus

- Preserve scoped reads and mutations, the Sales and Job Orders permissions, role restrictions, KYC and activation.
- Verify close uses both agent IDs from the committed lead, including a null internal owner. Keep direct job-order defaults and Business Center transaction callbacks.
- Scope each prospect submission to the authenticated creator and effective tenant. A failed request can be corrected and retried with the same ID. A committed ID returns its original lead, even if the first response was lost.
- Keep existing-customer leads and standalone customer creation. Distinct submissions may represent customers with identical details.
- Preserve the historical audits, existing regression coverage and all seven Compose rehearsals. Commit locally after verification.

## Task 1 — Serialize edits and closes

Files include `apps/api/test/sales.e2e-spec.ts`, `apps/api/src/leads/leads.service.ts` and `apps/api/src/job-orders/job-orders.service.ts`.

- [x] Hold a lead lock in a test transaction, start the first HTTP operation and poll PostgreSQL until it waits. Start the other operation, observe the second waiter and release the lock. Assert stored attribution and a single order for both orderings, a conflict for a stale edit, and one winner for duplicate closes. Exercise close by support on an unassigned lead.
- [x] Run `pnpm test:e2e sales.e2e-spec.ts` and capture the behavioral failures. The order kept stale attribution when edit won. The lead accepted stale attribution when close won. Support also inherited an unassigned lead's order.
- [x] Use a shared `FOR UPDATE` path with scoped access checked after lock acquisition. Supply the transaction and trusted lead attribution to job order creation so it runs the existing validations and writes within the close transaction.
- [x] Re-run the focused API regressions.

## Task 2 — Save prospect and lead atomically

Files include the leads DTO, controller and service, customer creation service, auth permission metadata and guard, Prisma schema and migration, Sales page and both Sales E2E specs.

- [x] Add API cases for rollback on invalid lead references, replay and simultaneous submissions, and dual permission/tenant scope. Add a browser case for a rejected lead, a discarded success response and retry of the form, with persisted counts.
- [x] Run the new cases on the original prospect flow. The browser found a persisted customer after the rejected lead and observed two requests from back-to-back submits. The combined endpoint was absent.
- [x] Add `POST /leads/prospect` with nested customer/lead inputs and a required UUID. Require sales creation and customer creation permissions. Persist a unique tenant/creator/submission key with the lead and return the committed lead on replay. Reuse customer and lead creation logic within one Prisma transaction.
- [x] Keep one submission UUID per open quick-add form and prevent overlapping form sends. Keep the form available after an error and refresh the two lists after an ambiguous save.
- [x] Add regressions for a concurrent replay that encounters the customer account-number constraint, missing required create fields, and cancel after a lost response. The new cases reproduced HTTP 409 on replay, HTTP 500 on missing fields, and a stale Pipeline list before the corresponding fixes.
- [x] Re-run the API and browser Sales regressions, including the existing KYC-to-activation journey.

## Task 3 — Rehearse, review and commit

Files include `.github/scripts/sales-smoke.mjs`, `.github/workflows/ci.yml` and `docs/plan/PROGRESS-REPORT.md`.

- [x] Compare both saved agent IDs and the job-order link after repeated close attempts. Query the customer's complete order set before continuing through KYC, Sales, Dispatch and activation.
- [x] Keep the API and browser regressions in their normal CI suites and syntax-check the Sales rehearsal. Preserve every Compose matrix entry.
- [x] Run the README and CI checks, including the full API and browser suites and applicable Compose checks. Record any environment limitations.
- [x] Review the complete diff, update the progress report and commit the verified changes on the requested branch.

## Verification record

- PostgreSQL applied the prospect-submission migration to both the existing test database and fresh disposable databases. Prisma reported no schema difference.
- Lint, type checking and all 77 unit tests passed. The full PostgreSQL API run passed all 217 tests, and the full browser run passed all 123 tests.
- The Sales smoke script passed on native PostgreSQL and MinIO built from the Compose-pinned release. It checked private KYC, a single linked order with matching attribution, Sales queues, Dispatch and activation. The Foundation, Dispatch, Warehouse and Business Center smoke scripts also passed natively. Docker Compose was unavailable on the Windows host.
- The whole-branch review and follow-up confirmed resolution of the account-number replay and ambiguous-save cache findings.
