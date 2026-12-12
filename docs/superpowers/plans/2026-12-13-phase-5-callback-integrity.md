# Phase 5 Callback Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** Keep every newly linked callback in `FOR_JO` and allow valid edits after conversion.

**Architecture** Lock the tenant-scoped communication log in PostgreSQL before reading its mutable fields. Validate and save within the lock transaction. A conversion also creates the job order and its initial status history in that transaction.

**Tech stack** NestJS, Prisma, PostgreSQL, Vitest/Supertest, Playwright and Compose.

**Spec** [Independent re-audit](../../../PHASE-RE-AUDIT.md#phases-4-and-5), [Phase 5 recovery plan](2026-12-12-phase-5-business-center-and-outages.md) and [Business Center cutover](../../plan/BUSINESS-CENTER-CUTOVER.md).

## Global constraints

- Preserve concern and action validation, scope and permissions, recovery history, and all seven CI Compose jobs.
- Keep the historical audit reports intact. Commit locally on `fix/phase-5-callback-integrity`.
- The recovery flow requires an active in-tenant receiving location, a non-deleted customer and a matching installed serial. Record precedence over concurrent customer deletion or location deactivation as an open business decision. The Phase 4 remediation already protects the serial transition.

## Review focus

- A conversion that waits behind a concern edit must use the updated concern and action matrix.
- Two conversions with different job types must still commit one order and one history entry. This avoids relying on the job-number counter to serialize the test.
- A stale form must surface the actual HTTP 409 and show the same linked order after reload.
- A PATCH with only remarks must preserve `FOR_JO` and the job-order association.
- A denied or cross-tenant PATCH must leave the entire persisted callback unchanged.

## Task 1. Serialize callback writers

The service files are `apps/api/src/business-center/business-center.service.ts`, `apps/api/src/job-orders/job-orders.service.ts` and the latter's lead-close caller in `apps/api/src/leads/leads.service.ts`. Use the existing `PATCH /communication-logs/:id` contract. Cover it in `apps/api/test/business-center.e2e-spec.ts`.

- [x] Queue PATCH requests behind a PostgreSQL row lock and observe each blocked statement before queuing the next. Assert conversion first returns `200` and the stale status edit returns `409` and preserves the converted row. With the ordinary edit first, assert both return `200`, and that the final row links one order and preserves the first edit's remarks. Also cover the matrix, duplicate conversion, remarks, and permission scenarios above.
- [x] Run `pnpm --filter @nexus/api test:e2e business-center.e2e-spec.ts`. Before the fix, two new tests failed on persisted state. A conversion followed by a stale edit left the linked status at `RESOLVED`. An edit followed by a conversion saved the disallowed action and a linked order.
- [x] Make `updateCommunicationLog(user, id, dto)` use one transaction for the tenant-scoped lock, refreshed log read, matrix validation, update and optional job creation. Let `JobOrdersService.create(user, dto, options?)` accept the active transaction independently of lead attribution. Keep the inbound POST and lead-close behavior and ensure a second conversion returns `409`.
- [x] Run the Business Center and Sales API E2E suites and inspect persisted log, order and history assertions. All 36 passed after the fix.

## Task 2. Rehearse the staff paths and record the result

- [x] In `apps/web/e2e/business-center.spec.ts`, cover an already-open callback form when another employee converts it. Assert the real PATCH returns `409`, then reload and verify `For JO`, the linked Dispatch job and a permitted remarks edit.
- [x] In `.github/scripts/business-center-smoke.mjs`, preserve direct inbound creation and check a separate callback, conversion, stale refusal, repeat-conversion refusal, remarks, saved link and exactly one Dispatch job. Preserve Inventory Staff recovery and open/resolved outage readback.
- [x] Label the regression suites in `.github/workflows/ci.yml` and add syntax validation for the Phase 5 script. Preserve the full test commands and Compose matrix.
- [x] Update `docs/plan/PROGRESS-REPORT.md` and `docs/plan/BUSINESS-CENTER-CUTOVER.md` with the confirmed behavior, unresolved precedence decision, and actual verification results.
- [x] Run `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` and `pnpm test:browser`. Build, lint, typecheck, 77 unit tests, 221 API E2E tests and 124 Chromium tests passed locally. All seven scripts passed with native PostgreSQL, API, Next and private S3-compatible emulation. Containerized Compose verification awaits a Docker host.
- [x] Commit the verified remediation with `fix(business-center): preserve linked callback invariants`.
