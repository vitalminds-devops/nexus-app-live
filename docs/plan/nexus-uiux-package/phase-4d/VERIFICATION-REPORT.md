# Nexus UI/UX Phase 04D technician field interfaces and SAR verification

**Status: Merged on 14 December 2026, Asia/Manila. PARTIALLY VERIFIED.** The owner-authorized merge records final approval. Two items were outstanding at merge. See the Phase 05 follow-up below for their current status.
- The independent review was stopped before it reported (§7).
- UX-05 keyboard signing stays **BLOCKED** under [Decision 01](../phase-0/OWNER-DECISIONS.md).

Closeout:
- **Merge.** `nodexmon` merged [PR #34](https://github.com/vitalminds-devops/nexus-app-live/pull/34), final head `b4f80d7`, as squash merge `2f56675`. Both have tree `a0478aa`, so the merged content equals the tested head.
- **PR gates.** All eight jobs passed on the final head ([run 49224971698](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49224971698)). The full Chromium suite passed 203 of 203.
- **Post-merge check.** The push check on `main` at `2f56675` passed, with the full Chromium suite at 203 of 203 ([run 49227136224](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49227136224)). The PR-only Compose matrix is skipped on push.
- **Cleanup.** The disposable PostgreSQL cluster (port 55542), its data, the evidence root and this session's Playwright MCP logs were removed after the merge. Nothing listens on 55542.

## 1. Identity and scope

- **Date.** 14 December 2026, Asia/Manila.
- **Baseline.** `035184f`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04d-field-sar`.
- **Tested code.** `070d263`. Later commits change only documentation.
- **Scope.** Slice 4D of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-05 and UX-09–11, and gap G17 applies.
  - [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04d-field-sar.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #32](https://github.com/vitalminds-devops/nexus-app-live/pull/32) (squash `3a72501`) and of its closeout [PR #33](https://github.com/vitalminds-devops/nexus-app-live/pull/33) (squash `035184f`).
- All eight PR #33 jobs passed ([run 49205207878](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49205207878)).
- The push checks on `3a72501` ([run 49203585700](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49203585700)) and `035184f` ([run 49209595105](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49209595105)) passed.
- The 4C report already records the merge, so no closeout PR was needed.

**Owner decision in this session (UX-05).** The owner chose to keep UX-05 blocked. Consequences:
- The canvas, the signed PNG and the PDF are unchanged.
- The canvas takes keyboard focus and says that signing needs a finger, stylus or mouse.
- Keyboard users still cannot sign.
- Any non-pointer method needs business approval of its evidentiary implications.

**Superpowers.** Superpowers 7.1.0.
- **Loaded through the Skill tool:**
  - `using-superpowers`, by the session hook;
  - `brainstorming`, for the UX-05 options put to the owner;
  - `writing-plans`, before the slice plan;
  - `test-driven-development`, before RED;
  - `requesting-code-review`, before the reviewer.
- **Advisor review.** One before any code. It flagged the reading still outstanding, UX-05 authority, the duplicate-submit and false-state candidates, memory limits and the shared SAR consumer.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright Chromium, axe-core 4.14.1 |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55542` (trust auth, loopback only).<br>• `nexus_test_phase04d`: browser data.<br>• `nexus_test_phase04d_api`: API E2E data.<br>Both were migrated with `prisma migrate deploy` (20 migrations). `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. |
| Fixtures | The repository warehouse demo seed (assigned crew Alpha with leader `tech`). Uploads are isolated in `apps/api/.e2e-uploads`. Synthetic data only. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Memory | About 1.2 GB free at the start. Local runs were kept to targeted specs, and the hosted `check` job runs the full suite. |
| Evidence root | `%TEMP%/nexus-uiux-phase04d-035184f/`:<br>• `before/` and `after/`, each with `log.json`<br>• `logs/`, including `mcp/`<br>• `scripts/` (`explore.mjs`, `explore-after.mjs`, `seed.mjs`, `serve.sh`, `env.sh`) |

**Baseline suite on `035184f`.** `phone`, `sar`, `technician` and `tool-declarations` passed 19 of 19 in 1.6 min (`baseline-specs.log`). There were no pre-existing failures.

**G17 baseline.** The baseline sample covered:
- the assigned technician's Today, the job sheet and the SAR form;
- an unsigned submit refused (`sar.spec`);
- signed submit, correction with fresh signatures, private PDF download and material prefill (`sar.spec`);
- Viewer denied the staff declarations (`tool-declarations.spec`).

The unassigned-crew denial is covered by the API E2E SAR suite (237 passed, §5). It was not replayed in the browser.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`035184f`) | Change | Acceptance (`field-sar.spec`) |
| --- | --- | --- | --- | --- |
| F1 | UX-11, P1 (data) | Three `requestSubmit` calls on Declare tools sent three POSTs and created three declarations. Focus went to `BODY`. | `savingRef`. Cancel is disabled and dismissal is ignored while saving. Focus returns to Declare tools. | One POST and one new declaration (API read-back), focus on Declare tools |
| F2 | UX-07, P1 | With the tools read failing, Add tool showed "Every tool is on the list" with no error. | Alert with Retry. Add tool is disabled and reads "Tools unavailable". | Error and no false label. Retry lists Fiber cleaver. |
| F3 | UX-07, P1 | A failed SAR read showed a message with no Retry. | Retry. Focus goes to the SAR action once it loads. | Failure, then Retry shows Create SAR |
| F4 | UX-07, P1 | Declaration files and the material catalog failed without Retry. | Retry beside each message. | Both failures recover |
| F5 | WCAG 2.5.8 and DESIGN-SYSTEM §5.3, P1 | Show files was 20 px tall. Other field controls were 28–36 px. | `h-11` / `min-h-11` at the call sites. Show files is an outline Button. | Both target tests. Measured 44 px at 390 and 320 (`after/log.json`). |
| F6 | UX-11, P2 | Withdraw (a soft delete) removed the declaration at once. Focus went to `BODY`. | Alert Dialog with a `withdrawing` ref and a focused refusal. Focus goes back to Withdraw on Cancel, or to Declare tools afterwards. | Cancel keeps it and confirm removes it (API read-back), with focus checked |
| F7 | UX-09, P2 | Hand-styled `<select>` for the SAR choices and Equipment type. The material picker was a list of native result buttons. | `NativeSelect`, and a Combobox following `CustomerPicker`. Same endpoint, `q` and enabled rule. | `sar.spec` (combobox and option roles), plus the catalog test |
| F8 | UX-11, P2 | Create, Correct, Cancel and save left focus on the sheet container. | Heading focus when the form opens. Focus goes to the SAR action after Cancel or a save. | Focus test, and the triple-submit test ends on Correct SAR |
| F9 | UX-10, P2 | The job sheet was 292 px wide at 390 (`data-[side=right]:w-3/4` overrode `w-full`). | `w-full!` (as Customers). The desktop width is unchanged (`sm:max-w-sm` still applies). | Width 390 at 390 |
| F10 | UX-11, P3 | SAR triple submit sent three PUTs (200, 409, 409). The server kept one revision. | `saving` ref | One PUT, revision 1 |
| F11 | UX-05, owner choice | Tab skipped the canvas, and nothing said how to sign. | `tabIndex=0`, `role="img"`, and a visible hint referenced by `aria-describedby`. The invalid border uses `data-invalid` (`aria-invalid` is not allowed on `img`). | The canvas takes focus and the description is announced. MCP: Space, arrows and Enter leave the PNG unchanged and do not submit. |

**Verified, not a defect.** Today → sheet → Escape returns focus to the card after the 200 ms close animation (MCP focus log on the baseline). The scripted "BODY" reading was taken too early.

**Unchanged.**
- Signature canvas size, stroke and PNG output.
- Clearing on any field or material change (asserted in the triple-submit test).
- Fresh signatures on correction (`sar.spec`).
- The payloads, endpoints, query keys and permissions.
- `components/ui`, dependencies and the lockfile.

**Changed files.**
- `app/(app)/tools/page.tsx`
- `components/tool-declaration.tsx`, `job-order-sar.tsx`, `sar-materials-editor.tsx`, `sar-signature-pad.tsx`, `job-order-sheet.tsx`
- New `e2e/field-sar.spec.ts` (12 tests). `e2e/sar.spec.ts` uses combobox and option roles for the picker. `e2e/technician.spec.ts` confirms Withdraw.
- `DESIGN-SYSTEM.md` §5.3 and §6, `WEB-UI.md` UI-3.

**Visible staff change.** The SAR Download PDF button is 44 px tall on desktop too (it was 36). Its content is unchanged.

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| `phone`, `sar`, `technician`, `tool-declarations` | `035184f` | 19 passed in 1.6 min (`baseline-specs.log`) |
| `field-sar` (RED) | `035184f` source | 12 of 12 failed at the defect assertion (`red-baseline.log`). The two triple-submit tests were rerun with the count first: 3 instead of 1 (`red-baseline-submits.log`). |
| `field-sar`, `sar`, `technician`, `tool-declarations` | Working tree before `070d263` | 17 passed and 2 failed: the target tests (a measurement during the dialog zoom and the Combobox inner input). Both were fixed (`green1.log`). |
| `field-sar`, `sar`, `technician`, `tool-declarations`, `phone`, `job-order-records`, `job-orders-dispatch`, `business-center`, `usage` | `070d263` | 73 passed in 3.8 min (`green2.log`) |
| Mutation: both submit guards removed | `070d263` minus those lines | Both triple-submit tests failed: 3 requests instead of 1. Restored. (`mutation.log`) |
| `pnpm lint && pnpm typecheck && pnpm test` | `070d263` | Exit 0. 8 shared and 61 API unit tests. |
| `pnpm test:e2e` on `nexus_test_phase04d_api` | `070d263` | 237 passed across 12 files in 243 s |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `070d263` | Exit 0 |
| Full local browser suite | — | Not run because of host memory (see 4C). The hosted `check` job runs it. |
| Hosted `check` and seven Compose rehearsals | PR head `b4f80d7` | All eight passed. Full browser suite 203 of 203 ([run 49224971698](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49224971698)). |
| `main` push check | `2f56675` | Passed. Full browser suite 203 of 203 ([run 49227136224](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49227136224)). |

## 6. Interactive browser and visual evidence

**Interactive (Playwright MCP), baseline build:**
- Today → Enter on the card → Escape: focus returned to the card after the animation. It is not a defect.

**Interactive (Playwright MCP), `070d263` build:**
- Keyboard path: Tab and Enter on the card, End to SAR, Tab through the panel to Correct SAR, then Enter. Focus went to the form heading.
- With the canvas focused, Space, ArrowRight and Enter left `toDataURL` unchanged. Clear stayed disabled and the form did not submit.
- The described text read "Sign with a finger, stylus or mouse. Keyboard signing is not available."

**Scripted matrix (`explore.mjs` before, `explore-after.mjs` after):**
- Today and the SAR form at 390 (Light and Dark) and 320 (Light).
- Tools, the declare dialog, read failures, Withdraw, and staff SAR at 1440 (Light and Dark).
- Overflow was 0 everywhere. Every cited screenshot was opened and inspected.
- After: the full-width sheet, readable Retry states, the Withdraw confirmation, the signature hint under each canvas, and a staff view unchanged apart from the button height.

**Axe 4.14.1 (WCAG 2.0/2.1/2.2 A/AA and best practice), after.** Zero violations on all 11 scans:
- the SAR form at 390 Light and Dark and 320 Light;
- the SAR read failure;
- the Tools read failure, the declare dialog, the Tools list and the Withdraw confirmation;
- the Today failure;
- staff SAR at 1440 Light and Dark.

Phase 0 recorded no SAR violations on the baseline. No matched before scans were taken for the other states.

**Console and network.** Only expected responses appeared: anonymous `/auth/refresh` 401s and the controlled 503s. The baseline also showed the two 409s from the duplicate SAR PUTs. There were no page exceptions.

**Not tested.**
- Screen readers, real touch devices, Firefox and Safari.
- Tablet widths for these screens.
- Zoom beyond 320 CSS px reflow.

## 7. Independent review

A fresh general-purpose agent (Opus) was dispatched with the plan, the specs and decision, the git range `035184f..070d263` and specific risks. It received none of the implementer's conclusions. **The user stopped it before it reported.** No findings were received, so none are recorded.

The protocol blocks VERIFIED without an independent review. It remains outstanding.

## 8. Governance and delivery

- **Docs.**
  - [Progress report](../../PROGRESS-REPORT.md)
  - [Design system](../../../design/DESIGN-SYSTEM.md): §5.3 touch targets, sheet width and signature pad; §6 confirm dialog.
  - [Web UI plan](../../WEB-UI.md#ui-3-dispatch-and-field-phase-3--cutover-a)
  - [Slice plan](../../../superpowers/plans/2026-12-14-uiux-phase-04d-field-sar.md)
- **Provenance.** No primitive changed.
- **Pull request and CI.** [PR #34](https://github.com/vitalminds-devops/nexus-app-live/pull/34) and the [results comment](https://github.com/vitalminds-devops/nexus-app-live/pull/34#issuecomment-7689714057).
  - On the final head `b4f80d7`, the standard `check` job (12m51s, 203 of 203) and all seven Compose rehearsals passed.
  - It was merged as `2f56675`, and the `main` push check passed.

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| UX-05 keyboard signing | Approval (BLOCKED) | A business decision on an accessible, non-pointer signing method and its evidentiary requirements (Decision 01) |
| Independent review | Not completed (stopped) | Rerun a fresh reviewer on the PR head, fix findings, then follow up |
| Dialog Close button is 28 px (inside the generated Dialog primitive) | Candidate, P3 | Cancel (44 px) and Escape are the alternatives. Phase 5, or an approved primitive-level decision. |
| Phone tab strip: Overview shows a ring next to the active tab (before and after) | Candidate, P3, pre-existing | Phase 5 |
| Unassigned crew denial in the browser | Covered by API E2E | Browser replay in Phase 5 if wanted |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| Local Compose and the full local browser suite | Blocked locally (no Docker, low memory) | Covered by the hosted runs: 203 of 203 on the PR and on `main` |

## 10. Recommendation

The owner-authorized merge of PR #34 records final approval, and every mandatory gate passed on the merged revision. The status stays PARTIALLY VERIFIED:
- The independent review was outstanding at merge. The 18 December follow-up below records the completed review.
- UX-05 is blocked pending a business decision.

The remaining gaps carry forward to Phase 5 or an owner decision. Slice 4E waits for the owner's instruction.

## 18 December follow-up

Fresh reviewer `phase04d_review` inspected the original Phase 04D changes and replayed field flows from main `1fd11f3`. The original squash tree matched the tested PR head. On isolated synthetic PostgreSQL, all 24 checked-in Chromium cases across `field-sar`, `offline-sar`, `sar`, `technician` and `tool-declarations` passed. The six SAR API E2E cases also passed. The reviewer verified keyboard material selection and replayed a real crew reassignment. An already-open technician sheet received a 404 for the SAR and showed no Create, Correct or Download actions after reassignment.

Two additional probes failed on main. A warm Tools catalog remained selectable after a failed refetch, an uncovered Phase 04D refusal state. A SAR draft reopened with a stored signature and a blank canvas, a regression introduced later by the offline SAR work. The reviewer confirmed the signature fix in a ten-case follow-up, including a reload and clearing restored ink after editing the report. The warm catalog probe then passed with the candidate, including Retry and renewed selection. See the [Phase 05 follow-up](../phase-5/VERIFICATION-REPORT.md#11-follow-up-verification) for the fixes and final candidate tests.

The owner confirmed that the technician and customer continue to sign on the touchscreen. The keyboard-only limitation is recorded under [Decision 01](../phase-0/OWNER-DECISIONS.md#01--sar-signature-accessibility-ux-05-phase-4d).
