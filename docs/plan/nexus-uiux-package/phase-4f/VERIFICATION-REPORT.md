# Nexus UI/UX Phase 04F business center and outages verification

**Status: Merged on 15 December 2026, Asia/Manila. VERIFIED.** The owner-authorized merge records final approval.
- The approved 4F findings (UX-07 and UX-11; UX-09 and UX-10 checked) were reproduced on the baseline and fixed. Baseline defects B1–B5 are in §3.
- The independent review and its follow-up are complete (§7).
- Every mandatory gate passed on the merged revision.
- The open candidates in §9 are outside this slice.

Closeout:
- **Merge.** `nodexmon` merged [PR #38](https://github.com/vitalminds-devops/nexus-app-live/pull/38), final head `1ef02c6`, as squash merge `e03aaf1`. Both have tree `16055ea`, so the merged content equals the tested head.
- **PR gates.** All eight jobs passed on the final head ([run 49446654960](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49446654960)):
  - the `check` job (13m54s), with 228 of 228 browser tests and no flaky test, 237 API E2E tests and 69 unit tests;
  - all seven Compose rehearsals.
  - The earlier head `625ae3e` had one flaky B2 run. Its test race was fixed in `a09c190` (§5).
- **Post-merge check.** The push check on `main` at `e03aaf1` passed ([run 49457017788](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49457017788)): 228 of 228 browser tests with no flaky test, 237 API E2E tests and 69 unit tests. The PR-only Compose matrix is skipped on push.
- **Cleanup.** After the merge, the evidence root and this session's Playwright MCP files were removed. The evidence root held the disposable PostgreSQL cluster's data (port 55544, already stopped). Nothing listens on 55544, 3100 or 3101, and the shared server on 5432 was not touched.

## 1. Identity and scope

- **Date.** 15 December 2026, Asia/Manila.
- **Baseline.** `3b4b5d0`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04f-business-center`.
- **Tested code.**
  - `a1ff36b`: the regression spec and the slice plan.
  - `65a6218`: the fixes.
  - `395d9f5`: the review fixes (§7). This is the final application code.
  - `a09c190`: a test-only fix for the B2 race found on the first hosted run (§5). Later commits change documentation only.
- **Scope.** Slice 4F of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-07 and UX-09–11 "where corresponding call sites are validated". Gap G13 applies.
  - [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04f-business-center.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #36](https://github.com/vitalminds-devops/nexus-app-live/pull/36) (squash `281bf98`) and of its closeout [PR #37](https://github.com/vitalminds-devops/nexus-app-live/pull/37) (squash `3b4b5d0`).
- All eight PR #37 jobs passed ([run 49246615096](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49246615096)).
- The push check on `3b4b5d0` passed ([run 49246681000](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49246681000)).
- The 4E report, checklist and progress entry already record the merge and the post-merge check, so no closeout PR was needed.

**Superpowers.** Superpowers 7.1.0.
- **Loaded through the Skill tool:**
  - `using-superpowers`, by the session hook;
  - `writing-plans`, before the slice plan;
  - `test-driven-development`, before RED;
  - `requesting-code-review`, before the reviewer.
- **Not loaded:** `brainstorming`. No owner or business decision was needed: every change applies an approved finding with existing patterns.
- **Advisor review.** One before any code and one after the baseline. It flagged:
  - Collections and Reporting as consumers of the shared components;
  - focus returning before the list refresh removed the saved row;
  - Retry focus targets;
  - probe gaps: BC Record recovery, the JO sheet, the long dialogs at 320, and closing while saving.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright Chromium, axe-core 4.14.1 (installed in the evidence folder, not the repo) |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55544` (trust auth, loopback only).<br>• `nexus_test_phase04f`: browser data.<br>• `nexus_test_phase04f_api`: API E2E data.<br>Both were migrated with `prisma migrate deploy` (20 migrations). `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. The shared server on 5432 was not touched. The host restarted once during the run; the cluster recovered cleanly and the affected spec run was repeated in full. |
| Fixtures | The repository warehouse demo seed, plus the `business-center.spec` log options, one open outage and one communication log. Synthetic data only. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Memory | About 1.3 GB free. Local runs were kept to targeted specs, and the hosted `check` job runs the full suite. |
| Evidence root | `%TEMP%/nexus-uiux-phase04f-3b4b5d0/`:<br>• `before/` and `after/`, each with `log-*.json` and screenshots<br>• `logs/`<br>• `scripts/` (`explore.spec.ts`, `explore.config.ts`, `serve.sh`, `env.sh`)<br>• `review/` (the reviewer's probes)<br>MCP files are in the git-ignored `.playwright-mcp/`. |

**Baseline suite on `3b4b5d0`.** 21 of 21 passed in 2.6 min (`baseline-specs.log`) across `business-center`, `business-center-recoveries`, `recoveries` and `foundation-recovery`. There were no pre-existing failures.

**G13 baseline.** `explore.spec.ts before` and Playwright MCP covered:
- reflow on all 7 routes at 320, 360 and 390;
- triple submits with API read-back on all seven forms;
- controlled 503s on the option reads and four list reads;
- focus after closing every dialog at 1440 and 390;
- BC Record recovery focus and its locations read, the JO sheet from a log link, closing while saving, and the longest dialogs at 320;
- matched screenshots and axe at 1440 Light and Dark and at 390 Light.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`3b4b5d0`) | Change | Acceptance (`business-center-ux.spec`) |
| --- | --- | --- | --- | --- |
| B1 | UX-11, P1 (data) | Three submits of a FOR_JO communication log created 3 logs **and 3 job orders**. Outbound, CX, inquiry and new outage created 3 rows each. Outage edit sent 3 PATCHes. Surveys sent 3 POSTs, and the server refused 2 (409). | `LogForm`: a `saving` ref set before `mutate` and cleared in `onSettled` | One POST, one log, one job order (API read-back). A refused save (400) is corrected and saved with exactly one more POST. |
| B2 | UX-07, P1 | A failed `/log-options` read: the communication-log dialog showed only the message (no Retry, no Save or Cancel). The CX dialog showed the message and an empty category picker, with no Retry. | `OptionsError`: `InlineError` with Retry, which first moves focus to its own dialog | Both dialogs show the alert with Retry. A Retry that fails again keeps the alert, with focus on the dialog. Retry recovers the choices, and CX Save stays disabled until then. |
| B3 | UX-11, P2 | Every `LogDialog` closed to `BODY` after Escape, Cancel or Save, at 1440 and 390. So did BC Record recovery. | `useReturnFocus(fallback)` on `LogDialog` and `RecordRecoveryDialog`. `LogForm` closes after its lists refresh. Fallbacks: the Status, Survey type and Outage status filters. | Escape and Cancel return to the opener. A resolved outage under "Open" (list read delayed 800 ms) returns to Outage status. A recorded survey returns to Survey type. |
| B4 | UX-11, P2 | A list Retry dropped focus to `BODY` | `LogTable` keeps a `tabIndex={-1}` list region and focuses it before refetching | Focus is in the list region after Retry |
| B5 | MASTER-SPEC §4 (no clipped dialogs), P2 | At 320 the dialog scrolled sideways by 38 px (FOR_JO) and 8 px (nine ratings), clipping Save. Cause: `fieldset` defaults to `min-inline-size: min-content`, and the dialog's grid column sizes to its children. | `min-w-0` on both fieldsets, and `*:min-w-0` on the `LogDialog` content (call-site class; the primitive is unchanged). With the fieldsets alone, 23 px remained. | Dialog `scrollWidth <= clientWidth` at 320 with both forms open |

**Checked, not defects.**
- Page reflow is 0 on all 7 routes at 320, 360 and 390. The Business Center tab strip already scrolls inside its own region.
- The JO sheet opened from a log's job-order link returns focus to the link (4C).
- BC Record recovery with a failed locations read already shows Retry and keeps submit disabled.
- UX-09: the filters and forms already use Native Select, StatusBadge and CursorPager from Phase 2.
- UX-10: no detail sheet on these screens. Alert Dialog is N/A: there is no destructive or irreversible action here.
- With options failed, the communication-log dialog offers the dialog's X button as its exit (reviewer minor M7). No Cancel was added.

**Unchanged.**
- Payloads, endpoints, query keys, cursor paging, permissions, FOR_JO forcing, `useCanWriteLogs`, the outage writer roles and the `refresh` invalidations.
- `components/ui`, dependencies and the lockfile.

**Shared consumers.** These screens are outside 4F and gain the same behavior. No 4G finding is claimed.
- Collections payments: `LogDialog` and `LogForm`.
- Collections reconciliation's evidence removal: `LogDialog`.
- IBAS: `LogTable`.
- Reporting activation targets: `LogForm`, whose dialog now waits for the `dashboards` refresh before closing.
- Warehouse recoveries: `RecordRecoveryDialog`.

**Changed files.**
- `components/business-center/common.tsx` (`LogForm`, `LogDialog`, `LogTable`, new `OptionsError`)
- Communication logs, CX, Surveys and Outages pages
- `components/recoveries/record-recovery-dialog.tsx`
- New `e2e/business-center-ux.spec.ts` (8 tests)
- `DESIGN-SYSTEM.md` §6 (Read failure, new Form submit row) and `WEB-UI.md` UI-5

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| 4 BC and recovery specs | `3b4b5d0` | 21 passed in 2.6 min (`baseline-specs.log`) |
| `business-center-ux` (RED) | `3b4b5d0` source | 7 of 7 failed at their defect assertions (`red-baseline.log`). A first run in serial mode stopped after B1, so serial mode was dropped (the tests are independent). |
| `business-center-ux` and 5 related specs | Working tree before `65a6218` | 28 passed and B5 failed at 23 px. `*:min-w-0` was added, and B5 then passed (`green1.log`, `green2-b5.log`). |
| Mutation: the `LogForm` guard removed | `65a6218` minus the guard | Both B1 tests failed with 3 requests. Restored (`mutation.log`). |
| `business-center-ux`, `business-center`, `business-center-recoveries`, `recoveries`, `collections`, `foundation-recovery`, `warehouse-ux`, `component-compliance` | `65a6218` | 55 passed in 3.6 min (`green3.log`) |
| `pnpm lint && pnpm typecheck && pnpm test` | `65a6218` | Exit 0. 8 shared and 61 API unit tests (`gates.log`). |
| `pnpm test:e2e` on `nexus_test_phase04f_api` | `65a6218` | 237 passed across 12 files in 3 min 28 s (`api-e2e.log`) |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `65a6218` | Exit 0 (`build.log`) |
| Review regression (RED) | `65a6218` | The dismissed-while-saving test failed: the next dialog closed (`red-review.log`) |
| The 8 specs above plus `reporting` | `395d9f5` source | 60 passed in 4.9 min (`green4.log`) |
| `pnpm lint && pnpm typecheck && pnpm test`; CI-equivalent build | `395d9f5` | Exit 0 and exit 0 (`gates2.log`, `build2.log`) |
| API E2E | `395d9f5` | Not rerun: no API or shared source changed after `65a6218` |
| Full local browser suite | — | Not run because of host memory (as in 4C–4E). The hosted `check` job runs it. |
| Hosted `check` and seven Compose rehearsals | PR head `625ae3e` | All eight passed ([run 49443907126](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49443907126)). 8 shared and 61 API unit tests, 237 API E2E. The browser suite reported 227 passed and **1 flaky**: the new B2 test failed once and passed on its CI retry. |
| B2 root cause | — | A test race, not a product defect. The query retries a 5xx twice (`src/lib/query.tsx:16`), so one Retry is three reads over about 3 s of backoff, with the alert visible throughout. The test removed the 503 route while those retries were running. One succeeded, so the Retry button vanished and the next click timed out. |
| `business-center-ux -g B2 --repeat-each=5`, then the whole spec | `a09c190` | B2 now waits until the three failed reads have been served before asserting and unrouting. 5 of 5, then 8 of 8 passed (`b2-stress.log`, `green5.log`). |
| Hosted `check` and seven Compose rehearsals | Final PR head `1ef02c6` | All eight passed. Full browser suite 228 of 228, no flaky test ([run 49446654960](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49446654960)). |
| `main` push check | `e03aaf1` | Passed: 228 of 228 browser tests, 237 API E2E and 69 unit tests ([run 49457017788](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49457017788)) |

## 6. Interactive browser and visual evidence

**Interactive (Playwright MCP):**
- **Baseline, BC Officer at 390.** Edit outage by Enter, then Escape: focus went to `BODY`, and the next Tab restarted at "Open menu". BC Record recovery also closed to `BODY`. The JO sheet returned focus to its link. A save, then Escape while the POST was pending: the dialog closed, with one POST.
- **Baseline at 320.** The FOR_JO and nine-rating dialogs scrolled sideways (38 and 8 px). Every input, the fieldset and the footer sat beyond the content edge.
- **`65a6218`, BC Officer at 390.** Escape returned focus to Edit outage and to Record recovery. Enter ×3 on the FOR_JO Save gave 1 POST and 1 row, and focus returned to "New communication log".
- **Console.** Only the anonymous `/auth/refresh` 401s and the controlled 503s. No page exceptions.

**Scripted matrix (`explore.spec.ts before|after`):**

| Probe | Before | After |
| --- | --- | --- |
| FOR_JO log, three submits | 3 POSTs, 3 logs, 3 job orders | 1, 1, 1 |
| Outbound, CX, inquiry, new outage | 3 rows each | 1 each |
| Survey | 3 POSTs (201, 409, 409) | 1 POST (201) |
| Outage edit | 3 PATCHes | 1 |
| Option read failure (log, CX) | alert, no Retry | alert with Retry |
| List Retry focus (4 lists) | `BODY` | the list region |
| Dialog close focus (22 probes at 1440 and 390) | `BODY` | the opener, or Outage status for a resolved row |
| Page reflow (7 routes × 3 widths) | 0 | 0 |

**Screenshots.** Every cited screenshot was opened and inspected: the option-failure dialogs before and after, Communication logs at 390, Outages at 1440 Dark (matches the baseline), the FOR_JO dialog at 320, and the MCP FOR_JO replay.

**Axe 4.14.1** (WCAG 2.0/2.1/2.2 A/AA and best practice): 24 scans per build (7 routes and the outage dialog at 1440 Light, 1440 Dark and 390 Light). On the matched fixture, before and after are identical:
- `region` ×3 on shell elements at 1440, in both themes;
- `scrollable-region-focusable` on the Outbound, Surveys, CX and Recoveries tables at 390;
- zero on the outage dialog.

The full after run, which also creates an inquiry, adds `scrollable-region-focusable` on the populated Inquiries table at 390. This is a data difference, not a code one: the rule depends on the table having enough rows to scroll. It is the same pre-existing candidate (4E §9).

**Not tested.**
- Screen readers, real touch devices, Firefox and Safari.
- Tablet widths for these screens.
- Zoom beyond 320 CSS px reflow.

## 7. Independent review

A fresh general-purpose agent (Opus) was dispatched with the requirements, the plan, the range `3b4b5d0..65a6218` and the disposable environment. It received none of the implementer's conclusions.
- **First pass.** It read the diff, ran `business-center-ux`, `business-center`, `business-center-recoveries`, `recoveries` and `collections` (24 passed), and five scratch probes outside the repo (5 passed). Verdict: **with fixes**. No Critical or Important findings. It confirmed the guard in every path, the scope constraints, and the safety of the shared consumers. It also found Reporting activation targets as a consumer the implementer had not listed.
- **Follow-up on `395d9f5`.** It reran `business-center-ux`, `business-center`, `business-center-recoveries`, `collections` and `reporting` (23 passed) and its five probes (5 passed; the M1 probe now keeps the next dialog open), plus typecheck and lint. Verdict: **ready to merge: yes**. No new findings.

| Finding | Severity | Resolution |
| --- | --- | --- |
| M1: a save that finished after its dialog was dismissed closed the next dialog and lost its draft (longer window now that the refresh is awaited) | Minor | `LogForm` calls `close` only while mounted. New regression test, RED first. |
| M2: the dialog shows "Saving…" while a list refetch hangs | Minor | The toast shows before the refresh. The wait is documented (WEB-UI UI-5, DESIGN-SYSTEM §6). |
| M3: the B2 focus assertion passed without `focusAfter` | Minor | B2 now covers a Retry that fails again |
| M4: `OptionsError` found the first dialog in the document | Minor | It finds its own dialog through a wrapper ref |
| M5: `*:min-w-0` was not in the plan | Minor | Kept: with the fieldsets alone, 23 px remained. Stated here and in the PR. |
| M6: clicking a table focuses the list region | Minor | Accepted: no Tab stop and no outline, as in `job-order-queue` |
| M7: no Cancel when options fail | Minor | The dialog's X is the exit (§3) |

The reviewer declined to judge the Collections evidence removal's generic dialog and the Collections option errors (4G), URL filters, the Super Administrator tenant column, the axe candidates, screen-reader announcements and the hosted CI. All are recorded in §9.

## 8. Governance and delivery

- **Docs.**
  - [Progress report](../../PROGRESS-REPORT.md)
  - [Design system §6](../../../design/DESIGN-SYSTEM.md#6-components): Read failure, and a new Form submit row.
  - [Web UI plan](../../WEB-UI.md#ui-5-business-center-phase-5)
  - [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04f-business-center.md)
- **Provenance.** No primitive changed. Alert, Button, Dialog and Table are used as generated.
- **Pull request and CI.** [PR #38](https://github.com/vitalminds-devops/nexus-app-live/pull/38). On head `625ae3e` all eight jobs passed, with the B2 flake recorded in §5. All eight passed again on the final head `1ef02c6` with no flaky test. It was merged as `e03aaf1`, and the `main` push check passed.

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Axe `scrollable-region-focusable` on button-less tables at 390 (Outbound history, Surveys, CX, Inquiries, Recoveries) | Candidate, P1 (WCAG 2.1.1), pre-existing, cross-module (4E §9) | Owner decision on a primitive-level or composition fix, or Phase 5 |
| Axe `region` on shell elements at 1440 | Candidate, pre-existing shell | Phase 5 |
| A dialog can be dismissed while its save is pending (one request; the toast confirms it) | Candidate, P3 | Phase 5, or a later slice if the owner wants it blocked |
| Communication-log and outage filters are local state, not URL state | Candidate, behavior change | Owner decision |
| A Super Administrator's outage list shows the raw tenant ID | Candidate, P3. The API returns no tenant name. | Owner decision (API change) |
| Collections evidence removal uses a generic dialog; Collections option errors have no Retry | 4G scope | Slice 4G |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| Local Compose and the full local browser suite | Blocked locally (no Docker, low memory) | Covered by the hosted runs: 228 of 228 on the final PR head and on `main` |

## 10. Recommendation

The owner-authorized merge of PR #38 records final approval, and every mandatory gate passed on the merged revision. The slice is VERIFIED. The table and shell axe candidates and the other candidates in §9 carry forward to an owner decision, Phase 5 or slice 4G. Slice 4G waits for the owner's instruction.
