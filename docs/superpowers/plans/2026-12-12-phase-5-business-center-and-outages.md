# Phase 5 Business Center and Outages Implementation Plan

> **For agentic workers** Use superpowers:executing-plans to implement this plan task by task after the written plan is approved. Track work with the checkboxes below.

**Goal** Let a BC officer record a recovery from Business Center and verify that Inventory Staff sees the same serial as **Terminated** at the chosen location.

**Architecture** Add recovery-specific lookups and a Business Center entry around the existing recovery transaction. The browser regression verifies the staff workflow and the Compose rehearsal verifies persisted behavior through the deployed API on a clean tenant.

**Tech stack** NestJS, Prisma, PostgreSQL, Next.js, TanStack Query, Vitest, Playwright, Docker Compose, GitHub Actions.

**Basis** [Phase audit](../../../PHASE-AUDIT.md#phase-5), [progress report](../../plan/PROGRESS-REPORT.md), [UI-5 and recovery decision](../../plan/WEB-UI.md#ui-5-business-center-phase-5), [Business Center cutover](../../plan/BUSINESS-CENTER-CUTOVER.md#go-live-gates), and [ADR 0003](../../decisions/0003-roles-and-permissions.md).

## Findings and decisions

Audited `origin/main` at `788d6073f202161a975b122416a3715edd964200`, the merge of PR #10. The standard check and the Foundation, Sales, and Dispatch and Field rehearsals passed on PR #10. Phase 5 coverage below reflects a source review of current main. [PR #10 checks](https://github.com/vitalminds-devops/nexus-app-live/pull/10/checks) · [CI workflow](../../../.github/workflows/ci.yml#L8)

| Area | Current implementation and evidence | Phase 5 work |
| --- | --- | --- |
| Recovery entry and permission | BC has `TERMINATED_SUBSCRIBERS` RC. The module layout has no Recoveries tab. Warehouse recovery uses `CustomerPicker`, `POST /serials/lookup`, and `useRefs()` for locations, material labels, units, and categories. Those Warehouse reads are guarded by `WAREHOUSE:R`. The Warehouse browser path signs in as Inventory Staff. [Matrix](../../../packages/shared/src/permissions.ts#L99) · [Business Center layout](<../../../apps/web/src/app/(app)/business-center/layout.tsx#L10>) · [Warehouse layout](<../../../apps/web/src/app/(app)/warehouse/layout.tsx#L25>) · [Form](<../../../apps/web/src/app/(app)/warehouse/recoveries/page.tsx#L136>) · [Reference queries](../../../apps/web/src/lib/warehouse.ts#L198) · [Serial guard and recovery routes](../../../apps/api/src/warehouse/warehouse.controller.ts#L92) · [Location guard](../../../apps/api/src/reference-data/reference-data.controller.ts#L163) · [Browser](../../../apps/web/e2e/recoveries.spec.ts#L11) | Add the Business Center entry and replace its Warehouse-only dependencies with scoped lookups. |
| Transaction and boundaries | The service accepts a non-deleted customer and an active receiving location in the same tenant. The serial must be `INSTALLED` at that customer. It writes a recovery, serial update, and zero-quantity `TERMINATION` movement atomically. The API test covers Admin success, Viewer write denial, a non-installed serial, duplicate refusal, and other-tenant list isolation. The browser suite checks the result as Inventory Staff. [Service](../../../apps/api/src/warehouse/warehouse.service.ts#L387) · [Location validation](../../../apps/api/src/warehouse/warehouse.service.ts#L566) · [Stock writer](../../../apps/api/src/warehouse/stock.ts#L20) · [HTTP](../../../apps/api/test/warehouse.e2e-spec.ts#L350) · [Browser](../../../apps/web/e2e/recoveries.spec.ts#L35) | Cover BC success and reload, a refused submission with an unchanged snapshot, and explicit lookup and cross-tenant write boundaries. |
| Inbound logs | Matrix validation, a linked `FOR_DISPATCH` job order, atomic failure, callback conversion, and browser access to the linked repair are covered. [UI](<../../../apps/web/src/app/(app)/business-center/page.tsx#L133>) · [HTTP](../../../apps/api/test/business-center.e2e-spec.ts#L73) · [Browser](../../../apps/web/e2e/business-center.spec.ts#L56) | Reuse the suites and verify a real Dispatch read of the linked order in Compose. |
| ADS/PDS call-outs | Status-matched call-outs, filters, and both call types are covered. [UI](<../../../apps/web/src/app/(app)/business-center/outbound/page.tsx#L30>) · [HTTP](../../../apps/api/test/business-center.e2e-spec.ts#L121) · [Browser](../../../apps/web/e2e/business-center.spec.ts#L88) | Reuse the suites. |
| Surveys | PIS and PRS eligibility, nine ratings for contacted surveys, and duplicate rejection are covered. [UI](<../../../apps/web/src/app/(app)/business-center/surveys/page.tsx#L57>) · [HTTP](../../../apps/api/test/business-center.e2e-spec.ts#L146) · [Browser](../../../apps/web/e2e/business-center.spec.ts#L107) | Reuse the suites and confirm launch prompts and scale during staff acceptance. |
| CX and inquiries | Configured CX categories and client and non-client inquiries are covered. [CX UI](<../../../apps/web/src/app/(app)/business-center/cx/page.tsx#L52>) · [Inquiry UI](<../../../apps/web/src/app/(app)/business-center/inquiries/page.tsx#L53>) · [HTTP](../../../apps/api/test/business-center.e2e-spec.ts#L132) · [Browser](../../../apps/web/e2e/business-center.spec.ts#L134) | Reuse the suites. |
| Outages | Recording, resolution, resolved readback, writer restrictions, and cross-tenant update denial are covered. [UI](<../../../apps/web/src/app/(app)/outages/page.tsx#L70>) · [HTTP](../../../apps/api/test/business-center.e2e-spec.ts#L190) · [Browser](../../../apps/web/e2e/business-center.spec.ts#L159) | Reuse the suites and rehearse the deployed flow in Compose. |

The approved scope preserves current subscriber eligibility across both entry points. `Customer.status` is independent of the resulting serial status. The existing Warehouse HTTP fixture creates a default `PROSPECT` customer and successfully recovers its installed unit. The lookup choice keeps serial and location inputs independently usable and limits both to recovery fields. The Warehouse serial search has a wider response and supports general stock tasks. A combined endpoint would couple serial searches to location loading and repeat the location payload per search. [Customer default](../../../apps/api/src/customers/customers.service.ts#L21) · [Warehouse fixture](../../../apps/api/test/warehouse.e2e-spec.ts#L36) · [Warehouse lookup](../../../apps/api/src/warehouse/warehouse.service.ts#L518)

## Global constraints

- Preserve the existing permission matrix, tenant restrictions, Warehouse UI, and recovery transaction. BC officers have zero Warehouse module access. Viewer retains existing recovery read access. Dispatch and roles without a recovery grant are denied.
- All receiving locations must be active and in the caller's tenant. Any existing location type remains eligible. Keep historical location labels readable after deactivation.
- Use the repository Playwright fixtures and a dedicated local PostgreSQL database whose name is exactly `nexus_test`. Run API and browser suites successively.
- Keep all three existing Compose rehearsals on every PR and add a fourth matrix entry. Keep legacy migration, deferred network features, and other phases outside scope.
- Begin implementation only after approval of this plan. Fetch `origin/main` and check out a new branch `feat/phase-5-business-center-outages` from the fetched tip. Include this plan on that branch. Work stays unmerged until the user approves the PR merge.

## Review focus

- The same exact serial number can exist across materials. Show only matching installed units for the selected customer and require an explicit choice when multiple match. Task 1 and Task 2.
- A stale selection can target a location deactivated while the form is open. Refuse the request and preserve the serial assignment, recovery rows, movements, and balances. Task 2.
- Cross-tenant customer, serial, or location IDs and a forged tenant selector must neither reveal a foreign row nor allow a write. Task 1.
- A tenant may turn off a role's recovery module. The guard must deny the API and the Business Center link and deep route must respect the restriction. Task 1 and Task 2.
- A receiving location can be deactivated after a successful recovery. The historical recovery keeps its recorded location label while new forms omit it. Task 1.

## Task 1. Add the recovery lookups and HTTP boundary coverage

**Files**

Modify `apps/api/src/warehouse/warehouse.dto.ts`, `warehouse.controller.ts`, `warehouse.service.ts`, and `apps/api/test/warehouse.e2e-spec.ts`.

**Interfaces**

| API | Contract |
| --- | --- |
| `GET /terminated-subscriber-recoveries/locations?tenantId=<uuid>` | `TERMINATED_SUBSCRIBERS:C`. Returns `{ id: string; name: string }[]` sorted by name for active locations of any type in the effective tenant. |
| `POST /terminated-subscriber-recoveries/serial-lookup` | `TERMINATED_SUBSCRIBERS:C`, HTTP 200. Body `{ customerId: string; serialNo: string; tenantId?: string }`. Returns `{ id: string; serialNo: string; materialCode: string }[]`. One trimmed, case-insensitive exact serial number, scoped to the selected non-deleted customer and current `INSTALLED` state. A missing or ineligible match returns `[]`. |
| `GET /terminated-subscriber-recoveries` | Existing permission, filters and pagination. Add `location: { name: string }` to each row using the recorded relation, including inactive locations. |

- [x] Add `recovery lookups return only eligible tenant choices` under the existing Warehouse recovery tests. Use the current fixture helpers and a BC token. Assert exact result shapes, lowercase lookup matching an uppercase installed number, empty results for prefix, wrong customer, non-installed unit and a deleted customer, and stable material labels for two matching candidates under different materials. Create an active and an inactive location. Assert active options only, including an active crew location, then read a saved row after its location is deactivated and assert the historical name is still present. Check malformed IDs and blank or overlength serial input return 400.
- [x] Add `BC can recover in its tenant without stock access` and `recovery permissions and tenant scope reject forged requests`. As BC, POST one installed unit at the valid receiving location, read the same ID and actor, and assert the serial has `status: 'TERMINATED'`, chosen `locationId`, and cleared customer and job-order pointers. Assert exactly one `TERMINATION` movement with `quantity: 0` and unchanged usable balances. Assert BC receives 403 for general serial lookup, serial list, stock locations, materials, stock summary, balances, movements, and a representative stock write. Verify Dispatch is denied both lookup routes and recovery list/create, Viewer can list but cannot create or use form lookups, and unauthenticated callers are denied. Toggle the BC officer's `TERMINATED_SUBSCRIBERS` restriction through the existing settings endpoint and assert all four recovery routes return 403.
- [x] In the tenant-boundary test, use real tenant A and B rows and legitimate tokens for both tenants. With tenant A's BC token, send tenant B's customer to the serial lookup and expect `[]`. Supply `tenantId` for the other tenant in the list and lookup reads and assert results stay scoped to the caller, including when a foreign location is used as the list filter. Verify a platform user must name a tenant on these reads and sees only that tenant. Submit new recoveries containing a foreign location, foreign customer, foreign serial, or inactive location independently. Expect 404, 400, 409, and 404 respectively. Compare the recovery IDs, movement IDs, affected serial rows, and stock balances before and after all refusals. Keep the existing duplicate and non-installed regressions.
- [x] Run `pnpm.cmd test:e2e test/warehouse.e2e-spec.ts` against local `nexus_test`. Expect the new lookup contract or missing coverage assertions to fail before the route changes.
- [x] Add `RecoveryLookupQuery` with optional UUID `tenantId` and `RecoverySerialLookupDto` with required UUID `customerId` and trimmed, nonempty `serialNo` up to 100 characters. Add `WarehouseService.recoveryLocations(user: AuthUser, q: RecoveryLookupQuery)` and `WarehouseService.lookupRecoverySerial(user: AuthUser, dto: RecoverySerialLookupDto)`. Use `tenantRead` and Prisma selects for the exact contract. Use the serial column's existing case-insensitive equality and deterministic order by material code and ID. Require the customer relation to be non-deleted and in scope. Amend `recoveries()` to select the location name. Keep `recoverTerminated()`, existing Warehouse guards, and permission definitions. Apply the standard permission decorator so tenant restrictions run through the existing guard.
- [x] Re-run `pnpm.cmd test:e2e test/warehouse.e2e-spec.ts` and expect all cases to pass. Commit the API task after review.

## Task 2. Add the Business Center entry and prove the browser workflow

**Files**

Create `apps/web/src/app/(app)/business-center/recoveries/page.tsx`, `apps/web/src/components/recoveries/record-recovery-dialog.tsx`, and `apps/web/e2e/business-center-recoveries.spec.ts`. Modify `apps/web/src/app/(app)/business-center/layout.tsx`, `apps/web/src/app/(app)/warehouse/recoveries/page.tsx`, and `apps/web/src/lib/warehouse.ts` for the shared dialog and recovery row type. Reuse `CustomerPicker`, `CursorPager`, and the existing access-denied UI.

- [x] Add `BC records an installed unit and Inventory sees it after reload`, `a stale receiving location is refused without stock or recovery changes`, and `recovery navigation follows role access`. Use `resetAndSeed`, `captureFailures`, and fresh `signIn` contexts for `care`, `inventory`, `dispatch`, and `viewer`. Use the existing API sign-in pattern for synthetic fixture setup and authenticated snapshot reads. Keep the spec independent of the ADS/PDS mutations in `business-center.spec.ts`.
- [x] In the success test, navigate via the Business Center Recoveries tab. Select Maria Dela Cruz and `HWTC5A3C1000`, and select **Main warehouse** as the receiving location. Assert **Installed · ONU-HG8145**, submit through the real dialog, wait for HTTP 201, and after reload verify one row for the same customer, serial, location, and BC actor. Use the Inventory Staff browser to open **Serials & reels**, search that serial and verify the same row says **Terminated** and **Main warehouse**. Assert the BC session does not issue general Warehouse reference or stock reads while opening and submitting the form.
- [x] In the refusal test, create an active receiving location **Phase 5 intake** for the fixture. Try Jose's `HWTC5A3C1001` with Maria selected and assert it is unavailable, then switch to Jose and confirm his installed unit is eligible. Select **Phase 5 intake** in the BC dialog. In a separate authorized API context deactivate that location and capture the baseline after deactivation. Submit the still-open form through the UI. Assert the actual POST returns 404, **Unknown stock location** is visible, and the dialog stays open. Reload and compare recovery IDs, movement IDs, serial state and balances to the baseline. Jose's unit must still be `INSTALLED` on his account and there must be no new recovery. Reopen the dialog and confirm the inactive location is absent.
- [x] In the role test, verify BC sees the recovery entry and has no Warehouse nav or deep-link access. Dispatch has no Business Center Recoveries tab and gets the access-denied state on the URL. Viewer can read recoveries without a **Record recovery** action. In a fresh BC session after an admin restricts `TERMINATED_SUBSCRIBERS` for that role, verify both the tab and direct access are denied. Clear the fixture restriction in cleanup.
- [x] Run `pnpm.cmd test:browser business-center-recoveries.spec.ts` after the API suite exits. Expect the missing Business Center tab or route to fail before UI changes.
- [x] Add the BC route under the existing Business Center layout and enforce `TERMINATED_SUBSCRIBERS:R` in both the tab and route. Render the paginated existing recovery list using its recorded location name. Gate the recording dialog with `TERMINATED_SUBSCRIBERS:C`. For platform users, use the selected tenant for customer and lookup queries and show the existing pick-a-tenant state before loading records.
- [x] Share `RecordRecoveryDialog({ open, onOpenChange, source }: { open: boolean; onOpenChange: (open: boolean) => void; source: "business-center" | "warehouse" })` for common fields and submission through the existing POST. Keep Warehouse lookup behavior and its existing refusal copy. In Business Center, load active locations through the recovery endpoint and use the narrow serial endpoint only after a customer is selected and a nonblank exact number is debounced. Key queries by tenant, customer and number. Clear the picked candidate when customer or serial changes and allow submit only for the current resolved lookup and a selected location. For multiple candidates, reuse the material chooser with returned material codes. Use **No installed unit matches this customer and serial number.** for an empty result. Surface lookup errors with retry or a clear path to retry, and preserve form state on server refusal. Invalidate the recovery list and relevant serial/stock query caches after success.
- [x] Run `pnpm.cmd test:browser business-center-recoveries.spec.ts business-center.spec.ts recoveries.spec.ts roles.spec.ts role-restrictions.spec.ts`. Expect the new scenarios and legacy Warehouse, Business Center, and role transitions to pass. Commit the UI and browser task after review.
- [x] Verify the retry behavior found in whole-branch review. After a stale-location refusal, the open dialog refreshes its locations and disables the invalid submission. When two installed candidates share a serial number and another worker recovers the selected candidate, the 409 refreshes the list and requires an explicit choice before the surviving material can be submitted.

## Task 3. Add the Phase 5 Compose rehearsal

**Files**

Create `.github/scripts/business-center-smoke.mjs`. Modify `.github/workflows/ci.yml`. Reuse `.github/scripts/compose-smoke.mjs`, `.github/scripts/dispatch-smoke.mjs` as a reference, and `docker-compose.yml`.

- [x] Add `name: Phase 5 Business Center and Outages Compose rehearsal` with `phase: business-center` to the existing PR matrix. Keep the standard check and all prior matrix entries. Inherit isolated Compose project names, disposable credentials, `up --build --wait`, bootstrap, failure logs, and volume cleanup.
- [x] Use `bootstrap`, `createStaff`, `json`, and `request` to create a synthetic tenant `business-center-rehearsal` and sign in as Admin, BC Officer, Inventory Staff, Dispatch, and a technician for the crew. Use normal application endpoints. As Inventory Staff, create a unit, material, Warehouse receiving location, and crew stock location. Deliver serial `PHASE5-ONU-001` to the warehouse and transfer it to the crew. Create a synthetic customer and use the same Dispatch repair, crew assignment, resolution, and usage flow as the Warehouse fixture to install the unit. Verify its installed customer link through an Inventory Staff read before recovering it.
- [x] As BC, verify both recovery lookups return the expected choices and a representative Warehouse read is forbidden. Record the recovery, then GET the saved row and assert recovery ID, serial, customer, actor and location. As Inventory Staff, GET the serial by number and verify its exact ID, `TERMINATED` status, and receiving location ID. Read the associated zero-quantity movement by recovery source ID. Use a fresh API request for each readback.
- [x] As Admin, configure synthetic **Inbound Call**, **Ticket Creation** with `forcesJobOrder: true`, and **No Connection** with that technical action. As BC, create an inbound `TECHNICAL` log with `FOR_JO` and a `REPAIR` job order. Re-read the persisted log and match its linked job order ID. As Dispatch, read that exact job order and assert `FOR_DISPATCH`, expected customer and `REPAIR` type.
- [x] As BC, record a `REPORTED` outage for **Phase 5 rehearsal area**. Verify the open read, PATCH its resolution timestamp, and verify the outage is absent from the open list and present in the resolved list with the expected timestamp and ID. Log stages and record IDs without credentials. Run `node --check .github/scripts/business-center-smoke.mjs`. If Docker is available locally, run the disposable Compose rehearsal. Its GitHub Actions result remains required in Task 4. Commit the verified rehearsal changes.

## Task 4. Verify the branch, track launch acceptance, and open the PR

**Files**

Update `docs/plan/PROGRESS-REPORT.md`, `docs/plan/WEB-UI.md`, and `docs/plan/BUSINESS-CENTER-CUTOVER.md` to reflect the delivered entry and pending launch acceptance. Keep `PHASE-AUDIT.md` as evidence for its original revision.

- [x] Document launch acceptance as pending in the progress report. On staging, use the actual launch timezone, service area and role restrictions, then verify log options and the concern/action matrix including the forced job order option. Have staff confirm all nine survey prompts and the direction and meaning of the 1–5 scale, including the technician-demanded prompt. Confirm intended receiving locations and have BC and Inventory Staff rehearse recovery and readback, linked Dispatch creation and outage recording and resolution with synthetic records. Record date, revision, configuration, synthetic record IDs, staff sign-off and blockers. A passing synthetic CI rehearsal is independent evidence for the deployed stack.
- [x] Before running a resetting suite, check the resolved `TEST_DATABASE_URL` for a local host and exact pathname `/nexus_test` without printing credentials. Ensure port 3100 is free so Playwright builds and starts the API from this branch. Run the standard checks from the repo root in order. API e2e and Playwright must each finish before starting the other.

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
  node --check .github/scripts/business-center-smoke.mjs
  git diff --check
  ```

- [ ] Review the whole branch diff and commit the reviewed implementation, plan, and milestone documentation. Push `feat/phase-5-business-center-outages` and open a PR against `main`.
- [ ] Monitor the standard `check` job and all four Compose rehearsals through completion on the final PR head. Diagnose and fix in-scope failures, rerun the affected checks and monitor the updated head. Record the final head SHA, local commands and results, and the conclusion and Actions link for each check in the PR. Keep staff acceptance pending until independently observed.
- [ ] Present the PR and verification results to the user. Wait for explicit approval to merge.

## Local verification

The frozen install, shared build, Prisma generation, lint, type checks, smoke script syntax check, and Git whitespace check passed. The full suites passed 77 unit tests, 166 API tests, and 116 Chromium tests. The API and browser suites ran sequentially against local PostgreSQL `nexus_test`. Both stale-choice regressions failed against the previous dialog and passed after the lookup-refresh fixes. Docker Compose runs are tracked in the Phase 5 pull request.
