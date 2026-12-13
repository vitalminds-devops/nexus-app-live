# Nexus UI/UX Phase 04A authentication and account flows verification

**Status** Merged on 14 December 2026, Asia/Manila.

- **Merge.** `nodexmon` merged [PR #28](https://github.com/vitalminds-devops/nexus-app-live/pull/28), with final head `4bf45d0`, as squash merge `d304df7`. Both commits have tree `f13de2f`.
- **PR gates.** All eight jobs passed on the final head ([run 49153129303](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49153129303)).
- **Post-merge check.** The push check on `main` passed ([run 49155041720](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49155041720)).
- **Cleanup.** The disposable PostgreSQL cluster and its secret were removed after the merge. See the [coverage ledger](COVERAGE.md) and [acceptance checklist](ACCEPTANCE-CHECKLIST.md).

## 1. Identity and scope

- **Baseline.** `e27c0ec60da778c9e188ef1e59b2b214ff01e526`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04a-auth`.
- **Code commits.** `90aec19` is the implementation. `ebf46d7` holds the independent-review fixes and is the tested code head. The commits after it change only documentation.
- **Scope.** Slice 4A of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md). The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-03, UX-08 and UX-09 to 4A. Gap [G16](../phase-0/COVERAGE.md#closeout-gap-disposition-matrix) covers auth and recovery announcements. [Implementation plan](../../../superpowers/plans/2026-12-14-uiux-phase-04a-auth.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #26](https://github.com/vitalminds-devops/nexus-app-live/pull/26) (head `fa05e29`, squash `6d861bb`) and [PR #27](https://github.com/vitalminds-devops/nexus-app-live/pull/27) (head `1f1f27f`, squash `e27c0ec`). The owner record names `nodexmon` as the authorized merger.
- The PR #27 head and its squash share tree `7cadc71`.
- All eight PR #27 jobs passed ([run 49145940806](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49145940806)).
- The push check on `e27c0ec` passed ([run 49147416257](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49147416257)).

**Superpowers.** Superpowers 7.1.0 was installed and used:
- `using-git-worktrees`: the native worktree tool requires an explicit worktree request, so a branch from `origin/main` was used.
- `writing-plans`
- `test-driven-development`
- `requesting-code-review`, with a fresh general-purpose reviewer.
- `verification-before-completion`

An advisor review of the approach preceded any code. The plan's handoff question was not asked, because the assignment already specifies execution through to a PR. Execution was native, with one independent whole-branch review and a follow-up.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 11, Node 26.13.1 (the only local Node; satisfies `engines >=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Next.js 16.4.6, Playwright 1.65.1 with bundled Chromium, axe-core 4.14.1. |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55530`. `nexus_test_phase04a` (browser) and `nexus_test_phase04a_api` (API E2E). Identity checked with `current_database()`, `inet_server_port()`, the data directory and UTF8. All 20 migrations applied with `prisma migrate deploy`. A launcher accepts only these two names on that port and injects a random `JWT_SECRET` that is never printed. |
| Fixtures | Repository synthetic Demo MSP seed (`seed-warehouse-demo.mjs`) with isolated `apps/api/.e2e-uploads`. A forced-change account was produced by an administrator reset of the synthetic `care` user through `POST /users/:id/reset-password`; the temporary password was not logged. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Browser tooling | Playwright MCP could not start, because it requires Google Chrome, which is not installed. Installing tooling was not approved. Under the protocol's fallback, scripted Playwright sessions on the bundled Chromium drove the exploration (`explore.mjs`, `focus.mjs`, `axe2.mjs`), and every screenshot was opened and inspected. |
| Evidence root | `%TEMP%/nexus-uiux-phase04a-e27c0ec/` holds `before/` and `after/` screenshots with `log.json`, the scripts, and the RED, GREEN and full-suite logs. The evidence contains no production records or credentials. |

**Baseline suite on `e27c0ec`.** `foundation-auth`, `foundation-recovery`, `theme`, `roles` and `component-compliance` passed 29 of 29 with no retries (`baseline-specs.log`). No pre-existing failures.

## 3. Findings and changes

Phases 1 and 2 already resolved the auth parts of UX-03 (login alert contrast) and UX-08 (Light, Dark and System on the auth layout), and moved the password visibility control to Input Group (UX-09). This slice re-verified those with axe and screenshots and did not re-implement them. The remaining defects were confirmed in the baseline and trace to UX-09 and G16.

| ID | State | Baseline (`e27c0ec`) | Change | Acceptance |
| --- | --- | --- | --- | --- |
| A1, UX-09/G16, P1 | Login, empty submit | Posted to `/auth/login` and showed the raw validator text "login must be longer than or equal to 1 characters, password must be …" in the Alert. No field was marked invalid. | Empty values (the API's own `MinLength(1)`, untrimmed) are reported under each field. No request is sent, and focus goes to the first empty field. | `auth-forms`: empty sign-in |
| A2, G16, P1 | Login and change password, keyboard Enter on the submit button, then refusal | Focus fell to `BODY` because the button disables while pending (`focus.mjs`). Enter inside a field kept focus. | Once pending ends, focus returns to Password (login) or Current password (change password). | `auth-forms`: rejected credentials, network failure, server refusal |
| A3, UX-09/G16, P1 | Error association | No input carried `aria-invalid` or `aria-describedby`. "The new passwords do not match" appeared above the form, away from Confirm. | Field, FieldLabel and FieldError composition. The input gets `aria-invalid` and `aria-describedby`, and the mismatch error sits on Confirm. API refusals stay in the form Alert, shown as is, and the field that receives focus references it (review finding). | `auth-forms`: mismatch, change-password empty fields, server refusal replaces field errors |
| A4, UX-09, P1 compliance | Login email field | Mail icon placed by hand with `absolute` and `pl-10`, the pattern Phase 2 removed from PasswordInput. | Official Input Group with an inline-start addon, matching PasswordInput. | Screenshots, provenance unchanged |
| A5, G16, P2 | Session restore | `/change-password` and `/` rendered nothing until `/auth/refresh` answered (only the credit line). | A labelled `role="status"` "Checking your session…", in `<main>` on `/`. Login stays usable during restore, so a hung refresh never blocks sign-in. | `auth-forms`: both restore tests |

**Changed files.**
- `app/(auth)/login/page.tsx`
- `app/(auth)/change-password/page.tsx`
- `app/page.tsx`
- New `e2e/auth-forms.spec.ts` (nine tests)
- The forms rule in `DESIGN-SYSTEM.md` and the auth paragraph in `WEB-UI.md`

There are no dependency, lockfile, primitive, API, session or permission changes. Inputs stay uncontrolled and are read from FormData, so `support.ts` helpers still work. `noValidate`, names, ids, labels, autocomplete and the pending-disabled submit are kept.

**Scope dispositions.**
- **Account recovery.** "Contact your administrator" is unchanged by ADR 0005, and no self-service reset was added. Administrator reset leading to a forced change was exercised.
- **First-login enforcement.** A direct `/dashboard` visit during the forced change still returned to `/change-password`. The new password then landed on the role page (Business Center for BC Officer).
- **No-access, not-found, error and redirect screens.** These are unchanged. Phase 03 (UX-06) delivered their recovery, and `foundation-recovery` and `shell-navigation` passed in every run here.

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All runs use `CI=1` where Playwright is involved (no server reuse, fresh `next build`) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| Targeted baseline specs (5 files) | `e27c0ec` | 29 passed in 1.9 min |
| `playwright test e2e/auth-forms.spec.ts` (RED, first six tests) | `e27c0ec` source | 6 failed as intended. Missing `aria-invalid` ×2, focus ×3, status not found ×1 (`red-auth-forms.log`). |
| Eight related specs (GREEN) | `90aec19` | 47 passed in 2.7 min |
| `pnpm lint && pnpm typecheck && pnpm test` | `90aec19` | Exit 0. 8 Shared and 61 API unit tests. All API lint warnings are in unchanged files. |
| `pnpm test:e2e` on `nexus_test_phase04a_api` | `90aec19` | 237 passed across 12 files in about 3.1 min |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `90aec19` | Exit 0 |
| `pnpm test:browser --retries=0` | `90aec19` | 157 passed in 8.1 min |
| `auth-forms.spec.ts` (RED, review tests) | `90aec19` source with the new spec | 3 of 9 failed as intended (two accessible descriptions, root status in `main`). The other six already passed as guards (`red-review-tests-90aec19.log`). |
| Seven related specs (GREEN) | `ebf46d7` | 46 passed in 2.5 min |
| Web lint and typecheck | `ebf46d7` | Passed |
| `pnpm test:browser --retries=0` | `ebf46d7` | 160 passed in 8.0 min |

## 6. Interactive browser and visual evidence

`explore.mjs` ran the same sequence on the baseline build (`before/`), the `90aec19` candidate (`after/`) and the final `ebf46d7` build (`after-final/`) against the live API on 3100 and a production build on 3101, with the same seed.

**Login at 320, 390 and 1440 px, Light and Dark (1440 and 390 in both themes):**
- Initial render
- Empty submit
- Invalid credentials
- Keyboard tab order
- Document overflow

**Change password at 390 px:**
- Mismatch
- Policy refusal ("Password must be at least 12 characters", from the API)
- Wrong current password

**Other states:**
- Forced change at 1440 Light and Dark, the direct `/dashboard` block, completion and the landing page
- A network-aborted sign-in
- A held `/auth/refresh` on `/login` and `/change-password`

`axe2.mjs` added axe on the new field-error states and the restore status in both themes. `focus.mjs` reproduced A2 by keyboard.

**Observations.**
- **Before.** Raw validator text appeared in the alert. Focus was on `BODY` after a refusal, and the mismatch error sat at the top of the form. The change password restore was blank.
- **After.** Errors sit under each field with a destructive border and label in both themes. The mismatch error is on Confirm. Focus stays in the form. Restore shows the status.
- **Login layout.** It is otherwise identical at 1440, 390 and 320. The email icon and text now align with the password field (Input Group inset).
- **Overflow.** Document width equalled the viewport at every login capture.
- **Unchanged pages.** Typography and the auth brand panel were unchanged.
- **Tab order.** Theme, Email or username, Password, Show password, Sign in. Unchanged.
- **Confirm field colour.** The masked text in an invalid Confirm field takes the destructive colour, which comes from the official `Field data-invalid` style.
- **Console and network, after.** Only expected responses appeared: 401 on anonymous `/auth/refresh`, 401 on refused login, 400 on refused password changes, and the deliberate `ERR_FAILED` from the aborted sign-in. The baseline's 400 from the empty login no longer occurs. No page exceptions were recorded.
- **Axe 4.14.1 (WCAG 2.0, 2.1 and 2.2 A/AA plus best practice).** Zero violations on:
  - invalid login at 390 and 1440 in Light and Dark;
  - empty login at 390 in Light and Dark;
  - confirm mismatch at 390 in Light and Dark;
  - forced change at 1440 Dark.

  The transient restore status reports only the best-practice rule `page-has-heading-one`; the baseline there was a blank page with no heading either.
- **Not tested.** No screen reader was used. Announcements are evidenced only by `role="alert"` and accessible-description assertions.

## 7. Independent review

A fresh general-purpose agent received the requirements, file pointers and git range, but none of the implementer's conclusions.

**First pass (`90aec19`), static review plus web lint and typecheck.** No Critical issues; verdict "with fixes".

| Finding | Severity | Resolution |
| --- | --- | --- |
| The form Alert appears as focus moves, and the focused field had no reference to it, so screen readers may cut off the announcement. | Important | Fixed in `ebf46d7`. `AlertDescription id="form-error"` is referenced by the focused field while a refusal shows. Tests assert the accessible description on both pages. |
| On change password, focus goes to Current password even for refusals about New password. | Important | Known limitation. The API returns no field code, and string-matching is out of scope. The message is read on focus through the reference above. |
| Missing tests for change-password empty fields, stale-error clearing, the `/` status and duplicate submit. | Important | Fixed with four tests. The forced change uses the same component, where `forced` changes only the copy. `foundation-users` covers that flow. |
| Docs, plan and scope dispositions outstanding. | Important (process) | Resolved by this report, the coverage ledger, checklist, progress report, plan update and the dispositions in section 3. |
| The `/` status sat outside a landmark. | Minor | Fixed with `<main>`. |
| The server-refusal test relied on a pointer click focusing the button. | Minor | Fixed: it now presses Enter on the focused button. |
| A corrected field stays invalid until the next submit. | Minor | Not changed. Clearing on input is new behavior; submit re-validates. |
| A status inserted with its text may not be announced. | Minor | Recorded. It is visual feedback for a short restore. |
| The InputGroup hit area and FieldError double alerts. | Minor | Not changed. Both are inherited official behavior, consistent with Phase 2. |

**Follow-up review (`ebf46d7`).** The same reviewer, resumed, checked the fixes and ran `auth-forms.spec.ts` itself against the disposable database: 9 of 9 passed in 34.7 s. Web lint passed. It found no remaining Critical or Important issues and called the change ready once the docs land.

## Final rerun

- **Browser suite.** `CI=1 pnpm test:browser --retries=0` on `ebf46d7` passed 160 of 160 in 8.0 min (`browser-full-ebf46d7.log`). That is the 151 previous tests plus nine new ones.
- **Exploration and axe.** `explore.mjs` and `axe2.mjs` were rerun on the `ebf46d7` production build into `after-final/`. The results matched `after/`, plus the review fix:
  - The focused Password and Current password fields are described by the API message.
  - Tab order and overflow are unchanged.
  - Axe found zero violations on every scanned error state. The transient restore status reports only `page-has-heading-one`.
  - No page exceptions, and only the expected 401 and 400 responses.

## 8. Governance and delivery

- **Docs.** [Progress report](../../PROGRESS-REPORT.md) · [Design system, accessibility](../../../design/DESIGN-SYSTEM.md) · [Web UI plan](../../WEB-UI.md) · [Plan](../../../superpowers/plans/2026-12-14-uiux-phase-04a-auth.md)
- **Provenance.** No primitive changed. Field, Input Group and Alert are the pinned Radix Nova sources from Phases 1 and 2.
- **Pull request and CI.** [PR #28](https://github.com/vitalminds-devops/nexus-app-live/pull/28). On head `4bf45d0`, the standard `check` job (8m50s) and all seven Compose rehearsals passed ([run 49153129303](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49153129303)). The results were [posted on the PR](https://github.com/vitalminds-devops/nexus-app-live/pull/28#issuecomment-7678972695). After the merge, the `main` push check on `d304df7` passed ([run 49155041720](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49155041720)).

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| Screen readers, real devices, Firefox and Safari, browser zoom beyond 320 CSS px reflow | Unverified | Phase 5 cross-module verification |
| Focus target for API refusals about New password | Known limitation | Needs an API field code (backend contract change, separate authorization) |
| Lockout (423/429) message rendering | Covered by the existing `foundation-auth` lockout case, which shows the API's 401 text after 10 failures; no separate 423/429 visual | None |
| Local Compose and private S3 | Blocked locally (no Docker) | Hosted Compose rehearsals |

## 10. Recommendation

The owner-authorized merge of PR #28 records final approval, and every mandatory gate passed on the merged revision. The recorded gaps carry forward to Phase 5. Slice 4B and later slices wait for the owner's instruction.
