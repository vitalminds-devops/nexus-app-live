# Nexus UI/UX Phase 04C job orders and dispatch verification

**Status** Merged on 14 December 2026, Asia/Manila.

- **Merge.** `nodexmon` merged [PR #32](https://github.com/vitalminds-devops/nexus-app-live/pull/32), final head `8e61148`, as squash merge `3a72501`.
  - The trees differ because the 04B closeout ([PR #31](https://github.com/vitalminds-devops/nexus-app-live/pull/31), `b511fc5`) merged into `main` first.
  - The merge commit's tree is the PR head plus #31's change, and nothing else. `git diff 8e61148 3a72501` and `git diff a1e537b b511fc5` make the same changes to the same three 04B docs files; only one context line differs, because the 04C section was added to the progress report.
- **PR gates.** All eight jobs passed on the final head ([run 49201387830](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49201387830)). The full Chromium suite passed 191 of 191.
- **Post-merge check.** The push check on `main` at `3a72501` passed ([run 49203585700](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49203585700)). The PR-only Compose matrix is skipped on push.
- **Cleanup.** The disposable PostgreSQL cluster, its secret, the evidence root and this session's Playwright MCP logs were removed after the merge. See the [coverage ledger](COVERAGE.md) and [acceptance checklist](ACCEPTANCE-CHECKLIST.md).

## 1. Identity and scope

- **Baseline.** `a1e537bf1fb02b039eb551a76e34b1a89a78d188`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04c-job-orders-dispatch`.
- **Code commits.**
  - `7d1a5f0`: implementation and the new spec.
  - `88c8e87`: independent-review fixes.
  - `fce6897`: the menu error label.
  - `a3f5319`: documentation, then the first hosted run.
  - `ab6753a`: fixes the three review minors that were first deferred (§7). This is the tested code head; later commits change only documentation.
- **Scope.** Slice 4C of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-06 and UX-09–11, and gap G11 applies.
  - The [4B handover](../phase-4b/VERIFICATION-REPORT.md#9-remaining-gaps) adds the New job order KYC count.
  - [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04c-job-orders-dispatch.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #30](https://github.com/vitalminds-devops/nexus-app-live/pull/30): head `874cbaa`, squash `a1e537b`. Both have tree `26165e4`.
- All eight PR #30 jobs passed ([run 49173540030](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49173540030)).
- The push check on `a1e537b` passed ([run 49179998382](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49179998382)).
- Phase 04B had no closeout, so [PR #31](https://github.com/vitalminds-devops/nexus-app-live/pull/31) (docs only) was opened first. All eight of its jobs passed ([run 49185169537](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49185169537)). It awaits the owner.

**Superpowers.** Superpowers 7.0.2 was installed.
- **Loaded through the Skill tool:**
  - `using-superpowers`, by the session hook;
  - `writing-plans`, before the slice plan;
  - `test-driven-development`, before RED;
  - `executing-plans`, with its ledger;
  - `requesting-code-review`, before the reviewer.
- **Advisor review.** One before any code. It flagged the missing G11 baseline, the shared consumers and the skill loading.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright 1.65.1 Chromium, axe-core 4.14.1 |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55532` (trust auth, loopback only). `nexus_test_phase04c` holds the browser data and `nexus_test_phase04c_api` the API E2E data. Identity was checked through the data directory, port and UTF8. Both databases were migrated with `prisma migrate deploy` (20 migrations). `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. |
| Fixtures | The repository seed with the dispatch fixture, plus `fixture.mjs` through the real API:<br>• 26 more for-dispatch visits, so the list has a second page<br>• three dispatches two days ahead, grouped Calapan, Calapan and Naujan<br>• a "Fiber ID" plan requiring ID front<br>Uploads are isolated in `apps/api/.e2e-uploads`. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Browser tooling | Playwright MCP, interactive, on production builds of `a1e537b` and `fce6897`. `explore.mjs` (scripted) gives the matched matrix. Every cited screenshot was opened and inspected. |
| Evidence root | `%TEMP%/nexus-uiux-phase04c-a1e537b/`:<br>• `before/`, `after/` and `after-2/` with `log.json`<br>• `logs/` and `scripts/`<br>Synthetic data only, no credentials. |

**Baseline suite on `a1e537b`.** `dispatch`, `new-job-order`, `job-order-records`, `job-order-materials`, `pipeline` and `roles` passed 34 of 34 in 4.5 min (`baseline-specs.log`). There were no pre-existing failures.

**G11 baseline.**
- `?status=FOR_DISPATCH` survived a reload.
- Next fetched the cursor page. The second page was empty because exactly 25 rows remained.
- A transition, its attempt and its history were read back through the API.
- Sales Agent's denied Dispatch is the Phase 3 regression in `shell-navigation`, which passed.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`a1e537b`, MCP) | Change | Acceptance (`job-orders-dispatch.spec`) |
| --- | --- | --- | --- | --- |
| D1 | UX-07, P1 (data) | With the technicians read failing, Edit crew offered no options. Save sent `leaderId: null, driverId: null`, and the read-back showed Crew Bravo lost its leader and driver. | Alert with Retry. Save is disabled until the technicians load. The selects remount once options exist. | The crew is unchanged after the failure. Retry restores the leader. |
| D2 | UX-07, P1 | A failed Crews read showed an empty table. | `LoadError` with Retry. "No crews yet" appears only on success. | Read failure and Retry |
| D3 | UX-07, P1 | A failed transitions read left the row menu showing only "Move to". | The message as a menu label, plus a Retry item. | Failure, Retry, then the moves |
| D4 | UX-07, P1 | A failed crews read left the dispatch dialog offering only "No crew yet", with no error. | Alert with Retry. Submit is disabled until the crews load. | Failure and pending, then recovery |
| D5 | UX-11 keyboard, P1 | Move up or down by keyboard sent focus to `BODY` (at 50, 300 and 1000 ms). | No `disabled` while saving (guarded in `move`). Focus follows the moved row, or goes to its other direction at the group edge. | Two Enter presses, focus checked after each |
| D6 | UX-01/11, P1 | Focus went to `BODY` after the Group dialog (Cancel, Save, Escape), Edit crew from its menu, and a move that took the row out of a filtered list. | `useReturnFocus` on the Group, Crew and Transition dialogs. Menu items use `useAfterMenuCloses`. Dialogs close after the lists refresh (a move waits at most 2 s). | Focus after each, including the sheet's "Move or hold" |
| D7 | UX-11, P2 | After a refused reorder, the board still showed a row the server had moved to the next day. | The day is refetched on error. | 400, then the row is gone |
| D8 | UX-11, P2 | Three `requestSubmit` calls sent three POSTs; the server committed one. The dialog could be dismissed while saving. After a refusal, focus left the modal. | `saving` ref. Cancel is disabled and dismissal ignored while saving. The refusal Alert is focused. | One POST, the dialog stays open, the refusal is focused, and history shows one transition |
| D9 | UX-11, P2 | Attachment Remove deleted at once. | Alert Dialog. Focus returns to Remove, or to Upload after removal. | Cancel keeps the file, Remove removes it, both read back |
| D10 | 4B handover, P2 | On a failed KYC read, New job order labelled submit "1 KYC file missing". | `kycMissing` is `null` (unknown) until the KYC read succeeds, and submit stays disabled. | No "missing" text, submit disabled |
| D11 | UX-09/11, P3 | The Crews actions header was unlabelled (axe `empty-table-header`). The For dispatch count was a hand-styled pill. | sr-only "Actions". Badge. | Axe, screenshots |

**Unchanged.**
- Transitions, payloads, permissions, query keys and API contracts.
- The board day stays local state.
- An open outcome form keeps its captured `expectedDispatchId`; `dispatch.spec` re-ran the 409 test.
- Crew deactivation (reversible) has no confirmation.

**Changed files.**
- `app/(app)/dispatch/page.tsx`
- `components/crews-panel.tsx`, `dispatch-board.tsx`, `job-order-queue.tsx`, `transition-dialog.tsx`, `job-order-records.tsx`, `new-job-order.tsx`
- New `e2e/job-orders-dispatch.spec.ts` (19 tests). `e2e/job-order-records.spec.ts` confirms the removal.
- `DESIGN-SYSTEM.md` §6 and §11, `WEB-UI.md` UI-3.

There are no dependency, lockfile, `components/ui` or provenance changes.

**Shared consumers.**
- `JobOrderActions` and `TransitionDialog` are used by Pipeline, the job order sheet (Today, Business Center, Warehouse usage, Customers) and `/job-orders`.
- Their specs passed (§5).

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| Six related specs | `a1e537b` | 34 passed in 4.5 min |
| `job-orders-dispatch` (RED, 11 tests) | `a1e537b` source | 11 of 11 failed at the defect assertion (`red-baseline-src.log`) |
| Same plus `dispatch`, `pipeline`, `new-job-order`, `job-order-records`, `job-order-materials` | `7d1a5f0` | 41 passed in 3.8 min (`green2.log`) |
| Mutation: crew Save guard and transition `saving` ref removed | `7d1a5f0` minus those lines | Both tests failed: Save enabled, and 3 POSTs instead of 1. Restored. (`mutation.log`) |
| Four review-driven tests (RED) | `7d1a5f0` | 3 failed. The menu Retry focus test passed (§7). (`red-review-7d1a5f0.log`) |
| `job-orders-dispatch` (15), `dispatch`, `pipeline`, `job-order-records`, `new-job-order` | `88c8e87` | 41 passed (`green3.log`) |
| `technician`, `phone`, `business-center`, `usage`, `sar`, `job-order-materials`, `roles`, `shell-navigation`, `component-compliance`, `recoveries` | `88c8e87` | 71 passed in 3.8 min (`consumers-88c8e87.log`) |
| `job-orders-dispatch`, `pipeline`, `dispatch` | `fce6897` | 30 passed in 3.2 min (`green4.log`) |
| `pnpm lint && pnpm typecheck && pnpm test` | `7d1a5f0`, `88c8e87`, `fce6897` | Exit 0 on each. 8 Shared and 61 API unit tests. API lint warnings are in unchanged files. |
| `pnpm test:e2e` on `nexus_test_phase04c_api` | `7d1a5f0` | 237 passed across 12 files in 260 s. Later commits change only web files. |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `88c8e87` | Exit 0 |
| Four follow-up tests (RED) | `a3f5319` | 3 failed: crew edit reset, reorder refusal focus, attachment refusal focus. The 409 retry test passed (the path already worked; it was untested). The crew test was re-checked RED after its waits were tightened. (`red-minors-a3f5319.log`, `m2-red-recheck.log`) |
| `job-orders-dispatch` (19), `dispatch`, `job-order-records`, `pipeline`, `new-job-order`, `job-order-materials`, `technician` | `ab6753a` | 52 passed in 4.4 min (`green-minors2.log`). Lint, typecheck and unit tests exit 0. |
| Hosted `check` (full suite) and seven Compose rehearsals | `a3f5319` | All eight jobs passed. Full browser suite 187 of 187 ([run 49194677671](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49194677671)). |
| `pnpm test:browser --retries=0` | `7d1a5f0` | **Incomplete.** 110 of 110 passed. Claude Code then stopped the run because the host ran low on memory (about 1.4 of 8 GB free). The next 17 tests failed with a crashed worker (`exit code 3221225794`) before running any steps, and the rest did not run. It was not restarted automatically. The hosted `check` job runs the full suite. |

## 6. Interactive browser and visual evidence

**Interactive (MCP).** Sessions on the baseline and final builds:
- **Before:** D1–D10 reproduced, with focus sampled after each action and API read-back.
- **After:**
  - Reorder focus moved to `Move VIS-…0030 down` after the row reached the top.
  - Group Escape returned to its button, and Crew Edit Escape to `Actions for Crew Bravo`.
  - The crew Save button was disabled on a failed read.
  - The menu showed "Controlled read failure | Retry".
  - The dispatch submit was disabled on a failed crews read.

**Visual matrix (`explore.mjs`).** Board (grouped day), Crews, the job-order list and the sheet. Viewports 1440 (Light and Dark), 390 (Light and Dark) and 320 (Light). 20 captures each before and after. Document overflow was 0 everywhere.
- Before and after match, except the count Badge, which is readable in both themes.
- Error states were captured before (`before/*-503-*`) and after (`after/*-503-*`, Light and Dark).

**Console and network.** Only expected responses appeared: anonymous `/auth/refresh` 401s, the controlled 503s, the expected 400 (reorder) and 409 (stale outcome, in the spec), and the deliberate held or hung requests. There were no page exceptions.

**Axe 4.14.1 (WCAG 2.0/2.1/2.2 A/AA and best practice).**
- **Pages:** board, crews and list at 1440 in both themes.
  - Before: `region`, plus `empty-table-header` on Crews.
  - After: `region` only. This is the shell rule, pre-existing.
- **States, both themes:**
  - Crews read failure: `region` only.
  - Edit crew with a failed read: zero.
  - Attachment confirmation: zero.
- **Open row menu:**
  - It reports `aria-hidden-focus`, `page-has-heading-one` and `region`.
  - A normal open menu on the same build reports the same set, so it is inherent to the Radix modal menu, not this change.
  - Recorded for Phase 5.

**Interaction timings.** Same host and fixture, production builds, single samples. They indicate no clear regression, not an improvement.

| Measurement | Before | After |
| --- | --- | --- |
| Board day load | 98–299 ms | 91–309 ms |
| List load, 390 and 320 | 101–113 ms | 154–192 ms |
| List load, 1440, first after sample | 172–193 ms | 459–837 ms |
| List load, 1440, second after sample | — | 254–294 ms |

The list change only adds a menu hook.

**Not tested.** No screen reader, real device, Firefox or Safari. Tablet widths were not captured for these pages.

## 7. Independent review

A fresh general-purpose agent (Opus) received:
- the plan, spec pointers, git range and ledger rulings;
- none of the implementer's conclusions.

Its first pass on `7d1a5f0` was static review plus web lint and typecheck. Verdict: "not ready", with two Important and seven Minor findings.

| Finding | Severity | Resolution |
| --- | --- | --- |
| I1: move items open the dialog without `useAfterMenuCloses`. Focus can land on the first row, not the opener. | Important | Fixed in `88c8e87`. RED on `7d1a5f0` (focus missed `Actions for <jo>`), then GREEN. The test also covers the sheet's "Move or hold". |
| I2: awaiting every invalidation kept the dialog locked after a committed POST while a refetch hung or retried. | Important | Fixed. The wait is capped at 2 s, with a `shortcut:` comment. RED (dialog stayed open with every list read hung), then GREEN. |
| M1: the pending crews read was not guarded, against the new docs. | Re-graded Important | Fixed (`!crews.data`). RED, then GREEN. |
| M3: menu Retry drops focus. | Minor | Not reproduced. The test passed on `7d1a5f0` because Radix keeps focus in the menu. Kept as a guard. |
| M5: the §11 wording was broader than the dialogs. | Minor | Wording narrowed. |
| M7: the progress report was missing. | Minor | Updated in this PR. |
| M2: the crew select key resets edits if a background refetch fails after a success. | Minor | First deferred, then fixed in `ab6753a`. The selects depend on having the list. RED, then GREEN. |
| M4: after a refused reorder, focus is not re-placed once the day reloads. | Minor | First deferred, then fixed in `ab6753a`. Focus is placed after the board settles. RED, then GREEN. |
| M6: the attachment confirmation does not focus its error, and allows a same-frame double click. | Minor | First deferred, then fixed in `ab6753a`. A `saving` ref and a focused refusal. RED, then GREEN. |

**Follow-up review (`88c8e87`).** The same reviewer, resumed, ran web lint and typecheck. It confirmed I1, I2, M1 and M5, and accepted M3 as not reproduced. Verdict: "ready to merge", with no Critical or Important findings.

The later `fce6897` (menu label contrast) was found in the final visual pass. It is covered by the D3 test (30 of 30 on `fce6897`).

**Deferred minors.** After the PR was submitted, the owner asked why issues remained. M2, M4 and M6, and the untested 409 retry, were then fixed or tested in `ab6753a` (§5). The 4B KYC removal has the same focus pattern as M6. It is outside this slice and is recorded for a later pass.

## 8. Governance and delivery

- **Docs.** [Progress report](../../PROGRESS-REPORT.md) · [Design system](../../../design/DESIGN-SYSTEM.md) (§6 read failure and confirm dialog, §11 accessibility) · [Web UI plan](../../WEB-UI.md#ui-3-dispatch-and-field-phase-3--cutover-a) · [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04c-job-orders-dispatch.md)
- **Provenance.** No primitive changed.
- **Pull request and CI.** [PR #32](https://github.com/vitalminds-devops/nexus-app-live/pull/32). On the final head `8e61148`, the standard `check` job (10m58s, full browser suite 191 of 191) and all seven Compose rehearsals passed ([run 49201387830](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49201387830)). The results were [posted on the PR](https://github.com/vitalminds-devops/nexus-app-live/pull/32#issuecomment-7686171015). The first submitted head `a3f5319` had also passed all eight jobs (187 of 187, [run 49194677671](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49194677671)). After the merge, the `main` push check on `3a72501` passed ([run 49203585700](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49203585700)).

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Full local browser suite stopped by host memory pressure after 110 passing tests | Covered by the hosted runs | The hosted `check` job ran the full suite on both PR heads (187 and 191 passed) |
| Open Radix menu axe set (`aria-hidden-focus`, `page-has-heading-one`, `region`) | Pre-existing | Phase 5 |
| Classic Windows scrollbars may show arrows on the Dispatch and Pipeline tab strip (seen in headed MCP only) | Candidate, P3 | Phase 5 responsive pass |
| Board day in the URL | Not in scope (new behavior) | Owner decision if wanted |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| Local Compose | Blocked locally (no Docker) | Hosted Compose rehearsals |

## 10. Recommendation

The owner-authorized merge of PR #32 records final approval, and every mandatory gate passed on the merged revision. The recorded gaps carry forward to Phase 5 or an owner decision. Slice 4D waits for the owner's instruction.
