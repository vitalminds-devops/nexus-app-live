# Nexus UI/UX Phase 04B customers and sales/pipeline verification

**Status** Merged on 14 December 2026, Asia/Manila.

- **Merge.** `nodexmon` merged [PR #30](https://github.com/vitalminds-devops/nexus-app-live/pull/30), with final head `874cbaa`, as squash merge `a1e537b`. Both commits have tree `26165e4`.
- **PR gates.** All eight jobs passed on the final head ([run 49173540030](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49173540030)).
- **Post-merge check.** The push check on `main` passed ([run 49179998382](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49179998382)). The PR-only Compose matrix is skipped on push.
- **Cleanup.** The disposable PostgreSQL cluster on port 55531 is no longer running, and the evidence root under `%TEMP%` no longer exists. See the [coverage ledger](COVERAGE.md) and [acceptance checklist](ACCEPTANCE-CHECKLIST.md).

## 1. Identity and scope

- **Baseline.** `e7083c4d0ecabddcdc7a2552d0b6d922e9d4ac44`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04b-customers-sales`.
- **Code commits.**
  - `b82b593`: implementation.
  - `3897f5f`: focus return from menus, dialogs and Retry.
  - `cb2c8f6`: independent-review fixes.
  - `cbd0eff`: an added test. This is the tested code head; the commits after it change only documentation.
- **Scope.** Slice 4B of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md). The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-01, UX-07 and UX-09–11, and gaps G08, G11, G18 and G24 apply. [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04b-customers-sales.md)

**Prerequisites.**
- GitHub records `nodexmon`, the authorized merger, as the merger of [PR #28](https://github.com/vitalminds-devops/nexus-app-live/pull/28) (head `4bf45d0`, squash `d304df7`) and [PR #29](https://github.com/vitalminds-devops/nexus-app-live/pull/29) (head `0f0c7e9`, squash `e7083c4`).
- The PR #29 head and its squash share tree `2b1155d`.
- All eight PR #29 jobs passed ([run 49157313278](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49157313278)).
- The push check on `e7083c4` passed ([run 49157470170](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49157470170)). The PR-only Compose matrix is skipped on push.
- Phase 04A has its closeout (#29), so no separate closeout PR was needed.

**Superpowers.** Superpowers 7.1.0 was installed.
- **Skills loaded through the Skill tool:**
  - `using-superpowers`, loaded by the session hook;
  - `verification-before-completion`, before the hand-off.
- **Practices followed without loading the individual skill:**
  - `writing-plans`: the slice plan;
  - `test-driven-development`: RED on baseline source, then GREEN, plus a mutation run;
  - `requesting-code-review`: a fresh reviewer and a follow-up.

An advisor review of the approach came before any code.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 11, Node 26.13.1 (the only local Node; satisfies `engines >=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Next.js 16.4.6, Playwright with bundled Chromium, axe-core 4.14.1. |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55531` with trust auth on loopback only. `nexus_test_phase04b` holds the browser data and `nexus_test_phase04b_api` the API E2E data. Identity was checked through the data directory, `inet_server_port()` and UTF8. All migrations were applied with `prisma migrate deploy`. `env.sh` refuses any other database URL and injects a random `JWT_SECRET` that is never printed. |
| Fixtures | The repository seed (`seed-warehouse-demo.mjs`), plus `fixture.mjs` through the real API: 30 prospect leads, 3 of them owned by the Sales Agent, for paging and own scope. There are close deals in Verification, Validation and Confirmation, and a plan "Fiber ID" that requires ID front. Uploads are isolated in `apps/api/.e2e-uploads`. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Browser tooling | Playwright MCP worked in this session: sign-in, the queue row menu and the "View job order" focus were checked interactively. Repeatable states used scripted Playwright (`explore.mjs`) on the same production build and API, and every screenshot cited here was opened and inspected. |
| Evidence root | `%TEMP%/nexus-uiux-phase04b-e7083c4/`:<br>• `before/` and `after/` screenshots with `log.json`<br>• the scripts<br>• the RED, GREEN, gate and full-suite logs<br>No production records or credentials. |

**Baseline suite on `e7083c4`.** `sales`, `component-compliance`, `new-job-order` and `roles` passed 24 of 24 with no retries (`baseline-specs.log`). There were no pre-existing failures.

## 3. Findings and changes

Phase 02 already fixed the Customers list: the row button, focus return, Retry and Empty, and Edit/Close overlap (UX-01, UX-07, UX-10). This slice re-ran those checks as the `component-compliance` regressions, which passed in every run, and did not re-implement them.

| ID | Finding, priority | Baseline (`e7083c4`) | Change | Acceptance |
| --- | --- | --- | --- | --- |
| B1 | UX-01, P1 | A queue row's only keyboard control was the Move/Hold menu, which has no Open item. Viewer had no row control at all (MCP, `before/log.json`). | A named "Open ACT-…" button in the shared `JobOrderTable`. A pointer click on the row focuses that button first. | `pipeline.spec`: Admin at 1440 and 390, Viewer at 1440 |
| B2 | UX-01/11, P1 | Closing the job order sheet left focus on `BODY` (Radix Dialog returns focus only to a Trigger). This includes "View job order" from a lead's menu. On `e7083c4` it stayed on `BODY` at about 300 ms (script) and 800 ms (MCP). On the `b82b593` candidate it was still `BODY` at 300 ms and 3 s. | `useReturnFocus` (`src/lib/focus.ts`) remembers the opener, ignores `BODY` and takes a fallback. `useAfterMenuCloses` runs menu actions after the menu has returned focus to its trigger. Used by `JobOrderSheet`, LeadDialog and CloseDealDialog. | `pipeline.spec`: menu focus, Close deal Cancel, focus after close deal, focus after a move |
| B3 | UX-07, P1 | A 503 on Leads, a queue or the customer Job orders tab showed an empty table or tab, with no message or Retry. | The shared `LoadError` replaces only the list. The customer tab gets an inline Alert with Retry. Empty shows only when `isSuccess`. Retry moves focus to the filter, tab panel or list region. | `pipeline.spec`: two read-failure tests |
| B4 | UX-07, P1 | A failed KYC read in Close deal showed "1 KYC file missing". | `KycFiles` shows the error with Retry. Close deal treats KYC as unknown and keeps submit disabled. | `pipeline.spec`: KYC read failure |
| B5 | UX-11, P1 | After a lost response, the retry got a 409 and the open list stayed stale. Focus fell to `BODY` after the refusal. | Leads and job orders are refreshed on error. Focus returns to Plan, which references the error. | `pipeline.spec`: lost response, read back as one closed lead and one job order |
| B6 | UX-11, P2 | Close deal could be dismissed while saving, and had no synchronous guard against repeat submits. | `saving` ref, Cancel disabled, no dismissal while pending. | `pipeline.spec`: three `requestSubmit` calls send one POST |
| B7 | UX-09/11, P2 | Address errors appeared only in the top Alert. | FieldError with `aria-invalid` and `aria-describedby`, only on the first empty level. Focus goes to the first invalid field. An error clears on change. | `pipeline.spec`. The `sales.spec` assertion now checks the Province description. |
| B8 | UX-11, P2 | KYC Remove acted at once (soft delete, no restore screen). | Alert Dialog showing the pending state and the API refusal. Focus returns to Remove, or to Upload after removal. | `pipeline.spec`: Cancel, refusal, removal and read-back |
| B9 | UX-09/11, P3 | Hand-styled Show buttons and count pill, a `text-gray-300` chevron, and an unlabelled actions column (axe `empty-table-header`). | Official Button with `aria-pressed`, Badge, `text-muted-foreground`, sr-only "Actions". | Screenshots. axe no longer reports `empty-table-header`. |

**Not reproduced.** New customer with the POST held and Enter pressed three times sent one request, so it was left unchanged.

**Changed files.**
- `app/(app)/sales/page.tsx`, `app/(app)/customers/page.tsx`
- `components/job-order-queue.tsx`, `job-order-sheet.tsx`, `kyc-files.tsx`, `address-fields.tsx`, `customer-form.tsx` (optional `error` on the local Field)
- New `lib/focus.ts`
- New `e2e/pipeline.spec.ts` (12 tests) and one assertion in `e2e/sales.spec.ts`
- `DESIGN-SYSTEM.md`, `WEB-UI.md`

There are no API, payload, query-key, permission, dependency, lockfile or primitive changes. `components/ui` and the provenance manifest are untouched.

**Shared consumers (Phase 4C inherits).**
- `JobOrderTable`, which `/job-orders` also uses: named Open button, list-only error, focus fallback.
- `JobOrderSheet`, which Dispatch, Today, Business Center and Warehouse usage also use: focus return.
- `KycFiles`, which New job order also uses: error and confirmation.
- The `new-job-order`, `job-order-records`, `job-order-materials`, `dispatch` and full browser suites passed.

**Deviation.** DESIGN-SYSTEM §6 names `toggle-group` for a segmented control. It is not installed, and adding it would bring two primitives, their provenance entries and radio semantics. The Show filter composes the official Button with `aria-pressed` in a labelled group. MASTER-SPEC §3 allows this composition, and the design system now records it.

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| `sales`, `component-compliance`, `new-job-order`, `roles` | `e7083c4` | 24 passed in 1.8 min |
| `pipeline.spec.ts` (RED, first version) | `e7083c4` source | 10 of 11 failed as intended. The menu-focus guard, then a 5 s poll, passed for reasons not determined. |
| `pipeline.spec.ts` (RED, spec from `3897f5f`) | `e7083c4` source | 11 of 11 failed, including the 1 s menu-focus poll (`red2-pipeline-baseline-src.log`). |
| `pipeline.spec.ts` (RED, final 12-test spec) | `e7083c4` source with the spec from `cbd0eff` | 11 failed and 1 passed. The menu-focus test passed this time, so on the baseline it is timing-dependent; the evidence for B2 there is the interactive `BODY` observation. On the baseline, the repeated-submit and move-out tests fail at earlier steps (Cancel not disabled, Open missing), so they show the slice is RED overall, not the specific guard. (`red3-final-spec-baseline-src.log`) |
| Mutation: `pipeline.spec.ts -g "repeated submits"` with close deal's `if (saving.current) return;` removed | `cbd0eff` minus that line | Failed as intended: 3 POSTs instead of 1. The source was restored. (`mutation-no-saving-guard.log`) |
| `pipeline.spec.ts` (GREEN) | `b82b593`, `3897f5f`, `cb2c8f6`, `cbd0eff` | 11, 11, 11 and 12 passed |
| Seven related specs | `cb2c8f6` | 44 passed in 3.0 min |
| `pnpm lint && pnpm typecheck && pnpm test` | `b82b593` and `cbd0eff` | Exit 0 on both. 8 Shared and 61 API unit tests. API lint warnings are in unchanged files. |
| `pnpm test:e2e` on `nexus_test_phase04b_api` | `b82b593` and `cbd0eff` | 237 passed across 12 files on both (130 s on `b82b593`) |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `cbd0eff` | Exit 0 |
| `pnpm test:browser --retries=0` | `3897f5f` | 171 passed in 7.2 min |
| `pnpm test:browser --retries=0` | `cbd0eff` | 172 passed in 7.2 min (`browser-full-cbd0eff.log`) |

## 6. Interactive browser and visual evidence

`explore.mjs` ran the same sequence on the baseline build (`before/`), the `b82b593` candidate (`after/`) and the final build (`after-final/`). Each run used the live API on 3100, a production build on 3101 and a freshly reset fixture.

**Visual matrix.** Leads (open) and the three queues at 1440 (Light and Dark), 390 (Light and Dark) and 320 (Light). Document overflow was 0 at every width.

**States.**
- Keyboard stops from the queue tab
- Pointer and keyboard sheet focus
- Viewer row controls
- Controlled 503s on Leads, a queue, customer job orders and KYC
- Retry
- Held New customer POST
- Lost close-deal response and retry
- Address validation at 390
- KYC removal
- Sales Agent own scope (sees only Agent28–30)
- Leads paging (page 2)

**Observations.**
- **Before.**
  - Empty tables on a failed read.
  - "1 KYC file missing" on a failed KYC read.
  - `BODY` focus after the sheet, refusals and the menu.
  - The address error only at the top.
  - KYC removed without confirmation.
- **After.**
  - Error cards with the API message and Retry, in both themes.
  - Submit disabled with no false "missing".
  - Focus on Open ACT-…, Plan, Province, Upload or the filter as designed.
  - Per-field address errors.
  - A confirmation before removal.
- **Final build (`cbd0eff`, `after-final/`).**
  - "View job order" from a lead's menu left focus on that menu's Actions button, at 300 ms and at 3 s. The `b82b593` candidate still had `BODY` there, which led to `3897f5f`.
  - Leads Retry focuses "Lead status".
  - Close deal flags only Province and Street when the address is empty.
  - The other states match `after/`.
- **Layout.** Otherwise unchanged. The Show buttons use the official Button. Queue counts are Badges, readable in Dark at 390.
- **Console and network.** Only expected responses appeared: anonymous `/auth/refresh` 401s, the controlled 503s, the deliberate abort and the expected 409. There were no page exceptions.
- **Axe 4.14.1 (WCAG 2.0/2.1/2.2 A/AA and best practice).**
  - The queues at 1440 in both themes dropped `empty-table-header` and still report the shell-level best-practice rule `region`, as on the baseline.
  - The Leads failure in both themes reports `region` only.
  - The address errors at 390 and the KYC confirmation report zero violations.
- **Interaction timings.** Same host, fixture and build type, single samples, so they indicate no regression rather than an improvement.
  - Leads first page: 157–180 ms before, 149–175 ms after.
  - Queue: 112–147 ms before, 113–139 ms after.
  - Customer search: 63 ms before, 67 ms after.
  - Leads next page: 65 ms before, 57 ms after.
- **Not tested.** No screen reader, real device, Firefox or Safari.

## 7. Independent review

A fresh general-purpose agent received the requirements, file pointers and git range, but none of the implementer's conclusions. Its first pass on `3897f5f` was static review plus web lint and typecheck. Its verdict was "not ready": three Important and nine Minor findings.

| Finding | Severity | Resolution |
| --- | --- | --- |
| On a read error, `JobOrderTable` returned early, unmounting an open sheet or transition dialog. | Important | Fixed in `cb2c8f6`. Only the list is replaced. |
| `KycFiles` had the same early return, tearing down the removal confirmation. | Important | Fixed. The input and confirmation stay mounted. |
| After close deal, the sheet captured `BODY` as its opener. A moved row also lost focus. | Important | Fixed. `BODY` is ignored and a fallback is used. Tests cover focus after close deal and after a move. |
| Queue Retry relied on `activeElement` and a tab panel. | Minor | Fixed with a region ref. |
| Customer job-order and KYC Retry had no focus target. | Minor | Fixed. |
| Address errors were stale until the next submit. | Minor | Fixed. An error clears on change, and only the first empty level is flagged. |
| The KYC upload id was global. | Minor | Fixed with `useId`. |
| The repeated-submit test could pass without the guard. | Minor | Fixed with three `requestSubmit` calls in one evaluate. |
| The 1 s focus poll is timing-dependent. | Minor | Kept. It failed in one baseline RED run and passed in another, so it is not a reliable discriminator on the baseline. On the fixed code it passed in every run, and the final exploration saw the trigger focused at 300 ms and 3 s. |
| KYC removal coverage gaps. | Minor | Refusal and post-removal focus added. The pending state is not separately asserted. |
| `LoadError` lives under `warehouse/`. | Minor | Recorded follow-up. Moving it touches about 19 warehouse imports. |
| No request timeout while saving. | Minor | Known limitation, shared with LeadDialog. Out of scope. |

**Follow-up review (`cb2c8f6`).** The same reviewer, resumed, ran `pipeline.spec.ts` itself on the disposable database: 11 of 11 passed in 48.9 s. Lint and typecheck passed. Its verdict was "ready to merge", with no Critical or Important findings. Its remaining minor items:
- M1, the move-out focus test: added in `cbd0eff`.
- M2, the "Removing…" pending state: untested.
- M3, the street error clears on the first keystroke: accepted.

## 8. Governance and delivery

- **Docs.** [Progress report](../../PROGRESS-REPORT.md) · [Design system](../../../design/DESIGN-SYSTEM.md) (§6 segmented control, detail panel, read failure, confirm dialog) · [Web UI plan](../../WEB-UI.md#ui-2-sales-phase-2) · [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04b-customers-sales.md)
- **Provenance.** No primitive changed.
- **Pull request and CI.** [PR #30](https://github.com/vitalminds-devops/nexus-app-live/pull/30). On head `874cbaa`, the standard `check` job (11m00s) and all seven Compose rehearsals passed ([run 49173540030](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49173540030)). The results were [posted on the PR](https://github.com/vitalminds-devops/nexus-app-live/pull/30#issuecomment-7682006802). After the merge, the `main` push check on `a1e537b` passed ([run 49179998382](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49179998382)).

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Screen readers, real devices, Firefox and Safari, zoom beyond 320 CSS px reflow | Unverified | Phase 5 |
| New job order still reports "N KYC files missing" beside the KYC error on a failed read (submit stays disabled) | Known, 4C consumer | 4C: report "unknown" from `InstantInstallFields` |
| URL state for lead and customer filters | Not in scope (new behavior) | Owner decision if wanted |
| LeadDialog "Pick a customer or add a new prospect" is shown in the form Alert, not at the picker | P2, unchanged | Later forms pass |
| `LoadError` location under `components/warehouse/` | Minor | Move with the next shared-component change |
| No API request timeout, so a stalled save keeps the modal locked | Known | Separate decision (`lib/api.ts`) |
| KYC removal pending state not asserted | Test gap | Optional |
| Local Compose and private S3 | Blocked locally (no Docker) | Hosted Compose rehearsals |

## 10. Recommendation

The owner-authorized merge of PR #30 records final approval, and every mandatory gate passed on the merged revision. The recorded gaps carry forward: the New job order KYC count to 4C, the rest to Phase 5 or later. Slice 4C waits for the owner's instruction.
