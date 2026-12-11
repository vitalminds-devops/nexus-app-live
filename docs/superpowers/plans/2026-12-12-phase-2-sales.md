# Phase 2 Sales Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task by task after approval. Steps use checkboxes for tracking.

**Goal.** Close the Sales audit gaps and collect evidence that staff can take a sale from lead capture through confirmation and verify the resulting customer account after activation.

**Architecture.** Keep the existing Sales and job-order endpoints, tenant scopes, transition rules, reference lists, and Playwright test harness. Capture external attribution on the lead and carry it to the job order. Let Sales choose a job-specific service address at close and share the existing hold role rule between the API and the action menu.

**Tech stack.** Node 24, pnpm, Next.js, React, Playwright Chromium, NestJS, Prisma, Vitest, PostgreSQL, and Docker Compose with MinIO.

**Spec.** [Phase 2 audit](../../../PHASE-AUDIT.md#phase-2), [Sales sign-off blocker](../../../PHASE-AUDIT.md#sign-off-blockers), [phase rollout](../../plan/PROGRESS-REPORT.md#progress-by-phase), [UI-2 Sales](../../plan/WEB-UI.md#ui-2-sales-phase-2), and [ADR 0002](../../decisions/0002-job-order-lifecycle.md).

## Findings and design

- The API already enforces plan KYC and links a lead to exactly one activation job order in a transaction. The browser has a KYC checklist and plan setup coverage. The missing regression is the actual lead close, followed by the role handoffs with the same job order.
- Current ISP is already editable on a lead. The lead endpoint accepts and validates external-agent IDs and copies that ID to the created job order. New/Edit Lead currently exposes only the internal agent. The job order's external agent comes from the lead, so launch needs one optional picker on New/Edit Lead. A second editable picker at close would require deciding whether a change also updates the lead. Keep any attribution correction on the open lead.
- Close Deal currently inherits the customer address. Keep that as the default and offer **Another address** for the installation site, using the existing province, city, barangay and street fields. A customer-address-only flow would be smaller but could force Sales to change the customer record for a single installation. The close-deal DTO already supports the override and the customer record should retain its own address.
- The action menu gets permitted transitions from the API, but offers holds by status alone. A `BC_OFFICER` can see **For compliance** in Verification or Validation despite the API rejecting it. Use the existing role and status rules for both the menu and the server.
- Customer account terms are already editable. Activation already writes the account number and account status in the transaction. Exercise the existing Dispatch and activation dialogs to verify customer persistence.

## Global constraints

- Start implementation from freshly fetched `origin/main`. The reviewed baseline is `f9f07a1b358afb5d360a9e480a8b3b8e549bcc7e`, the PR #8 merge. Use the existing standard CI job and **Phase 1 Compose rehearsal** on the implementation PR.
- Use the dedicated local PostgreSQL database named exactly `nexus_test`. Confirm the database name in `TEST_DATABASE_URL` before running suites. The fixtures apply migrations and reset application tables, so run the API and browser suites sequentially. Ensure port 3100 serves the test API on `nexus_test` before using it, as Playwright can reuse that port locally.
- Reuse `resetAndSeed`, `signIn`, `captureFailures`, the existing fixture PDF, and both Playwright web servers. Use isolated browser contexts by role. Use normal UI mutations for new lead, KYC upload, close deal, holds, transitions, customer edit, dispatch, and activation. Use real API reads for IDs or fields the UI doesn't display and explicit negative permission assertions.
- Preserve the existing role matrix, tenant restrictions, transition graph, data model, and API contracts. Phase 3 product work and legacy migration are out of scope. The Dispatch flow is used only to verify the Sales customer record. Use synthetic KYC and customer data throughout.

## Review focus

- A lead without external attribution still closes, and editing a lead can clear an optional association. Task 1.
- A platform admin sees references from the tenant that owns the lead or customer. New prospects use the tenant selected in the sidebar. Task 1.
- Switching back to the customer address after entering a different one drops the alternate payload. A partial alternate address never submits. Task 2.
- Blocked close leaves Verification empty. Successful close leaves exactly one job order after reload. Task 2.
- A role with job-order update permission can still lack permission for a specific move or hold. Its denial must preserve the queue, hold and history. Task 3.
- Activation updates account identity without losing pre-existing terms. Task 4.

### Task 1. Capture and verify lead references

**Files.** Add `apps/web/e2e/sales.spec.ts`. Modify `apps/web/src/app/(app)/sales/page.tsx` and `apps/web/src/lib/types.ts`. Extend the existing close-once test in `apps/api/test/sales.e2e-spec.ts`.

- [x] In `sales.spec.ts`, start `a KYC-gated lead reaches activation through the Sales queues` with `resetAndSeed()` and separate Admin and Sales Agent sessions. Through Settings → Reference data, configure an active **Phase 2 Sales** team, **Ari External** assigned to that team, **Phase 2 ISP**, **Phase 2 Referral** sales source available to the Sales Agent, and **Fiber · Phase 2 ID** plan requiring **ID (front)** (`ID_FRONT`). Follow the form and locator patterns in `reference-data.spec.ts`. Use a unique synthetic lead customer with a distinct street and a valid address from the seeded PSGC hierarchy. Reuse the customer quick-add flow.
- [x] As `sales`, choose **Phase 2 ISP** and **Ari External** on New Lead. After saving and reloading Pipeline, reopen Edit and assert both selections from the loaded lead. Exercise clearing and restoring the external agent through Edit and reload, keeping the ISP selection. Capture the lead and customer IDs from the real create response for later steps. Run `pnpm.cmd test:browser sales.spec.ts` and confirm the missing picker is the first failed assertion.
- [x] Add `externalAgentId: string | null` to the web `Lead` interface. In `LeadDialog`, load active tenant external agents from `GET /external-agents`, show optional **External agent** to users who can open the lead form, and bind it to `lead?.externalAgentId`. Follow the existing ISP serialization contract: a blank create omits the field, a blank edit sends `null`, and a selection sends its ID. Keep the internal agent picker and ownership behavior independent.
- [x] Scope reference requests and cache keys to the lead's tenant, the selected customer's tenant, or the sidebar tenant for a new prospect. Clear an ISP or external-agent selection when the customer choice changes the reference tenant. In Close Deal, use the lead's tenant for plans and sales sources. Verify as a platform admin with external agents in two tenants, including editing a lead while the sidebar points to the other tenant.
- [x] In the existing API close-once test, create a tenant external agent, set its ID on the lead before closing, and assert the stored job order carries that same ID along with the existing customer, agent, plan and source assertions. Keep the duplicate-close and count assertions. The browser's second customer in Task 2 exercises closing without an external agent.
- [x] Run `pnpm.cmd test:e2e sales.e2e-spec.ts`, then `pnpm.cmd test:browser sales.spec.ts`. Expect the API assertion and lead creation/edit segment to pass.

### Task 2. Close the KYC-gated lead with the chosen service address

**Files.** Continue `apps/web/e2e/sales.spec.ts`. Modify `CloseDealDialog` in `apps/web/src/app/(app)/sales/page.tsx`. Reuse `apps/web/src/components/address-fields.tsx` and `apps/web/e2e/fixtures/sample.pdf`.

- [x] Extend the main browser test. Before opening Close Deal, verify the Verification tab count is zero. Fill plan, source and installation type, keep the default valid closing time, and leave installation schedule blank so that CX enters it later. With all other required fields valid, assert **1 KYC file missing** is disabled and the lead remains open with no job order. Reopen Verification or use the real counts read to confirm there is still no Verification job order. Upload `sample.pdf` as **ID (front)** through the checklist and assert that the checklist reports the document present and the **Close deal** button becomes enabled.
- [x] In that same test, choose **Another address**, try to submit with an incomplete PSGC chain and assert the address error and no close. Select a valid province, city and barangay within the tenant's service area, enter a distinct alternate street, and close through the UI. Capture the linked job order ID and number from the successful response. Revisit Verification after reload and assert its count is one, exactly one row matches the customer, the row has that job order number, and the lead is gone from the open list. Open the row and assert the alternate service address. Use an authenticated `GET /job-orders/:id` to assert the exact `externalAgentId` and service codes. Reopen the customer to verify the original address remains.
- [x] Add an independent browser case `close deal can use the customer address and omit external attribution`. Reset and reuse the basic seeded plan and source. Create a lead without an external agent, enter an alternate address, then switch back to **The customer's address** before closing. Check that the created job order has the customer's address and a null external agent. Assert the close request omits the four service-address keys.
- [x] Run `pnpm.cmd test:browser sales.spec.ts` and confirm the address control assertions expose the missing UI.
- [x] In `CloseDealDialog`, add an optional **Service address** radio group with **The customer's address** as the default and **Another address** revealing `AddressFields`. Reuse the pattern from `new-job-order.tsx`. When alternate is selected, require the complete PSGC chain and show **Pick the province, city and barangay of the service address.** for an incomplete selection. Require a nonblank alternate street of at most 300 characters so the API cannot combine an alternate locality with the original street. Send trimmed values as `serviceProvinceCode`, `serviceCityCode`, `serviceBarangayCode`, and `serviceStreet` only with the alternate option selected. Let the API validate the tenant's location hierarchy.
- [x] Run `pnpm.cmd test:browser sales.spec.ts new-job-order.spec.ts` and `pnpm.cmd test:e2e sales.e2e-spec.ts locations.e2e-spec.ts` sequentially. Expect the new close cases, the existing address controls and the server KYC, duplicate-close, source and address checks to pass.

### Task 3. Carry the same job order through Verification, OMD and CX

**Files.** Continue `apps/web/e2e/sales.spec.ts`. Add a `sales-support` login with role `SALES_SUPPORT` to the existing test seed `apps/api/scripts/seed-warehouse-demo.mjs` and the `Username` union in `apps/web/e2e/support.ts`. Update `packages/shared/src/job-orders.ts`, `apps/api/src/job-orders/job-orders.service.ts`, and `apps/web/src/components/job-order-queue.tsx` for the hold affordance.

- [x] Use the seed's `sales` (`SALES_AGENT`), new `sales-support`, and `care` (`BC_OFFICER`) in separate contexts. Continue from the job order ID and number captured in Task 2. Verify Sales Agent can read their own job order but has no row or detail-sheet move or hold controls. As CX in Verification, wait for **No moves for your role** and assert there is no **For compliance** action. With CX's authenticated API session, assert that posting the otherwise valid `FOR_VALIDATION` transition and `FOR_COMPLIANCE` hold both return 403 without changing status, hold, or history. Run the focused browser spec and verify the forbidden hold menu item reproduces the UI gap.
- [x] Export `canManageJobOrderHold(role: Role, reason: HoldReason): boolean` from `packages/shared/src/job-orders.ts`. Preserve the API rule: administrators and `SALES_SUPPORT` may set or release all listed reasons, and `BC_OFFICER` may set or release CX reasons only. Keep module permission checks and status validation in their existing places. Use the helper in `JobOrdersService.hold` with its existing governing reason (`reason ?? jo.holdReason`). In `JobOrderActions`, use the signed-in role and the helper to filter hold reasons and to hide **Release hold** for a reason the role cannot clear. Keep job-order update gating on the callers.
- [x] As Sales Support, set **For compliance** in Verification. Reload and assert the same row, badge, and unchanged Verification count of one. Verify CX cannot see **Release hold** for that reason. As Sales Support, move to **For validation** through the transition dialog. Assert Verification falls from one to zero and Validation rises from zero to one. In Validation, assert the exact same job order has no hold badge. Revisit Verification and assert the previous row is gone.
- [x] As Sales Support acting for OMD, move the row to **For confirmation**. Assert Validation drops to zero, the old row disappears, and Confirmation rises to one with the same job order. As CX, set **For callback**, reload and verify it persists without affecting the count. Confirm through **For dispatch** and enter the required installation schedule. Assert Confirmation falls to zero and loses the row. In the Dispatch session, open the **For dispatch** queue and check the same job order appears once with the hold cleared and the recorded schedule. Use comparisons within each actor's own count scope.
- [x] Rebuild the shared package before testing. Run `pnpm.cmd --filter @nexus/shared build`, `pnpm.cmd test:e2e job-orders.e2e-spec.ts`, then `pnpm.cmd test:browser sales.spec.ts`. Expect the ADR matrix, server hold checks, browser role gates, queue movement, and count checks to pass.

### Task 4. Verify customer terms and account number after activation

**Files.** Continue `apps/web/e2e/sales.spec.ts`. Exercise the existing Customers page, Customer form, Dispatch queue, and `apps/web/src/components/transition-dialog.tsx`.

- [x] In the main test before activation, use Sales Support to edit the same customer through **Customers**. Set credit limit to `25000.00`, payment terms to `Net 30`, and Tax ID / VAT to `123-456-789`. Reload Customers, locate the unique record, and assert the detail and edit values by label. Confirm the customer has no account number at this point.
- [x] As the seeded `dispatch` user, dispatch the Sales job order from the **For dispatch** queue with Crew Alpha's leader and a separate technician in the fixture roster. Use the existing **Activated** transition from **Dispatched**. Fill completion and activation times in order with minute precision after the recorded dispatch time. Fill the required NAP code and port, modem and bundle box serial numbers, Converge JO number, unique order number, and customer account number `ACC-PHASE2-001`. Assert the transition succeeds and the same job order shows **Activated**. Do not seed the activation state or customer account number.
- [x] Reload Customers in the Sales Support session and reopen the same record. Assert **Active**, account number `ACC-PHASE2-001`, and the persisted credit limit, terms, and Tax ID. Check the account number in the customer record itself. Keep the existing dispatch and activation flow as exercised. Address any reproducible Sales or customer regression in its owning code.
- [x] Run `pnpm.cmd test:browser sales.spec.ts` from a fresh fixture reset. Expect all three cases to pass. The main case should report its stages with `test.step` and retain the existing failure screenshots and traces.

### Task 5. Verify the revision and rehearse on a clean launch tenant

**Files.** Use `.github/workflows/ci.yml`, `docker-compose.yml`, and `README.md`. Record Sales acceptance in `docs/plan/PROGRESS-REPORT.md` when evidence is available.

- [x] With `TEST_DATABASE_URL` pointing to the dedicated database and the existing local test JWT configuration in place, run the standard checks from the repository root. Expect every command to exit successfully. Use `pnpm` in place of `pnpm.cmd` on Linux.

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
  ```

- [ ] Confirm both PR jobs are green on the same revision. The existing Compose job validates startup, bootstrap and private storage plumbing. Record its run alongside the standard check. Perform the Sales acceptance below on that revision using separate clean staging volumes and private object storage. Use the existing Compose setup and bootstrap from PR #8.
- [ ] In the fresh tenant, configure the launch timezone and service area and create working Admin, Sales Agent, Sales Support, CX and Dispatch users with the intended tenant restrictions. In Reference data, configure the actual launch plans with their required KYC kinds, permitted sources by role, Sales teams with the assigned agents, and any ISP providers and external agents used at launch. Verify the saved catalogue and assignments after reload. Sign in as the launch Sales Agent and confirm the intended source and reference options are available.
- [ ] Use a synthetic customer and the launch plan's required identity documents. Record that incomplete KYC blocks closing, the authenticated upload succeeds, and closing creates one Verification job order after reload. Check that the KYC file downloads via the authorized app and is denied to a caller without file access. Verify external attribution and the chosen service address on the job order. Walk the same job order through Verification, OMD validation and CX confirmation with launch-role sessions. Check tab counts, hold persistence, removal from previous queues, and visibility to Dispatch.
- [ ] Edit account terms and dispatch and activate the same staging job order with an existing valid crew. Reload Customers and verify the exact account number and saved terms. Record the revision and CI run, rehearsal date, tenant and role configuration, job order number, and observed results. Keep KYC attachment contents out of the sign-off record. Record any failed check as a Sales sign-off blocker until it has been resolved and repeated.

## Local verification

Lint and type checks passed. The local suites passed 77 unit tests, 161 API tests, and 110 Chromium tests, including the three Sales browser cases. The API and browser suites ran sequentially against `nexus_test`. The implementation PR checks and clean-tenant Compose rehearsal remain pending. Docker is unavailable in the local environment.
