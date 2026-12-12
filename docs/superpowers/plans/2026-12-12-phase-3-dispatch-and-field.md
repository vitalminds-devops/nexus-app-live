# Phase 3 Dispatch and Field Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement the approved plan task by task. Steps use checkboxes for tracking.

**Goal**

Close the confirmed Dispatch sign-off gaps and verify the Dispatch-to-technician workflow in the browser and on a clean Compose stack.

**Architecture**

Keep the existing job-order transitions and Dispatch board. Add **Change crew** to the open attempt in the job order’s **Dispatches** tab, using the existing reassignment endpoint. Add a board read error with retry, and use real job orders and role sessions for browser verification. Extend the existing Compose matrix with an isolated Phase 3 API and storage rehearsal.

**Tech stack**

Node 24, pnpm, Next.js, React, TanStack Query, Playwright Chromium, NestJS, Prisma, Vitest, PostgreSQL, Docker Compose and MinIO.

**Spec**

[Phase 3 audit](../../../PHASE-AUDIT.md#phase-3) · [Dispatch sign-off blocker](../../../PHASE-AUDIT.md#sign-off-blockers) · [UI-3](../../plan/WEB-UI.md#ui-3-dispatch-and-field-phase-3--cutover-a) · [Phase 3 rollout](../../plan/PROGRESS-REPORT.md#progress-by-phase) · [ADR 0002](../../decisions/0002-job-order-lifecycle.md) · [Existing SAR plan](2027-02-09-phase-3-sar.md)

## Findings and design decisions

- Phase 2 already assigns a crew from Dispatch in Chromium. The API can change the crew on the open attempt, and the Dispatches tab shows the persisted roster. The browser has no action wired to `PUT /job-orders/:id/dispatch` or a regression spanning the outgoing and incoming crews' Today lists. Keep the approved rule of updating the open attempt in place and preserving completed attempts. A new attempt continues to come from a new dispatch after a field result. [Sales browser coverage](../../../apps/web/e2e/sales.spec.ts#L311) · [Attempt UI](../../../apps/web/src/components/job-order-records.tsx#L45) · [Reassignment endpoint](../../../apps/api/src/job-orders/job-order-records.controller.ts#L24) · [Attempt persistence](../../../apps/api/src/job-orders/dispatches.ts#L64) · [Today query](../../../apps/api/src/dispatch/dispatch.service.ts#L104) · [Dispatch API tests](../../../apps/api/test/dispatch.e2e-spec.ts#L73)
- The board API tests prove sequencing and grouping. The board has loading and empty states, but a failed initial read renders neither an error nor recovery. Use the existing keyboard controls and an inline **Retry** for the selected day. [Board UI](../../../apps/web/src/components/dispatch-board.tsx#L45) · [Board persistence test](../../../apps/api/test/dispatch.e2e-spec.ts#L144) · [Existing error component](../../../apps/web/src/components/warehouse/list-parts.tsx#L47)
- Phase 2 already uses the **Activated** dialog with completion, NAP, port and serial fields. The API checks substandard FOC inputs. The SAR browser test resolves its visit via HTTP to set up material usage. Add browser coverage for the **Resolved** dialog, missing input and durable history on a reassigned visit. [Phase 2 activation](../../../apps/web/e2e/sales.spec.ts#L327) · [FOC API test](../../../apps/api/test/dispatch.e2e-spec.ts#L181) · [SAR setup](../../../apps/web/e2e/sar.spec.ts#L110) · [Status history UI](../../../apps/web/src/components/job-order-sheet.tsx#L245)
- Mobile evidence and SAR have browser and API coverage for phone uploads, authorization, two touch signatures, signed corrections, and authorized private PDF retrieval. Re-run those suites and verify the same storage paths on Compose with synthetic files. [Technician browser cases](../../../apps/web/e2e/technician.spec.ts#L21) · [Evidence UI](../../../apps/web/src/components/job-order-records.tsx#L210) · [Evidence API tests](../../../apps/api/test/dispatch.e2e-spec.ts#L193) · [SAR browser case](../../../apps/web/e2e/sar.spec.ts#L20) · [SAR service](../../../apps/api/src/job-orders/sar.service.ts#L123) · [SAR API cases](../../../apps/api/test/sar.e2e-spec.ts#L157)

## Global constraints

- Reviewed baseline is `9401cdb10c386527c46cce9b787d6aa112675125`, the Phase 2 Sales squash merge. [PR #9 checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48916121948)
- After approval of this written plan, fetch `origin` again and create `feat/phase-3-dispatch-field` from the latest `origin/main`. Recheck the cited paths if the base advanced. Carry this plan into the Phase 3 branch and commit it by path with the Phase 3 work.
- Use the existing fixtures in `apps/web/e2e/support.ts`. Use local PostgreSQL with the exact database name `nexus_test`. Run all database-resetting commands sequentially.
- Keep the approved crew handoff semantics, existing role checks, attempt history, and same-group keyboard reordering. Leave the field lifecycle, mobile evidence and SAR product behavior as specified by the current contracts.
- Legacy migration, unrelated phases, field permissions changes and deployment changes are outside scope.

## Review focus

- A reassignment must preserve the attempt ID, dispatch timestamp, sequence, municipality group, remarks and classifications, including a classification deactivated after assignment. Task 1 covers persistence and the roster swap.
- A user without Dispatch update access must lack **Change crew**. A technician appearing solely as a driver must lack the job on Today. Task 1 covers both cases.
- A terminal outcome closes the current attempt. A stale reassignment request receives a conflict and leaves the closed attempt intact. Task 1 extends the API regression for this case.
- A failed board read must remain distinct from a successful empty read, including after a failed refresh with cached data. Task 2 covers failure and retry on the selected day.
- An incomplete outcome must preserve the current status and history. Task 3 verifies the before and after history on the same job order.

## Task 1. Assign and change the crew through Dispatch

**Files**

- Create `apps/web/e2e/dispatch.spec.ts` and `apps/web/src/components/change-dispatch-crew-dialog.tsx`.
- Modify `apps/web/src/components/job-order-records.tsx`, `apps/web/e2e/support.ts`, `apps/api/scripts/seed-warehouse-demo.mjs`, `apps/api/test/dispatch.e2e-spec.ts`, `apps/api/src/job-orders/job-orders.service.ts`, and `apps/api/src/job-orders/job-orders.dto.ts`.

**Interfaces**

- `ChangeDispatchCrewDialog({ jobOrderId, tenantId, attempt, onClose })` takes two IDs, the existing `DispatchAttempt` and a `() => void`. Use `GET /crews` and `PUT /job-orders/:id/dispatch` with `{ crewId, expectedDispatchId: attempt.id }`. Filter choices to the job's tenant. The current roster remains visible in the Dispatches tab.
- `JobOrdersService.updateDispatch(user, id, input)` retains the existing status and authorization contract. A supplied `expectedDispatchId` must match the open attempt. Read the persisted timestamp and board day under the job-order lock when `dispatchedAt` is omitted. Omitted `remarks` or `remarkClassificationIds` preserve those values on the open attempt. Explicit `remarks: null` or `remarkClassificationIds: []` clear their respective fields. Explicit new classification IDs keep current validation.

- [x] Extend the API suite with a today handoff test. Give the first attempt a remark and a classification, set group and sequence, then deactivate the classification. Change to a distinct, valid crew with a driver who is neither its leader nor member. Assert that the same open attempt keeps `dispatchedAt`, `dispatchDate`, `sequence`, `municipalityGroup`, `remarks`, and the old classification. Assert the stored leader, members, and driver use the selected crew defaults, and Today includes the job for its new leader and member only. Assert explicit clears work, then resolve the job and check the same request returns 409 and leaves the closed attempt intact.
- [x] Add only the missing fixture identities to the current seed and `Username` union. Reuse the seeded `dispatch`, `viewer`, `tech`, `tech-member`, and Crew Alpha. Add a distinct replacement leader, member, and driver-only technician, plus a second crew with that roster. Seed a synthetic `VISIT` in **For dispatch** and scope assertions by its job-order number. For this fixture only, round `joAt` down to the minute after creation so the dialog can submit the current minute on the tenant business day. Use separate technician contexts at 375 × 800.
- [x] Add `Dispatch hands off a visit to a replacement crew and records the outcome` in `dispatch.spec.ts`. Dispatch the visit from **For dispatch → Dispatched** with Crew Alpha and assert **Dispatches** shows exactly one open attempt with the expected leader and member. Prove both can see it on Today and the replacement crew cannot. Assert a viewer has no **Change crew** action. Change to the replacement crew through the dialog, then reload the board and technician pages. Assert the persisted attempt ID is unchanged, its displayed leader, member and driver are correct, the original crew loses the job, the incoming leader and member see it under **To do**, and the driver-only account does not see it. Wait for the corresponding Today reads before checking absence.
- [x] Run `pnpm.cmd test:e2e dispatch.e2e-spec.ts` and `pnpm.cmd test:browser dispatch.spec.ts -g 'hands off a visit'` sequentially. Expect the preservation assertion and missing **Change crew** action to expose the two gaps.
- [x] Implement preservation in `updateDispatch` after the conditional transactional job-order update, before writing the roster. Use the existing open attempt and its classification IDs for the omitted values, so stored inactive classifications can survive a change without being revalidated as new choices. Retain the stale-status check, current crew validation and existing `recordDispatch` path. Use `remarks?: string | null` on `CrewDto` to express an explicit clear on reassignment.
- [x] Add **Change crew** to the open attempt for a `DISPATCHED` job order when `can(me, "DISPATCH", "U")` is true. Use the repository’s form, dialog and error treatment. Show active crews with a leader, preselect the current crew when available, and require a different selection before saving. Show the selected crew’s default roster. A failed save keeps the form open with its error. On success invalidate `['job-order', jobOrderId]` and `['dispatches']`, then close. Keep the action scoped to changing the crew. The API retains the dispatch time when the request omits it.
- [x] Re-run `pnpm.cmd test:e2e dispatch.e2e-spec.ts sar.e2e-spec.ts` and `pnpm.cmd test:browser dispatch.spec.ts -g 'hands off a visit'` sequentially. Expect the same attempt ID, roster handoff, and preserved metadata to pass, including SAR access after a crew change. Commit the verified task.

## Task 2. Persist board grouping and order and recover from a failed read

**Files**

- Modify `apps/web/src/components/dispatch-board.tsx`, `apps/web/e2e/dispatch.spec.ts`, and the UI-3 board description in `docs/plan/WEB-UI.md`.

- [x] Add `Dispatch restores keyboard order and groups and retries the selected day`. Seed three dispatched visits through the real API for a known tenant-local date distinct from Today. Use **Set group** to place two visits in `Calapan` and one in `Naujan`. Verify existing up/down controls prevent crossing a group boundary. Focus the actionable reorder button and press `Enter`. Await the real sequence write and check the order inside `Calapan`. Reload, select the same day again, and verify both named groups and the saved order by job-order number.
- [x] Force only `GET /dispatches?date=<selected day>` to return 503 for an uncached read. Supply the same CORS headers as the existing browser failure fixtures. Assert the inline alert and **Retry** are visible, the empty message is absent, and the day picker still shows the selected day. Remove the interceptor and click **Retry**. Verify the recovered request targets the same day and restores both groups and their order without navigating. For the cached-read case, select an empty day, verify its successful empty state, advance the Playwright clock past the 30-second query stale time, intercept the populated day, and select it again to exercise a failed refetch and recovery.
- [x] Run `pnpm.cmd test:browser dispatch.spec.ts -g 'restores keyboard order'`. Expect grouping and reordering to work and the missing read error to fail the test.
- [x] Keep the board toolbar mounted and render the existing `LoadError` with `onRetry={() => void board.refetch()}` on a read error. Pass a board-specific fallback for an unknown error. Render reorderable rows or the empty state on successful reads only. Keep the existing up/down labels, within-group bounds and query date. Update the UI-3 table to describe the up/down controls.
- [x] Re-run `pnpm.cmd test:browser dispatch.spec.ts job-order-records.spec.ts`. Expect persisted groups, order, keyboard movement, retry and existing board-to-sheet navigation to pass. Commit the verified task.

## Task 3. Record a field outcome through its actual dialog

**Files**

- Extend `apps/web/e2e/dispatch.spec.ts`. The existing product path is `TransitionDialog` and `JobOrderSheet`.

- [x] Continue the Task 1 visit as Dispatch. From its board row, open **Resolved** through the job-order sheet. Capture the fresh status and history for this job order. Attempt submission with **Customer account number** empty. Assert that the control is required and invalid, the dialog stays open, and a fresh authenticated read still shows `DISPATCHED` and the same status history.
- [x] Fill account number `ACC-PHASE3-VISIT` and optional note `Verified service restored`. Submit through **Move to Resolved** and wait for the successful transition. Reload and reopen the same job order. Verify the **Resolved** status, exact account number, and a single **Dispatched → Resolved** history item with that note and the Dispatch actor. Verify the same attempt ID now has `statusAtEnd: "RESOLVED"` and an end timestamp. Reload the replacement member’s Today and verify the order appears under **Done** and is absent from **To do**.
- [x] Run `pnpm.cmd test:browser dispatch.spec.ts new-job-order.spec.ts technician.spec.ts sar.spec.ts sales.spec.ts`. Expect the new regression and the existing related workflows to pass. If the outcome test exposes a defect, fix and verify it in the owning dialog or sheet. Commit the verified task.

## Task 4. Rehearse Phase 3 on a clean Compose stack

**Files**

- Create `.github/scripts/dispatch-smoke.mjs` and a small synthetic SAR signature fixture under `.github/scripts/fixtures/` if needed for the dependency-free Node script. Modify `.github/workflows/ci.yml`. Reuse `.github/scripts/compose-smoke.mjs` and `docker-compose.yml`.

- [x] Add matrix entry `name: Phase 3 Dispatch and Field Compose rehearsal`, `phase: dispatch`. Reuse the pull-request trigger, isolated `COMPOSE_PROJECT_NAME`, generated disposable credentials, web health check, failure logs, and `docker compose down --volumes` cleanup from the Phase 1 and 2 jobs.
- [x] Use `bootstrap`, `createStaff`, `json`, and `request` from `compose-smoke.mjs`. Create a clean tenant `dispatch-rehearsal` with timezone `Asia/Manila` and a synthetic Oriental Mindoro address using the valid PSGC values from `sales-smoke.mjs`. Create a Dispatch account, two crews with distinct technician leaders and members, and one synthetic `VISIT` via public application endpoints. Assign it through the existing transition endpoint, check the persisted attempt and tenant-local board, change crew, and verify the attempt is still open with the same ID while Today moves to the incoming roster.
- [x] As the incoming member, upload a synthetic file through `POST /technician/job-orders/:id/attachments`. Assert authenticated readback matches the uploaded bytes, an unauthenticated API request is denied, and the raw MinIO object URL is denied anonymously. Use the privacy assertion pattern in `sales-smoke.mjs`. Verify the outgoing crew cannot upload to this visit after handoff.
- [x] Use the known-good signed **Other** service-visit shape from `sar.spec.ts` and SAR validation tests. Supply a fixed synthetic PNG with visible ink for each signature and submit revision 0 as the incoming member. Confirm a persisted SAR number and revision 1 and check that Dispatch retrieves an authenticated `%PDF-` response while unsigned-in and outgoing crew requests are denied. Keep fixture bytes and form fields free of customer data. Resolve the visit as Dispatch, then read job status and history back and verify **Resolved** under the incoming member’s Today results. Log the successful stages and job-order number without credentials or file contents.
- [x] Run `node --check .github/scripts/dispatch-smoke.mjs` and execute the rehearsal against disposable local Compose when Docker is available. Verify the Phase 3 GitHub Actions job on the PR in Task 5. Commit the verified task.

## Task 5. Verify, open the PR and track launch acceptance

**Files**

- Update the Phase 3 follow-up in `docs/plan/PROGRESS-REPORT.md` to link this plan and track launch acceptance. Use the PR for check results and links.

- [x] Read `apps/web/AGENTS.md` and its applicable local Next.js guidance before web changes in Task 1. For local verification, check the resolved `TEST_DATABASE_URL` hostname and pathname without printing credentials. Use `localhost` or `127.0.0.1` and exact pathname `/nexus_test`, plus the existing test `JWT_SECRET`. Ensure port 3100 is free before the browser run, since local Playwright can reuse an existing API there. Follow the current CI sequence from the repository root and run the database suites in sequence.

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
  git diff --check
  ```

- [ ] Record local results, review the diff, and commit the documentation and any remaining reviewed Phase 3 files. Push `feat/phase-3-dispatch-field` and open a PR against `main`.
- [ ] Monitor `check`, **Phase 1 Compose rehearsal**, **Phase 2 Sales Compose rehearsal**, and **Phase 3 Dispatch and Field Compose rehearsal** through completion on the latest PR head. Diagnose and fix in-scope failures and repeat the affected checks. Record the head SHA, local results, job conclusions and Actions links in the PR. Wait for explicit merge approval.
- [ ] Track actual launch acceptance independently in the progress report. Use a staging tenant with the launch timezone and service area, intended role restrictions, real crew configuration, and private object storage. With synthetic job and file data, have staff sign in as Dispatch and technician, verify crew assignment and handoff, board order and grouping after reload, evidence upload, two SAR signatures and authorized PDF access, and resolution and history after reload. Record the date, revision, tenant configuration, job-order number, staff sign-off and any blocking results. Keep acceptance pending until this run is observed.

## Local verification

Frozen install, shared build, Prisma generation, lint and type checks passed. The full suites passed 77 unit tests, 163 API tests, and 112 Chromium tests. The API and browser suites ran sequentially against local `nexus_test` and included all focused Phase 3 cases. The smoke script passed the Node syntax check. Docker is unavailable locally. The PR records GitHub Actions and Compose results, and launch acceptance is tracked in the progress report.
