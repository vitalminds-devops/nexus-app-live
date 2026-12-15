# Nexus UI/UX Phase 04G collections, dashboard and reporting verification

**Status: Merged on 15 December 2026, Asia/Manila. VERIFIED.** The owner-authorized merge records final approval.
- The 4G findings were reproduced on the baseline and fixed. They are UX-07 and UX-11, plus a WCAG 2.5.3 label, with UX-03, UX-08 and UX-09 checked. §3 lists them as C1–C6.
- The independent review found no critical issues. Its two important findings were fixed, and its follow-up rated the slice ready to merge (§7).
- Every mandatory gate passed on the merged revision.
- The open candidates in §9 are outside this slice.

Closeout:
- **Merge.** `nodexmon` merged [PR #40](https://github.com/vitalminds-devops/nexus-app-live/pull/40), final head `35404a8`, as squash merge `6dbf2a1` at 06:40 UTC. Both have tree `e7dcfd4`, so the merged content equals the tested head.
- **PR gates.** All eight jobs passed on the final head ([run 49477248312](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49477248312)):
  - the `check` job (12m56s), with 236 of 236 browser tests and no flaky test, 237 API E2E tests and 69 unit tests;
  - all seven Compose rehearsals.
  - The superseded head `5fe7b08` also passed all eight jobs (run 49475845291).
- **Post-merge check.** The push check on `main` at `6dbf2a1` passed ([run 49481184745](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49481184745)): 236 of 236 browser tests with no flaky test, 237 API E2E tests and 69 unit tests. The PR-only Compose matrix is skipped on push.
- **Cleanup.** After the merge, the disposable PostgreSQL cluster (port 55547) was stopped. The evidence root, which held its data, and this session's Playwright MCP files were removed. Nothing listens on 55547, 3100 or 3101, and the shared server on 5432 was not touched.

## 1. Identity and scope

- **Date.** 15 December 2026, Asia/Manila.
- **Baseline.** `029996a`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04g-collections-reporting`.
- **Tested code.**
  - `d313edc`: the regression spec and the slice plan.
  - `69d0b87`: the fixes.
  - `33eba04`: the review fixes (§7).
  - `82c4955`: focus kept on the page when a collection-day request is refused (advisor follow-up, §7). This is the final application code. Later commits change documentation only.
- **Scope.** Slice 4G of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-03 and UX-08–11, and gap G14 applies.
  - This PR covers Collections, Dashboard, Reports and Activation targets in one PR. No split was needed: every change is web-only and small.
  - [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04g-collections-reporting.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #38](https://github.com/vitalminds-devops/nexus-app-live/pull/38) (squash `e03aaf1`) and of its closeout [PR #39](https://github.com/vitalminds-devops/nexus-app-live/pull/39) (squash `029996a`).
- All eight PR #39 jobs passed ([run 49458820236](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49458820236)).
- The push check on `029996a` passed ([run 49462889846](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49462889846)). The PR-only Compose matrix is skipped on push.
- The 4F report, checklist and progress entry already record the merge and the post-merge check, so no closeout PR was needed.

**Superpowers.** Superpowers 7.1.0.
- **Loaded through the Skill tool:**
  - `using-superpowers`, by the session hook;
  - `writing-plans`, before the slice plan;
  - `test-driven-development`, before RED;
  - `requesting-code-review`, before the reviewer;
  - `verification-before-completion`, before the final evidence claims.
- **Not loaded:** `brainstorming`. No owner or business decision was needed. Every change applies an approved finding or DESIGN-SYSTEM §6, using existing patterns.
- **Advisor review before any code.** It found a probe bug before the baseline ran: `page.unroute` with a new predicate removed nothing, so Retry would have kept failing. It flagged a module-resolution risk for the probe script, which a `--list` run ruled out. It also flagged DESIGN-SYSTEM §6 as the authority for confirming Approve, the shared `LoadError` consumers, and the Super Admin and role probes.
- **Advisor review after the PR opened.** It found that a refused Verify, Reopen or Attach still left focus on `BODY` (fixed in `82c4955`), and that the evidence lacked revision labels (fixed in these records).

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright Chromium, axe-core 4.14.1 (installed in the evidence folder, not the repo) |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55547` (trust auth, loopback only).<br>• `nexus_test_phase04g`: browser data.<br>• `nexus_test_phase04g_api`: API E2E data.<br>Both were migrated with `prisma migrate deploy`. `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. The shared server on 5432 was not touched. The host rebooted once, during the first RED run. The cluster was restarted and that run was repeated in full. |
| Fixtures | The repository warehouse demo seed, plus the Cash, Check (bank required) and BDO payment options. Synthetic data only. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Memory | About 0.6–1.2 GB free. Local runs were kept to targeted specs, and the hosted `check` job runs the full suite. |
| Evidence root | `%TEMP%/nexus-uiux-phase04g-029996a/`:<br>• `before/` and `after/`, each with `log-explore.json` and screenshots<br>• `logs/`<br>• `scripts/` (`explore.spec.ts`, `explore.config.ts`, `serve.sh`, `env.sh`)<br>• `review/` (the reviewer's probes)<br>MCP files are in the git-ignored `.playwright-mcp/`. |

**Baseline suite on `029996a`.** 18 of 18 passed in 2.5 min across `collections`, `reporting`, `business-center-ux` and `foundation-recovery` (`baseline-specs.log`). There were no pre-existing failures.

**G14 baseline.** `explore.spec.ts before` and Playwright MCP covered:
- triple submits with API read-back on every Collections and Reports action;
- controlled 503s on nine reads, with focus after Retry;
- the confirmation role and focus for Approve and evidence removal;
- reflow on the 6 routes at 320, 360 and 390;
- matched screenshots and axe at 1440 Light and Dark and at 390 Light.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`029996a`) | Change | Acceptance (`collections-reporting-ux.spec`) |
| --- | --- | --- | --- | --- |
| C1 | UX-11, P1 (data) | Three submits or clicks gave:<br>• Attach evidence: 3 stored files<br>• IBAS import: 3 import records<br>• Generate Excel: 3 report jobs<br>• Save reconciliation: 3 PUTs<br>• Verify, Approve and Reopen: 3 POSTs each (one 200, two 409). Approve and Reopen then showed a false error after succeeding.<br>• Remove evidence: 204, 404, 404 | One `saving` ref around every collection-day request (`run`). Refs on the IBAS import and Generate Excel. Each is set before `mutate` and cleared in `onSettled`. | One request each, one file, one import and one job (API read-back). No alert after a successful sign-off. A mutation run with the guard removed sent 3 requests and failed the tests. |
| C2 | UX-11, P1 (DESIGN-SYSTEM §6 Confirm dialog) | Approve locked the day with no confirmation. Evidence removal used a generic `dialog`, and focus went to `BODY` after confirming. | Alert Dialogs for Approve ("Approve this collection day?") and Remove evidence. Focus returns to the opener, or the Sign-off heading or Evidence file field when the opener is gone. A refused confirmation closes after the day is re-read, and the page shows the server's message. | `alertdialog` role. Cancel sends nothing and returns focus to the opener. Confirming ×3 sends one request. Focus goes to the fallback. A concurrently approved day closes the dialog with "already approved" and sends no second request. |
| C3 | UX-07, P1 | A failed `/payments/options` read showed the message and no Retry | `OptionsError` (4F) in the payment dialog | Alert with Retry. Retry lists the payment types, and focus stays in the dialog. |
| C4 | UX-11, P2 | Focus went to `BODY` in these cases:<br>• Retry on Collection day, Dashboard, Report types, Report requests and Activation targets<br>• Verify and Reopen, once their button disappears<br>• Save reconciliation and Attach evidence (reviewer finding)<br>• a refused Verify, Reopen or Attach (advisor finding) | `LoadError({ focusAfter? })`, using Collection day, the dashboard tab panel and `tabIndex={-1}` regions in Reports and Targets. A pending-focus id is recorded before the request and consumed once it settles. If focus is on `BODY`, it moves to the Sign-off heading, Manual total or Evidence file. | Not `BODY` in any of these cases (**Spec** for Collection day, Dashboard, Verify, Approve, Save, Attach and a refused Attach; **Script** for the rest) |
| C5 | WCAG 2.5.3 (Level A), P1 | Axe `label-content-name-mismatch` ×3: Download buttons showed "Excel" but were named "Download {title}" | Named `Download {title} Excel` | Accessible name check, and the axe rule no longer reports |
| C6 | DESIGN-SYSTEM §6 Read failure, P2 | The target editor's Plan family picker said "No plan families available" while the plans read had failed. Retry and a disabled Save were already present. | "Plan families could not be loaded" | MCP replay |

**Checked, not defects.**
- Page reflow is 0 on all 6 routes at 320, 360 and 390.
- The New payment and New target dialogs return focus to their openers.
- The Payments and IBAS list Retry already kept focus (4F `LogTable`).
- UX-09: Native Select, StatusBadge and CursorPager are already used.
- UX-03 and UX-08: both themes render with tokens, and axe shows only the pre-existing shell and table candidates.

**Unchanged.**
- Payloads, endpoints, query keys and `tenantId` handling.
- `netPreview`, `money` and decimal strings, tenant days, report polling and download file names.
- Permission gates and the separate verifier and approver rule.
- `components/ui`, dependencies, the lockfile and the API.

**Shared consumers.** `LoadError` without `focusAfter` behaves as before for Warehouse, Business Center, Settings, Sales and Job orders. Its `onRetry` no longer receives the click event, and the reviewer checked that no consumer reads it.

**Changed files.**
- `components/warehouse/list-parts.tsx` (`LoadError`)
- The Collections payments, IBAS and reconciliation pages
- The Dashboard and Reports pages
- `components/reporting/activation-targets.tsx`
- A new spec, `e2e/collections-reporting-ux.spec.ts` (8 tests). `e2e/collections.spec.ts` now confirms Approve in the dialog.
- `DESIGN-SYSTEM.md` §6 (Read failure, Form submit, Confirm dialog) and `WEB-UI.md` UI-6 and UI-8

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| 4 related specs | `029996a` | 18 passed in 2.5 min (`baseline-specs.log`) |
| `collections-reporting-ux` (RED) | `029996a` source | 6 of 6 failed (`red-baseline.log`). The evidence-removal test first failed early: it attached a file while the save was still pending. The test now waits for the save, and it then failed at its confirmation assertion (`red-baseline-c2remove.log`). An earlier run was cut off by the host reboot (`red-baseline-interrupted.log`). |
| `collections-reporting-ux` | Working tree before `69d0b87` | 6 passed (`green1.log`) |
| The new spec, `collections`, `reporting`, `business-center-ux`, `foundation-recovery`, `warehouse-ux`, `component-compliance`, `recoveries` | `69d0b87` source | 60 passed in 4.6 min (`green2.log`) |
| Mutation: the reconciliation guard removed | `69d0b87` minus the guard | C1 and evidence-removal failed with 3 requests. Restored (`mutation.log`). |
| `pnpm lint && pnpm typecheck && pnpm test` | `69d0b87` | Exit 0. 8 shared and 61 API unit tests (`gates.log`). |
| `pnpm test:e2e` on `nexus_test_phase04g_api` | `69d0b87` | 237 passed across 12 files in 3 min 44 s (`api-e2e.log`) |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `69d0b87` | Exit 0 (`build.log`) |
| Review regressions (RED) | `69d0b87` | The refused-approval test and the Save focus assertion failed (`red-review.log`) |
| The new spec, `collections`, `reporting` | `33eba04` source | 12 passed and Save focus failed: the remount ran before the request's own callback (`green3.log`). The focus target is now recorded before saving. Then the new spec and `collections` gave 8 passed (`green4.log`). |
| `pnpm lint && pnpm typecheck && pnpm test` | `33eba04` | Exit 0. 8 shared and 61 API unit tests (`gates2.log`). |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `33eba04` | Exit 0 (`build2.log`) |
| Refused-upload focus test (RED) | `33eba04` | Failed at the focus assertion (`red-refused.log`) |
| The new spec and `collections` | `82c4955` source | 9 passed in 1.5 min (`green5.log`) |
| `pnpm lint && pnpm typecheck && pnpm test`; CI-equivalent build | `82c4955` | Exit 0 and exit 0. 8 shared and 61 API unit tests (`gates3.log`, `build3.log`). |
| API E2E | `33eba04`, `82c4955` | Not rerun: no API or shared source changed after `69d0b87` |
| Full local browser suite | — | Not run because of host memory (as in 4C–4F). The hosted `check` job runs it. |
| Hosted `check` and seven Compose rehearsals | Final PR head `35404a8` | All eight passed. Browser suite 236 of 236, no flaky test; 237 API E2E; 69 unit ([run 49477248312](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49477248312)). |
| `main` push check | `6dbf2a1` | Passed: 236 of 236 browser tests, 237 API E2E and 69 unit tests ([run 49481184745](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49481184745)) |

## 6. Interactive browser and visual evidence

**Revisions.** The scripted after-matrix, axe scans, screenshots and MCP replays below ran on `69d0b87`. The `33eba04` and `82c4955` changes affect only the reconciliation page's refused-request and focus paths. They are covered by the spec on `82c4955` (9 of 9 with `collections`) and the reviewer's probes on `33eba04` (6 of 6). After a refused confirmation, the page shows the server's message in the existing page-level alert, the same one the baseline used for these errors. No screenshot of that state was inspected.

**Interactive (Playwright MCP):**
- **Baseline, Admin at 1440.** A failed plans read in the target editor showed Retry and a disabled Save, but the picker read "No plan families available". Focus stayed in the dialog after Retry.
- **Baseline, Admin at 390, by keyboard.** Remove evidence opened a `dialog`, with initial focus on Cancel. After confirming, focus went to `BODY`, and the next Tab restarted at the top of the page.
- **`69d0b87`, Admin at 390, by keyboard.** Remove evidence opened an `alertdialog`, and Tab went Cancel → Remove evidence. After confirming, focus went to Evidence file.
- **`69d0b87`, Admin at 1440.** The target editor read "Plan families could not be loaded".
- **`69d0b87`, Super Admin with Demo MSP selected.** The DELETE carried `tenantId`, and focus went to Evidence file. The settled Remove dialog was inspected in Dark.
- **Rendering note.** The headless MCP tab throttles the dialog's open animation (opacity 0.92 after 1 s). The inspected screenshot was taken with animations disabled.
- **Console.** Only the anonymous `/auth/refresh` 401s and the controlled 503s. No page exceptions.

**Scripted matrix (`explore.spec.ts before|after`):**

| Probe | Before (`029996a`) | After (`69d0b87`) |
| --- | --- | --- |
| Save reconciliation / Attach evidence ×3 | 3 PUTs / 3 POSTs, 3 files | 1 / 1, 1 file |
| Verify, Approve, Reopen ×3 | 200 plus two 409s each, and a false error after Approve and Reopen | one 200 each, no error |
| Approve | no confirmation | `alertdialog`. Focus goes to the Sign-off heading after confirming. |
| Remove evidence confirm ×3 | `dialog`, 204/404/404, focus `BODY` | `alertdialog`, 204, focus Evidence file |
| IBAS import ×3 / Generate Excel ×3 | 3 imports / 3 jobs | 1 / 1 |
| Payment options 503 | no Retry | Retry, recovered, focus in the dialog |
| Retry focus on 5 reads | `BODY` | the field, tab panel or region |
| Page reflow (6 routes × 3 widths) | 0 | 0 |

**Screenshots.** Every cited screenshot was opened and inspected:
- Reconciliation at 1440 Dark, before and after. They are identical except the evidence list, where the baseline holds the duplicate uploads from C1.
- Reports at 390, where the table scrolls inside its region.
- The MCP dialogs.

**Axe 4.14.1** (WCAG 2.0/2.1/2.2 A/AA and best practice): 18 scans per build (6 routes at 1440 Light, 1440 Dark and 390 Light).
- **Removed:** `label-content-name-mismatch` ×3 on Reports (C5).
- **Unchanged and pre-existing:** `region` ×3 on shell elements at 1440, and `scrollable-region-focusable` on the IBAS and Dashboard tables at 390.

**Not tested.**
- Screen readers, real touch devices, Firefox and Safari.
- Tablet widths for these screens.
- Zoom beyond 320 CSS px reflow.
- A screenshot of the page alert after a refused confirmation. The spec and probes assert its text.

## 7. Independent review

A fresh general-purpose agent (Opus) was dispatched with the requirements, the plan, the range `029996a..69d0b87` and the disposable environment. It received none of the implementer's conclusions.
- **First pass.** It read the diff and every `LoadError` consumer and ran `collections-reporting-ux`, `collections` and `reporting` (11 passed). It also started fresh servers for five probes outside the repo (5 passed). Verdict: **with fixes**. There were no Critical findings. It confirmed:
  - the guards clear after a refusal and after a remount;
  - the Alert Dialogs are used as generated;
  - the change touches nothing in the API, shared packages or lockfile.
- **Follow-up on `33eba04`.** It reran `collections-reporting-ux` and `collections` (8 passed) and six probes on fresh servers (6 passed), including a new P6: removing a file another user had already deleted closes the dialog, shows "Not Found" on the page, refreshes the list and focuses Evidence file. A failed Save (400) keeps the typed value and returns focus to Manual total. Verdict: **ready to merge: yes**. Its only new note: the Save focus target is recorded before the guard, which is harmless because a rejected duplicate records the same field.
- **Second follow-up on `82c4955`.** It reran `collections-reporting-ux` and `collections` (9 passed) and checked that a cancelled Approve records no focus target and that a target is cleared once its request settles. Verdict: **still ready to merge**, no new findings.

| Finding | Severity | Resolution |
| --- | --- | --- |
| I1: after a refused Approve (another user approved first), the dialog stayed open on a locked day. Confirm stayed enabled and sent a second POST, and the error showed twice. | Important | A refused confirmation closes after the awaited re-read, and the page shows the message once. The same applies to Remove evidence. New regression, RED first. |
| I2: focus went to `BODY` after Save reconciliation and Attach evidence. Pre-existing, and the same class as C4. | Important | Focus goes to Manual total or Evidence file. The Save target is recorded before the request, because the re-read remounts the panel. New assertions, RED first. |
| M3: the Super-Admin tenant-read `LoadError` in the Collections layout and the reporting scope has no focus target | Minor | Candidate (§9) |
| M4: the Remove dialog's file name is empty during the 100 ms close animation; no pending label | Minor | Pending label "Removing…" added. The close text is the same pattern as `kyc-files` and is accepted. |
| M5: some "no alert" checks pass immediately; the Reports and Targets Retry focus and C6 are only in the scripted or MCP evidence | Minor | Accepted. Request counts are also asserted, and the refused path now has its own test. |
| M6: the `tabIndex={-1}` regions take focus on a click in empty space | Minor | Accepted, as with `LogTable` (4F M6) |

The reviewer declined to judge the docs and hosted CI, which were not yet in the range. Activation targets and the Super Admin `tenantId` were reviewed in code only. The implementer's MCP covered the Super Admin DELETE (§6).

## 8. Governance and delivery

- **Docs.**
  - [Progress report](../../PROGRESS-REPORT.md)
  - [Design system §6](../../../design/DESIGN-SYSTEM.md#6-components)
  - [Web UI plan](../../WEB-UI.md#ui-6-collections-phase-6)
  - [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04g-collections-reporting.md)
- **Provenance.** No primitive changed. Alert Dialog, Alert, Button, Card and Table are used as generated.
- **Pull request and CI.** [PR #40](https://github.com/vitalminds-devops/nexus-app-live/pull/40). All eight jobs passed on the final head `35404a8`. It was merged as `6dbf2a1`, and the `main` push check passed.

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Axe `scrollable-region-focusable` on button-less tables at 390 (IBAS rows, Dashboard) | Candidate, P1 (WCAG 2.1.1), pre-existing, cross-module (4E/4F §9) | Owner decision or Phase 5 |
| Axe `region` on shell elements at 1440 | Candidate, pre-existing shell | Phase 5 |
| Super-Admin tenant-read Retry in the Collections layout and reporting scope has no focus target (reviewer M3) | Candidate, P2 | Phase 5 |
| Reopen has no confirmation. §6 does not list it; it is admin-only and undone by verifying again. | Candidate | Owner decision |
| Collection day and dashboard range are local state, not URL state | Candidate, behavior change | Owner decision |
| Text loading placeholders on Dashboard, Reports and Targets instead of Skeleton | Candidate, P3 | Phase 5 |
| Report status changes (Queued → Ready) are not announced | Candidate, P2 | Phase 5 |
| `DELETE /payments/:id` has no UI | Out of scope (new feature) | Owner decision |
| Business acceptance of workbook contents | Unchanged, outside this slice | [Reporting cutover](../../REPORTING-CUTOVER.md) |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| G24 interaction and CI timing | Not measured like-for-like. Only the local spec durations in §5 are available: the 4 baseline specs took 2.5 min, and the 60 related specs took 4.6 min on `69d0b87`. No interaction-timing claim is made. | Phase 6 (build and CI timing) |
| Local Compose and the full local browser suite | Blocked locally (no Docker, low memory) | Hosted runs |

## 10. Recommendation

The owner-authorized merge of PR #40 records final approval, and every mandatory gate passed on the merged revision. The slice is VERIFIED within the recorded coverage. The candidates in §9 carry forward to an owner decision or Phase 5. Slice 4H waits for the owner's instruction.
