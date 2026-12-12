# Phase 1 Session Integrity and Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkboxes for tracking.

**Goal.** Close the three Foundation authentication and recovery findings.

**Architecture.** PostgreSQL serializes session mutations on the existing user row. The browser keeps its authenticated state until logout succeeds and exposes a retry after failures. Known route denials use the same recovery view as Tenants.

**Tech stack.** NestJS, Prisma, PostgreSQL, Next.js, Vitest and Playwright.

**Spec.** [Foundation re-audit](../../../PHASE-RE-AUDIT.md#phases-13) and [original Foundation plan](2026-12-12-phase-1-foundation.md).

## Constraints and review focus

- Preserve token reuse detection, account lifecycle behavior, cookie protections, role permissions, tenant boundaries, both audits and all seven Compose rehearsals.
- Review revocation in both orderings, stale account state during issuance, logout responses lost after commit, unknown nested URLs and zero-module users.

### Task 1. Serialize session mutations

- [x] Add API E2E tests in `apps/api/test/auth.e2e-spec.ts` that gate refresh at signing and use PostgreSQL lock observations or request completion to coordinate competing revocation. Assert that both reuse and logout leave the family fully revoked and that issued refresh cookies fail after revocation.
- [x] Run `pnpm test:e2e auth.e2e-spec.ts`. The baseline left one active refresh row in each overlap test.
- [x] In `apps/api/src/auth/auth.service.ts`, acquire the user row lock before reading refresh state, rotate and publish in one transaction, and commit reuse revocation before returning 401. Keep password changes and account-wide revocation in user-first lock order.
- [x] Rerun auth and lifecycle coverage and document the lock contract in ADR 0005.

### Task 2. Recover from failed logout

- [x] Add browser coverage in `apps/web/e2e/foundation-auth.spec.ts` for a refused logout, session restoration on reload, retry, and reload after confirmed logout. In the baseline, the failure alert was missing for both a network error and an HTTP 503.
- [x] In `apps/web/src/lib/api.ts` and `session.tsx`, report failure and clear browser state after confirmed success. Expose status and retry through the signed-in shell so menu and recovery buttons share the behavior.
- [x] Cover the review finding with a gated refresh response. The first run received 204 from logout while the browser stayed on Customers. Discard the pending refresh result after successful logout so it cannot delay or restore the browser session.
- [x] Rerun Foundation auth and recovery browser coverage. The delayed refresh case signs out before the held response is released and returns to login on a subsequent protected navigation.

### Task 3. Recover from known-route denials

- [x] Add denied Business Center and Warehouse paths with landing assertions, and extend unknown nested routes and zero-module browser cases. The baseline failed the Access denied heading assertion for a sales agent and a zero-module technician.
- [x] Use shared access-denied recovery from the module checks and Tenants. Keep unknown URLs on the app catch-all and make the zero-module destination navigable with a sign-out action.
- [x] Rerun Foundation and role browser coverage.

### Task 4. Verify and commit

- [x] Extend `.github/scripts/foundation-smoke.mjs` with representative session and permission assertions. Check normal API and browser CI discovery and retain all matrix entries.
- [x] Run build, lint, typecheck, unit, API E2E and browser suites. Record local results and Docker availability in the progress report.
- [x] Request whole-diff review, verify and address findings, then make a local commit. Leave publishing decisions to the user.

## Verification on 12 December 2026

Build, lint and typecheck passed on Windows with Node 26 and pnpm 12. The unit suites passed 77 tests. The API suite passed 199 tests against PostgreSQL 19, and Chromium passed 121 tests. The rehearsal scripts passed syntax checks. The Docker CLI was unavailable, so hosted Compose execution remains pending.
