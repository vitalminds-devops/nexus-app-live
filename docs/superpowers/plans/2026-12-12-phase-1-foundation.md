# Phase 1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkboxes for tracking.

**Goal.** Close the Phase 1 audit gaps and produce evidence that a new Nexus tenant can operate on staging.

**Architecture.** Keep the existing NestJS auth and tenancy APIs, shared permissions, and Next.js session shell. Add targeted browser regressions, explicit recovery views, and an API transition fixture sourced independently from ADR 0002. Rehearse the same revision on a fresh Compose stack with private object storage.

**Tech stack.** Node 24 or later, the pnpm workspace, Next.js, React, Playwright Chromium, NestJS, Vitest, Prisma, PostgreSQL, and MinIO.

**Spec.** [Phase 1 audit](../../../PHASE-AUDIT.md#phase-1), [audit sign-off blockers](../../../PHASE-AUDIT.md#sign-off-blockers), [UI-1 screens](../../plan/WEB-UI.md#ui-1-shell-and-auth-phase-1), [ADR 0002 transition table](../../decisions/0002-job-order-lifecycle.md#transition-table), and [clean-tenant launch scope](../../plan/PROGRESS-REPORT.md#what-happens-next).

## Scope and constraints

- Phase 1 covers sign-in, account administration, tenant configuration, role access, and the customer and job-order foundation. Phase 4 and the earlier legacy importer and data reconciliation are outside this plan.
- The automated suites use the local `nexus_test` database and truncate application tables. Run the API and browser suites sequentially from the repository root. Give staging its own clean database.
- Preserve the API's tenant scoping, status semantics, and refresh-token behavior. Show an access-denied view when the client-side role check denies a known screen. Preserve the API's 403 authorization responses and 404 responses for missing or tenant-invisible records.
- Reuse the existing Playwright fixture, session provider, navigation, and UI components. Add no dependencies or production fault-injection hooks.
- Treat staging as the final sign-off gate under the clean-launch plan. Passing local suites establishes development readiness. Staging establishes deployment readiness.

## Review focus

- A locked account's valid credentials remain blocked while a separate account can sign in. Task 1.
- An already open session loses tenant access after its user is deactivated. Task 2.
- A platform administrator switching between tenants sees the configuration of the selected tenant. Task 3.
- An unknown child URL under a known module reaches the 404 view, and a technician with no available pages can sign out. Task 4.
- An activation-only transition rejects non-activation jobs and leaves status history unchanged. Task 5.

### Task 1. Pin login, logout, and voluntary password change

**Files.** Add `apps/web/e2e/foundation-auth.spec.ts`. Reuse `apps/web/e2e/support.ts` and the existing login and change-password pages.

- [x] Add a lockout case. Seed a dedicated account, submit ten invalid passwords, then submit its valid password. Assert that the API's lockout message is visible, the login form remains, and an unrelated seeded account can still sign in.
- [x] Add a logout case. Sign in through the form, use the user menu to sign out, and assert the login screen. Open a protected URL and reload. The login screen remains, with no signed-in shell.
- [x] Add a voluntary password change case on a separate account. Open the form from the user menu. Submit a policy-invalid password and check the server message. Submit a valid new password, reload the signed-in page, then sign out. Assert that the old password is rejected and the new password works.
- [x] Run `pnpm.cmd test:browser foundation-auth.spec.ts`. Existing behavior can pass on the first run. Fix a demonstrated mismatch in the owning auth screen or session code.

### Task 2. Pin the tenant administrator's staff account workflow

**Files.** Add `apps/web/e2e/foundation-users.spec.ts`. Exercise `apps/web/src/components/users-panel.tsx` and the real auth and users endpoints.

- [x] As tenant admin, create a technician in **Settings → Users**, capture the generated temporary password from the dialog, edit the user's name, and verify the persisted name after reload. Use a separate browser context for the technician.
- [x] Sign in with the initial password. Assert the forced-change route also prevents loading a protected page. Submit a policy-invalid change, then a valid one. Verify **Today** loads and survives reload.
- [x] Reset the same user in Settings. Assert the previous password is rejected. Sign in with the issued temporary password, assert forced change, then set a second valid password. Assert the reset password is rejected after the change.
- [x] Deactivate the user while the technician context stays open. Reload that context to force a real session restoration and verify it goes to login. Assert a fresh login with the last valid password is refused.
- [x] Run `pnpm.cmd test:browser foundation-users.spec.ts`. Fix reproducible product mismatches in the existing account flow. Keep temporary passwords out of logs and shared test artifacts.

### Task 3. Pin tenant setup and switch isolation

**Files.** Add `apps/web/e2e/foundation-tenants.spec.ts`. Exercise `apps/web/src/app/(app)/tenants/page.tsx`, `apps/web/src/components/tenant-form.tsx`, and the existing tenant switcher.

- [x] As Super Administrator, create a tenant from **Tenants**. Edit its timezone, choose a seeded service area, and save a valid brand colour. Assert the edit dialog reopens with the saved values after reloading the page.
- [x] Select the new tenant, switch to the seeded Demo MSP, then switch back. Assert the switcher displays the selected tenant, and reopen the new tenant's configuration and verify its exact values. Confirm the other tenant retains its own values.
- [x] Run `pnpm.cmd test:browser foundation-tenants.spec.ts tenant-logo.spec.ts role-restrictions.spec.ts`. Fix reproducible persistence or tenant-switch issues in the existing code.

### Task 4. Close the access and application recovery gaps

**Files.** Add `apps/web/e2e/foundation-recovery.spec.ts` and the authenticated `error.tsx`, `not-found.tsx`, and `no-access/page.tsx` routes. Update `apps/web/src/app/(app)/[...slug]/page.tsx` and the denial branch in `apps/web/src/app/(app)/tenants/page.tsx`. Share the page header, card, and navigation in `apps/web/src/components/app-recovery.tsx`.

- [x] Write three browser cases. As a tenant admin, open `/tenants` directly and assert **Access denied**. As the same user, visit an unknown child such as `/customers/missing-page` and assert **Page not found**. For the error case, override only one `GET /customers` list response with an unexpected JSON shape in the browser test, assert the application error view renders, remove the override, and follow the recovery link. In each case, assert the link lands on the user's actual start page and the page loads. Check the denied screen contains no tenant-management data.
- [x] Run `pnpm.cmd test:browser foundation-recovery.spec.ts` and record which assertions fail before the change.
- [x] Use the existing Tenants permission check for the access-denied view. Replace planned-screen copy in the catch-all with the missing-page view. Add a client error boundary under the authenticated route group with a generic message and the same **Go to your start page** link. Use the current session and `landing(me)` for the destination, with `/` as the fallback while the session resolves. Keep the existing server-side ownership checks and resource response codes.
- [x] Disable Technician portal access for the Technician role in a test tenant. Sign in as a technician and confirm that the no-access page offers a sign-out action in place of a link back to itself. Assert that signing out returns to login.
- [x] Run `pnpm.cmd test:browser foundation-recovery.spec.ts roles.spec.ts`. Confirm the production-build browser suite reaches each recovery state and that its existing role checks pass.

### Task 5. Make the transition regression independent of production rules

**Files.** Update `apps/api/test/job-orders.e2e-spec.ts` and add `apps/api/test/fixtures/job-order-transitions.ts`. Keep the runtime transition map as the implementation source.

- [x] Define a typed fixture of `{ from, to, activation, roles }` cases transcribed from ADR 0002 using shared role and job-order status types. Cover every post-creation edge, expand grouped states and the three sales-stage cancellation edges, and retain the two existing creation paths in their dedicated tests.
- [x] Replace case generation from `TRANSITIONS` with the fixture. Assert normalized equality of implemented and specified edges, allowed roles, and type constraints. Drive each allowed HTTP case from the fixture and verify persisted status and history. Exercise a disallowed role and a wrong from-state. Assert the response is 403 and 409 respectively and that status and history stay unchanged. Use a non-activation job to verify an activation-only edge returns 409 with no history change.
- [x] Run `pnpm.cmd test:e2e auth.e2e-spec tenancy.e2e-spec job-orders.e2e-spec` with `TEST_DATABASE_URL` exported from the local test configuration. Temporarily change one allowed edge in an isolated working copy and run the job-order suite to confirm the coverage assertion fails. Restore the runtime rule and rerun the three suites.

### Task 6. Verify the revision and rehearse a clean staging launch

**Files.** Use `README.md`, `docker-compose.yml`, and `.github/workflows/ci.yml`. Update the Phase 1 status in `docs/plan/PROGRESS-REPORT.md` when evidence exists.

- [x] Run `pnpm.cmd build`, `pnpm.cmd lint`, `pnpm.cmd typecheck`, `pnpm.cmd test`, `pnpm.cmd test:e2e`, then `pnpm.cmd test:browser`. Keep the two database-backed suites sequential.
- [ ] Record the CI run for the revision deployed to staging and resolve failures affecting Phase 1.
- [ ] On a Docker-capable staging environment with separate volumes and a clean database, follow README Option A. Verify PostgreSQL is healthy, the API applies migrations, the web app loads, and the private MinIO bucket is initialized. Bootstrap the platform administrator and complete its first password change.
- [ ] Set up the first staging tenant, configure timezone, service area and branding, and create a test account for each launch role. Verify each account's landing page and module permissions, including a denied action. Use a second test tenant to check isolation, then create a sample customer and job order and verify the history survives refresh.
- [ ] Upload a tenant logo through Settings and view it from another authenticated account in the same tenant. Verify the configured S3-compatible backend stores it privately, the unauthenticated Nexus endpoint refuses the request, and an account from the second tenant cannot fetch it.
- [ ] Record the deployed revision, CI run, staging date and outcome, and any remaining blockers. Mark Phase 1 complete after the automated checks and staging rehearsal pass. Keep production launch pending until its own acceptance step.

## Local verification on 12 December 2026

Build, lint and type checks passed. The unit suites passed 77 tests, the API suite passed 161, and Chromium passed 107, including the nine new Phase 1 browser regressions. Removing the allowed blacklist transition in a temporary test run failed the ADR coverage assertion. The original rule was restored before the passing API run.

Staging sign-off is pending. Docker is unavailable in the local environment, so this run exercised PostgreSQL and local private uploads through the test harness. The staging rehearsal must exercise Compose and S3-compatible storage.

## Pull request rehearsal

The **Phase 1 Compose rehearsal** GitHub Actions job creates an isolated Compose stack on each pull request. It checks the web sign-in page, creates the first platform administrator, signs in as every role, verifies tenant settings and job-order history, and checks that MinIO keeps a real tenant logo private. The job removes the disposable containers and volumes afterward. Record the green run as deployment rehearsal evidence. Staff acceptance on the intended launch environment remains a separate step. [CI workflow](../../../.github/workflows/ci.yml)
