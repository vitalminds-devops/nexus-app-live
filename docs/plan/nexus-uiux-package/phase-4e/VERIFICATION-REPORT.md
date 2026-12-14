# Nexus UI/UX Phase 04E warehouse and inventory verification

**Status: Merged on 14 December 2026, Asia/Manila. VERIFIED.** The owner-authorized merge records final approval.
- The approved 4E findings (UX-04, UX-07 and UX-11; UX-09 checked) were reproduced and fixed.
- The independent review and its follow-up are complete (§7).
- Every mandatory gate passed on the merged revision.
- The open candidates in §9 are outside this slice.

Closeout:
- **Merge.** `nodexmon` merged [PR #36](https://github.com/vitalminds-devops/nexus-app-live/pull/36), final head `489b2f6`, as squash merge `281bf98`. Both have tree `cc43943`, so the merged content equals the tested head.
- **PR gates.** All eight jobs passed on the final head ([run 49241937271](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49241937271)):
  - the `check` job (13m19s), with 220 of 220 browser tests, 237 API E2E tests and 69 unit tests;
  - all seven Compose rehearsals.
- **Post-merge check.** The push check on `main` at `281bf98` passed ([run 49244091417](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49244091417)), with 237 API E2E tests and 69 unit tests. The PR-only Compose matrix is skipped on push.
  - The browser suite reported 219 passed and 1 flaky.
  - The flaky test, `job-orders-dispatch.spec.ts:381` ("a failed attachment removal keeps focus in the confirmation and sends one request"), failed once and passed on its CI retry.
  - That 4C test passed on the PR run of the same tree, and this slice did not change its component (`job-order-records.tsx`) or the focus helper it uses (`useReturnFocus`). It is recorded in §9.
- **Cleanup.** After the merge, the disposable PostgreSQL cluster (port 55543), its data, the evidence root and this session's Playwright MCP files were removed. Nothing listens on 55543, 3100 or 3101, and the shared server on 5432 was not touched.

## 1. Identity and scope

- **Date.** 14 December 2026, Asia/Manila.
- **Baseline.** `3bca288`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04e-warehouse`.
- **Tested code.**
  - `24f4ec5`: the fixes.
  - `3c5a4ae` and `c06b8b2`: the review fixes (§7).
  - `c06b8b2` is the final tested code. Later commits change documentation only.
- **Scope.** Slice 4E of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-04 and UX-09–11. Gap G12 applies.
  - [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04e-warehouse.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #34](https://github.com/vitalminds-devops/nexus-app-live/pull/34) (squash `2f56675`) and of its closeout [PR #35](https://github.com/vitalminds-devops/nexus-app-live/pull/35) (squash `3bca288`).
- All eight PR #35 jobs passed ([run 49229085010](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49229085010)).
- The push check on `3bca288` passed ([run 49230988497](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49230988497)).
- The 4D report, checklist and progress entry already record the merge and the post-merge check, so no closeout PR was needed.

**Superpowers.** Superpowers 7.1.0.
- **Loaded through the Skill tool:**
  - `using-superpowers`, by the session hook;
  - `writing-plans`, before the slice plan;
  - `test-driven-development`, before RED;
  - `requesting-code-review`, before the reviewer.
- **Not loaded:** `brainstorming`. No owner or business decision was needed: every change is an approved finding applied with existing patterns.
- **Advisor review.** One before any code. It flagged:
  - baseline probes that were too short or ambiguous: the 503 retries, the route-announcer alert, and the tab probe;
  - the P1 data guards coming first;
  - three more duplicate-submit paths: Undo usage, Record recovery and document removal;
  - the Table primitive's scroll container;
  - that the independent review must actually report.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright Chromium, axe-core 4.14.1 |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55543` (trust auth, loopback only).<br>• `nexus_test_phase04e`: browser data.<br>• `nexus_test_phase04e_api`: API E2E data.<br>Both were migrated with `prisma migrate deploy` (20 migrations). `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. The shared server on 5432 was not touched. |
| Fixtures | The repository warehouse demo seed, plus one synthetic tool declaration with a synthetic PDF. Uploads are isolated in `apps/api/.e2e-uploads`. Synthetic data only. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Memory | About 1 GB free. Local runs were kept to targeted specs, and the hosted `check` job runs the full suite. |
| Evidence root | `%TEMP%/nexus-uiux-phase04e-3bca288/`:<br>• `before/` and `after/`, each with `log*.json` and screenshots<br>• `logs/`<br>• `scripts/` (`explore.mjs`, `seed.mjs`, `serve.sh`, `env.sh`)<br>MCP screenshots are in the git-ignored `.playwright-mcp/`. |

**Baseline suite on `3bca288`.** 50 of 50 passed in 2.6 min (`baseline-specs.log`) across `stock`, `setup`, `serials`, `deliveries`, `transfers`, `movements`, `usage`, `recoveries`, `tool-declarations` and `business-center-recoveries`. There were no pre-existing failures.

**G12 baseline.** `explore.mjs before` and Playwright MCP covered:
- reflow on all 10 warehouse routes at 320, 360 and 390;
- focus after closing each detail panel at 390 and 1440;
- triple submits with API read-back;
- controlled 503s on reference, panel and filter reads;
- document removal;
- matched screenshots and axe at 1440 Light and Dark and at 390 Light.

The section F screenshots were taken on a fresh seed, both before and after.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`3bca288`) | Change | Acceptance (`warehouse-ux.spec`) |
| --- | --- | --- | --- | --- |
| W1 | UX-11, P1 (data) | Three submits of the Adjust stock confirmation sent 3 POSTs. The balance went from 480 to 483 instead of 481. | A `saving` ref on the confirm step, cleared on settle | One POST, balance +1 (API read-back) |
| W2 | UX-11, P1 (data) | Three submits of New delivery (bulk 2) created 3 deliveries, +6 stock. | `saving` ref | One POST and one delivery. A refused (409) save is resubmitted with exactly one more POST. |
| W3 | UX-11, P1 (data) | Three submits of New transfer created 3 transfers. | `saving` ref | One POST |
| W4 | UX-04, P1 | At 320 the document was 356 px wide (36 px overflow). Arrow keys selected Tools, but it sat off-screen at x 304–353. | Setup's TabsList sits in an `overflow-x-auto` strip | Tools is focused and selected at x ≤ 320. Page overflow is 0 at 320. MCP: x 250–299. |
| W5 | UX-07, P1 | A failed reference read (`/materials`, `/stock-locations`, `/units`, `/categories`) left only the placeholder in New delivery, New transfer, Adjust, the Setup form and Record recovery, and "—" in lists. There was no message or Retry. | `useRefs` adds `error` and `refetch`. `RefsError` (Alert with Retry) appears in the warehouse layout and in the Adjust, Setup (unit and category) and warehouse Record recovery dialogs. Adjust and Setup stay disabled while it shows. | New delivery and Adjust show the Alert. Retry restores the options, and Adjust is disabled meanwhile. |
| W6 | UX-07, P1 | The Stock panel said "Could not load balances/movements." with no Retry. A failed technician read left "All technicians" with no message. | `InlineError` with Retry (moved from New transfer into `list-parts`) | Both recover through Retry |
| W7 | UX-11, P2 | Closing the Stock, Usage or Tool declarations panel, or the Delivery sheet, left focus on `BODY` at 390 and 1440. | `useRowOpener(fallback)` (`lib/focus.ts`) returns focus to the row button, or to the search or filter when the row has left the list. Deliveries opened from a `?open=` link return to their row. On desktop, the aside's heading takes focus on open, as on Customers. A successful Retry first moves focus to a stable control. | Focus is on the row after Close (1440) and Escape (390). Also covered: a row hidden by search (to the search field), a `?open=` link (to the row), and the Retry targets. |
| W8 | UX-11, P2 | Delivery document removal was an inline confirm. Three clicks sent 3 DELETEs. | Alert Dialog with a guard, an in-dialog refusal Alert, and focus back to Remove (Cancel) or the Documents heading | Cancel keeps the file. Confirm sends one DELETE, and the API read-back shows 0 files. With an 800 ms read-back, focus lands on the Documents heading. |
| W9 | UX-11, P3 | Three submits sent 3 POSTs for Setup create (two refused, 409), Undo usage (two refused) and Record recovery (one row kept). | `saving` refs | One POST each (Setup and Undo in the spec; Recovery in `explore-after`) |

**Checked, not defects.**
- Arrow keys reach every Setup tab. The scripted probe in `explore.mjs` (section A) reports "not selected" on both builds and is unreliable; MCP and the W4 spec are authoritative.
- No warehouse page other than Setup overflowed at 320, 360 or 390.
- UX-09: the filters and forms already use Native Select, StatusBadge on Badge and CursorPager from Phase 2. Nothing new was needed.

**Unchanged.**
- Payloads, endpoints, query keys, cursor paging, URL filters, permissions and the scanner Enter guard.
- `components/ui`, dependencies and the lockfile.
- Business Center recoveries: `useRefs` stays disabled there, so `RefsError` never shows. Only the submit guard is shared.

**Changed files.**
- Warehouse pages: Stock, Setup, Deliveries, New delivery, New transfer, Usage, Tool declarations and the layout.
- `components/warehouse/adjust-dialog.tsx`, `delivery-sheet.tsx`, `list-parts.tsx`, `undo-usage.tsx`, `components/recoveries/record-recovery-dialog.tsx`
- `lib/warehouse.ts`, `lib/focus.ts`
- New `e2e/warehouse-ux.spec.ts` (17 tests). `e2e/deliveries.spec.ts` confirms removal in the dialog.
- `DESIGN-SYSTEM.md` §6, `WEB-UI.md` UI-4.

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| 10 warehouse and BC-recovery specs | `3bca288` | 50 passed in 2.6 min (`baseline-specs.log`) |
| `warehouse-ux` (RED) | `3bca288` source | 15 of 15 failed (`red-baseline.log`). W4 was rerun after a test race (arrow pressed before focus) was fixed, and failed at the defect: Tools right edge 352.9 > 320 (`red-baseline-w4.log`). |
| `warehouse-ux` | Working tree before `24f4ec5` | 15 passed in 1.2 min (`green2.log`). A first run failed only on an ambiguous test locator, which was fixed (`green1.log`). |
| `warehouse-ux`, `stock`, `setup`, `serials`, `deliveries`, `transfers`, `movements`, `usage`, `recoveries`, `tool-declarations`, `business-center-recoveries`, `phone`, `job-order-materials`, `job-order-records`, `component-compliance` | Working tree before `24f4ec5` | 94 passed and 1 failed: the `deliveries` removal step still clicked the old inline confirm. The spec was updated to the dialog and 6 of 6 then passed (`green3.log`, `green4-deliveries.log`). |
| Mutation: the Adjust, delivery and transfer guards disabled | `24f4ec5` minus the guards | W1–W3 failed with 3 requests each. Restored (`mutation.log`). |
| `pnpm lint && pnpm typecheck && pnpm test` | `24f4ec5` | Exit 0. 8 shared and 61 API unit tests. |
| `pnpm test:e2e` on `nexus_test_phase04e_api` | `24f4ec5` | 237 passed across 12 files in 3 min 41 s |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `24f4ec5` | Exit 0 |
| Review regressions (RED) | `24f4ec5` | 7 of 7 failed at their focus assertions (`red-review.log`) |
| `warehouse-ux` (17) and 12 related specs | `3c5a4ae` | 83 passed in 3.7 min (`green5.log`) |
| `warehouse-ux`, `recoveries`, `business-center-recoveries`, `deliveries`, `stock`, `usage` | `c06b8b2` | 47 passed in 2.4 min (`green6.log`) |
| `pnpm lint && pnpm typecheck && pnpm test`; CI-equivalent build | `c06b8b2` | Exit 0 and exit 0 (`gates3.log`, `build3.log`) |
| API E2E | `c06b8b2` | Not rerun: no API or shared source changed after `24f4ec5` |
| Full local browser suite | — | Not run because of host memory (as in 4C/4D). The hosted `check` job runs it. |
| Hosted `check` and seven Compose rehearsals | PR head `489b2f6` | All eight passed. Full browser suite 220 of 220 ([run 49241937271](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49241937271)). |
| `main` push check | `281bf98` | Passed: 219 passed and 1 flaky (passed on retry), 237 API E2E and 69 unit tests ([run 49244091417](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49244091417)) |

## 6. Interactive browser and visual evidence

**Interactive (Playwright MCP):**
- **Baseline, Admin at 320.** Materials → ArrowRight ×4 selected Tools, but it was off-screen (right edge 353). The page scrolled sideways.
- **`24f4ec5`, Inventory Staff at 320.** The same keys left Tools focused and selected at x 250–299. Its focus ring was unclipped, and document overflow was 0.
- **`24f4ec5`, 390.** Stock: Enter on ONU-HG8145 opened the sheet. After Escape, focus was on the ONU-HG8145 button.

**Scripted matrix (`explore.mjs before|after`):**
- **Reflow.** 10 routes at 320, 360 and 390: only Setup overflowed at 320 before (36 px), and nothing overflowed after.
- **Focus.** Before: every panel closed to `BODY`. After: focus went to the row button, and the desktop asides opened at their heading (`H2 ONU-HG8145`, `H2 REP-…`, `H2 Teo Ramos`).
- **Triple submits, before → after:**

  | Action | Before | After |
  | --- | --- | --- |
  | Adjust | 3 POSTs, +3 | 1 POST, +1 |
  | Delivery | 3 deliveries | 1 delivery |
  | Transfer | 3 transfers | 1 transfer |
  | Setup unit | 3 POSTs | 1 POST |
  | Undo usage | 3 POSTs | 1 POST |
  | Recovery | 3 POSTs | 1 POST |
  | Document Remove | 3 DELETEs | 1 DELETE |

- **Read failures.** Before: 0 alerts and 0 Retry on 7 of 8 probes (the Stock panel had a message but no Retry). After: every probe showed an alert with Retry.
- **Screenshots.** Every cited screenshot was opened and inspected:
  - the New delivery failure banner;
  - the Stock panel Retry;
  - the removal dialog;
  - Setup at 390 and 320;
  - Stock at 1440 Dark, which matches the baseline.

**Axe 4.14.1** (WCAG 2.0/2.1/2.2 A/AA and best practice): 21 scans per build, at 1440 Dark and 390 Light on all 10 routes, plus the removal dialog. Before and after are identical:
- `region` on shell elements at 1440 Dark: the sidebar credit and a header element, outside landmarks.
- `scrollable-region-focusable` on the Serials and Recoveries table container at 390.
- Zero on the removal confirm in both builds.

No new violations. Both pre-existing findings are recorded in §9.

**Console and network.** Only expected responses appeared:
- the anonymous `/auth/refresh` 401;
- the controlled 503s;
- before the fix, the 409s from the duplicate unit POSTs.

There were no page exceptions.

**Not tested.**
- Screen readers, real touch devices, Firefox and Safari.
- Tablet widths for these screens.
- Zoom beyond 320 CSS px reflow.

## 7. Independent review

A fresh general-purpose agent (Opus) was dispatched with the plan, the requirements, the range `3bca288..24f4ec5` and the disposable environment. It received none of the implementer's conclusions.
- **First pass.** It read the diff, ran `warehouse-ux` (15 passed) plus the `business-center-recoveries` and `deliveries` specs (10 passed), and five scratch focus probes outside the repo. Verdict: **with fixes**. There were no critical findings, and the submit guards and BC isolation were confirmed.
- **Follow-up on `3c5a4ae`.** It reran `warehouse-ux` (17 passed) and the `recoveries`, `business-center-recoveries` and `deliveries` specs (16 passed), plus typecheck and lint. Verdict: **ready to merge: yes**. Its three new minors were fixed in `c06b8b2`.

| Finding | Severity | Resolution |
| --- | --- | --- |
| Focus fell on the removed file's stale button, then `BODY`, with a slow read-back | Important | The dialog closes after the list refreshes. W8 delays the GET by 800 ms and asserts the Documents heading. |
| A sheet opened by `?open=` (including after New delivery) closed to `BODY` | Important | Fallback to the last-opened row, then the filter. `preventDefault` runs only when focus moved. New test. |
| A row that left the list (search, page change) closed to `BODY` | Important | Fallbacks: Stock and Usage search, Tool declarations filter. New test. |
| A successful Retry dropped focus to `BODY` | Important | `focusAfter` targets a stable control (tab, field, heading, filter). Asserted in the W5 and W6 tests. |
| Record recovery could save while the lists errored. Adjust blocked only at the button. | Minor | Both now refuse in `valid` and in `submit` |
| The alert title named the wrong lists. The layout fetched lists for denied roles. | Minor | Generic title. `useRefs(can(me, "WAREHOUSE", "R"))`. |
| A W8 assertion passed while the Sheet was hidden. The W5 tests missed the re-enable check. | Minor | W8 waits for the dialog to close. W5 asserts the button is enabled again. |
| Retry focus target not focusable (Recovery, Adjust confirm step). The opener was never cleared. | Minor (follow-up) | Location select, confirm text, and a single-use opener (`c06b8b2`) |
| Retry busy state, Setup scroll cue, a New delivery disabled assertion | Minor | Declined with reasons the reviewer accepted: Retry unmounts on success, the tab bar uses the same pattern, and Save is already disabled by the missing location |

The reviewer declined to judge the axe candidates, the shell `region` finding, the number-error `aria-describedby` and hosted CI, all recorded in §9.

## 8. Governance and delivery

- **Docs.**
  - [Progress report](../../PROGRESS-REPORT.md)
  - [Design system §6](../../../design/DESIGN-SYSTEM.md#6-components): read failure, data table row focus and confirm dialog.
  - [Web UI plan](../../WEB-UI.md#ui-4-warehouse-phase-4)
  - [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04e-warehouse.md)
- **Provenance.** No primitive changed. Alert, Alert Dialog, Button and Tabs are used as generated.
- **Pull request and CI.** [PR #36](https://github.com/vitalminds-devops/nexus-app-live/pull/36). All eight jobs passed on the final head `489b2f6`. It was merged as `281bf98`, and the `main` push check passed.

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Axe `scrollable-region-focusable` on the Serials and Recoveries tables at 390: their rows have no focusable control, and the scroll container is inside the generated Table primitive | Candidate, P1 (WCAG 2.1.1), pre-existing, cross-module | Owner decision on a primitive-level or composition fix, or Phase 5 |
| Axe `region` on shell elements at 1440 Dark | Candidate, pre-existing shell | Phase 5 |
| Setup and Adjust number errors are not referenced by `aria-describedby` | Candidate, P3 | Phase 5 |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| Local Compose and the full local browser suite | Blocked locally (no Docker, low memory) | Covered by the hosted runs: 220 of 220 on the PR, and 219 plus 1 flaky on `main` |
| `job-orders-dispatch.spec.ts:381` flaky on the `main` push run (failed once, passed on retry) | Pre-existing area (4C), timing-sensitive test | Watch on later runs. Harden the test if it recurs. |

## 10. Recommendation

The owner-authorized merge of PR #36 records final approval, and every mandatory gate passed on the merged revision. The slice is VERIFIED. The table and shell axe candidates and the flaky 4C test (§9) carry forward to an owner decision or Phase 5. Slice 4F waits for the owner's instruction.
