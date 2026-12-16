# Nexus UI/UX Phase 04H settings and tenant administration verification

**Status: Merged on 16 December 2026, Asia/Manila. VERIFIED.** The owner-authorized merge records final approval.
- The 4H findings were reproduced on the baseline and fixed. They are UX-07, UX-11, DESIGN-SYSTEM §11 field errors and two axe rules, with UX-03, UX-06, UX-08 and UX-09 checked. §3 lists them as H1–H7.
- The independent review found no Critical issue. Its Important finding (a failed background refetch discarded unsaved Tenant settings edits) and five Minors were fixed with RED-first regressions. Its follow-up rated the slice ready to merge (§7).
- Every mandatory gate passed on the merged revision.
- The open candidates in §9 are outside this slice.

Closeout:
- **Merge.** `nodexmon` merged [PR #42](https://github.com/vitalminds-devops/nexus-app-live/pull/42), final head `fcc7f84`, as squash merge `d68639a` at 04:52 UTC. Both have tree `bcfef2e`, so the merged content equals the tested head.
- **PR gates.** All eight jobs passed on the final head ([run 49711764482](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49711764482)):
  - the `check` job (13m48s), with 248 of 248 browser tests and no flaky test, 237 API E2E tests and 69 unit tests;
  - all seven Compose rehearsals.
- **Post-merge check.** The push check on `main` at `d68639a` passed ([run 49721794710](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49721794710)): 248 of 248 browser tests with no flaky test, 237 API E2E tests and 69 unit tests. The PR-only Compose matrix is skipped on push.
- **Cleanup.** After the merge, the disposable PostgreSQL cluster (port 55548) was stopped. The evidence root, which held its data, the git-excluded probe files and this session's Playwright MCP files were removed. Nothing listens on 55548, 3100 or 3101, and the shared server on 5432 was not touched.

## 1. Identity and scope

- **Date.** 15–16 December 2026, Asia/Manila.
- **Baseline.** `280bb12`, which was `origin/main` at fetch.
- **Branch.** `feat/uiux-phase-04h-settings-tenants`.
- **Tested code.**
  - `72e4648`: the regression spec and the slice plan.
  - `d20f853`: the fixes.
  - `b5cd2ca`: the review fixes (§7). This is the final application code. Later commits change documentation only.
- **Scope.** Slice 4H of the [Phase 4 module slices](../prompts/04-module-slices.md), with the [Phase 4 prompt](../prompts/04-module-refinement.md).
  - The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-03, UX-06 and UX-08–11. Gaps G07, G10 and G15 apply. [Decision 03](../phase-0/OWNER-DECISIONS.md) governs Super Administrator branding.
  - One PR covers Settings (Users, Tenant, Role access, Reference data) and Tenants. Every change is web-only.
  - [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04h-settings-tenants.md)

**Prerequisites.**
- GitHub records `nodexmon` as the merger of [PR #40](https://github.com/vitalminds-devops/nexus-app-live/pull/40) (squash `6dbf2a1`) and of its closeout [PR #41](https://github.com/vitalminds-devops/nexus-app-live/pull/41) (squash `280bb12`).
- All eight PR #41 jobs passed ([run 49483032516](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49483032516)).
- The push check on `280bb12` passed (run 49485362909). The PR-only Compose matrix is skipped on push.
- The 4G report, checklist and progress entry already record the merge and the post-merge check, so no closeout PR was needed.

**Superpowers.** Superpowers 7.1.0.
- **Loaded through the Skill tool:** `using-superpowers` (session hook), `writing-plans` before the slice plan, `test-driven-development` before RED, `requesting-code-review` before the reviewer, `verification-before-completion` before the final claims.
- **Not loaded:** `brainstorming`. No owner or business decision was needed: every change applies an approved finding, DESIGN-SYSTEM §6 or §11, using existing patterns.
- **Advisor review before any code.** It set the credential-handling rules for probes (no traces, screenshots or MCP snapshots of temporary passwords; second-tenant users set up in memory). It also listed the candidates to reproduce, flagged that new confirmations would break `foundation-users` and `tenant-logo`, and asked that only reproduced defects enter the plan.

## 2. Environment and baseline

| Item | Observed |
| --- | --- |
| Tooling | Windows 10, Node 26.13.0 (satisfies `>=24`; the hosted Node 24 job is authoritative), pnpm 12.15.0, Playwright Chromium, axe-core 4.14.1 (installed in the evidence folder, not the repo) |
| Database | A new PostgreSQL 19 cluster on `127.0.0.1:55548` (trust auth, loopback only).<br>• `nexus_test_phase04h`: browser data.<br>• `nexus_test_phase04h_api`: API E2E data.<br>Both were migrated with `prisma migrate deploy`. `env.sh` refuses any other URL and injects a random `JWT_SECRET` that is never printed. The shared server on 5432 was not touched. The host restarted once, after the review fixes; the cluster was restarted and the interrupted gate run was repeated in full. |
| Fixtures | The repository warehouse demo seed (Demo MSP). The probe adds Audit Blue MSP (`#163b54`, Asia/Singapore) with its own Administrator and Dispatch users, plus a distinct sales team in each tenant. The new users' temporary passwords stayed in memory and were replaced through the API before any browser sign-in. Synthetic data only. |
| Credentials | Specs and probes that show a temporary password run with trace, screenshot and video off and mask the dialog's `<code>`. No MCP snapshot was taken while a password dialog was open. |
| Docker | Unavailable locally. The Compose rehearsals run on the hosted jobs. |
| Evidence root | `%TEMP%/nexus-uiux-phase04h-280bb12/`:<br>• `before/` and `after/`, each with `log-explore.json` and screenshots<br>• `logs/`<br>• `scripts/` (`explore.spec.ts`, `explore.config.ts`, `env.sh`, `serve.sh`)<br>• `review/` (the reviewer's logs)<br>The probe and reviewer specs live in the git-excluded `apps/web/explore4h/`. MCP files are in the git-ignored `.playwright-mcp/`. |

**Baseline suite on `280bb12`.** 10 of 10 passed in 1.8 min across `foundation-users`, `foundation-tenants`, `role-restrictions`, `reference-data` and `tenant-logo` (`baseline-specs.log`). There were no pre-existing failures.

**G15 baseline.** `explore.spec.ts before` covered:
- triple submits with API read-back on New user, New tenant and a reference row, and a triple Remove logo;
- whether Reset password, Deactivate user and Remove logo ask first;
- controlled 503s on the Users, Tenants, Tenant, Role access, plans and province reads;
- focus after menu dialogs, the temporary-password dialog, refusals and the reference editor;
- the colour and login field errors, and the API's own colour refusal;
- Super Admin switching between two tenants with delayed reads, and Last login timezones;
- reflow at 320, 360 and 390, axe and screenshots at 1440 Light and Dark and 390 Light;
- a branded tenant Admin and a Super Admin acting in that tenant, in Light and Dark;
- denied and restricted roles.

## 3. Findings and changes

| ID | Finding, priority | Baseline (`280bb12`) | Change | Acceptance (`settings-ux.spec`) |
| --- | --- | --- | --- | --- |
| H1 | UX-11, P1 | Three submits sent 3 POSTs on New user, New tenant and a reference row. One row was stored and two were refused with 409, because the names are unique. Triple Remove logo sent 3 DELETEs. | A `saving` ref on `UserDialog`, `TenantDialog`, `TenantSettingsForm`, `ReferenceForm`, the logo upload and removal, and the users' row actions. Each is set before `mutate` and cleared in `onSettled`. | One request each, one stored row (API read-back). A mutation run with the New user guard removed sent 3 requests and failed. |
| H2 | UX-11, P1 (§6 Confirm dialog) | Reset password (the old password stops working and sessions end), Deactivate user (sessions end) and Remove logo ran from one click | Alert Dialogs worded like the existing tenant Deactivate. A refusal stays in the dialog with the server's message. Reactivate stays one click. | `alertdialog`. Cancel sends nothing. Confirm ×3 sends one request. The user is read back as inactive. |
| H3 | UX-07, P1 | Users: an empty table with no message. Tenants: a blank table. Tenant and Role access: a message with no Retry. Provinces: an empty grid. | `LoadError` with `focusAfter` (Role filter, Search tenants, the tab panel). `InlineError` with Retry in Service area. A failed background refetch keeps the Tenant form and shows `InlineError` above it (review I1). | Alert with Retry. Retry recovers, focus is not `BODY`, and Save settings stays enabled. |
| H4 | UX-11, P2 (§6) | Focus went to `BODY` after Edit user or Edit tenant (opened from a menu) closed, after the temporary password's Done, after a refused New user, after the Reference editor closed, after Reference Retry, and after a row was deactivated out of the list | `useAfterMenuCloses`. Dialogs return focus to the row's Actions button or New user. A 409 focuses the login field the user filled. The Reference editor returns to its Edit button, or to Show inactive when the row left the list. | Focus assertions for each |
| H5 | §11, P1 | The hex error was not tied to its input. "Enter a username or an email" sat in the top Alert. | `aria-invalid` and `aria-describedby` on the hex input. The login error belongs to Username, or to Email for an email-only user. Another refusal stays in the form Alert, which First name references and focuses. | Attribute, description and focus assertions |
| H6 | Axe, P2 | `empty-table-header` on Users and Tenants; `heading-order` on Reference data | `sr-only` "Actions" header. The reference group labels are `h2`. | Axe on the fix build: both rules gone |
| H7 | UX-09 and tokens, P3 | "Use default" and "Clear" were restyled raw buttons. The logo preview chip used `bg-white`. | Button `variant="link"`. `bg-logo-surface`. | Screenshots inspected |

**Checked, not defects.**
- UX-06: Viewer → Settings and Admin → Tenants show Access denied with the start-page link. Sales Support sees Reference data and Activation targets. A Super Admin without a tenant gets "Pick a tenant" on every tab.
- Tenant isolation: with every Demo MSP read delayed by 2.5 s, switching to Audit Blue MSP and back never showed Demo MSP data under Audit Blue, before or after.
- Branding (Decision 03, G07): the branded Admin's primary is `#163b54` in both themes. A Super Admin in Audit Blue keeps the Nexus logo and the platform primary.
- Reflow is 0 on 5 Settings tabs, Tenants and the New user dialog at 320, 360 and 390.
- The API still refuses a low-contrast colour with 400. The tenant Deactivate confirmation was already present.

**Unchanged.**
- Payloads, endpoints, query keys and `tenantId` handling.
- `contrastWithWhite`, `MIN_BRAND_CONTRAST`, the hex and slug patterns, the temporary password shown once.
- `useTenantLogo` and `TenantBrand` (sidebar and phone header), the tab gates and the role matrix.
- `components/ui`, dependencies, the lockfile and the API.

**Shared consumers.** `LoadError` and `InlineError` are used as they are. `activeTabPanel` was added to `src/lib/focus.ts`. The `collections-reporting-ux`, `warehouse-ux` and `component-compliance` specs pass.

**Changed files.**
- `components/users-panel.tsx`, `app/(app)/tenants/page.tsx`, `components/tenant-settings-panel.tsx`, `components/tenant-form.tsx`, `components/role-restrictions-panel.tsx`, `components/reference-data-panel.tsx`, `lib/focus.ts`
- A new spec, `e2e/settings-ux.spec.ts` (12 tests). `foundation-users` and `tenant-logo` confirm in the new dialogs. `theme` asserts the new failed-read alert with Retry instead of the old "Could not load the tenant." text, and keeps its cross-tenant check.
- `DESIGN-SYSTEM.md` §6 Confirm dialog and `WEB-UI.md` UI-7

## 4. Coverage

See [COVERAGE.md](COVERAGE.md).

## 5. Automated command evidence

All Playwright runs use `CI=1` (fresh API build and `next build`, no server reuse) and `--retries=0`.

| Command | Revision | Result |
| --- | --- | --- |
| 5 related specs | `280bb12` | 10 passed in 1.8 min (`baseline-specs.log`) |
| `settings-ux` (RED) | `280bb12` source | 9 of 9 failed at their defect assertions (`red-baseline.log`). A first serial run stopped at the first failure and is kept as `red-baseline-serial.log`. |
| `settings-ux`, `foundation-users`, `tenant-logo` | Working tree before `d20f853` | 11 passed. The menu-dialog test pressed Escape before the deferred dialog opened. The test now waits for the dialog, and then 9 of 9 passed (`green1.log`, `green2.log`). |
| 14 related and shared-consumer specs | `d20f853` source | 83 passed and 1 failed: `theme` asserted the old "Could not load the tenant." text (`green3.log`). The assertion now checks the alert, the server's message and Retry; `theme` then passed 5 of 5 (`green4-theme.log`). |
| Mutation: the New user guard removed | `d20f853` minus the guard | H1 failed with 3 requests. Restored (`mutation.log`). |
| `pnpm lint && pnpm typecheck && pnpm test` | `d20f853` | Exit 0. 8 shared and 61 API unit tests (`gates.log`). |
| `pnpm test:e2e` on `nexus_test_phase04h_api` | `d20f853` | 237 passed across 12 files (`api-e2e.log`) |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `d20f853` | Exit 0 (`build.log`) |
| Review regressions (RED) | `d20f853` | All 3 failed: I1 lost the unsaved Name, a refused reset also toasted, and a taken email marked Username (`red-review.log`). |
| 7 related specs | Review-fix source | 27 passed (`green5.log`) |
| `pnpm lint && pnpm typecheck && pnpm test` | `b5cd2ca` | Exit 0. 8 shared and 61 API unit tests (`gates3.log`). An earlier run was cut off by a host restart and repeated in full. |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as CI) | `b5cd2ca` | Exit 0 (`build3.log`) |
| `settings-ux`, `foundation-users`, `foundation-tenants`, `tenant-logo`, `theme`, `reference-data`, `role-restrictions`, `sales`, `shell-navigation`, `roles` | `b5cd2ca` | 48 passed in 8.0 min (`green6.log`) |
| Reviewer follow-up: the related specs and 5 probes | `b5cd2ca` | 32 passed (`review/followup-run.log`) |
| API E2E | `b5cd2ca` | Not rerun: no API or shared source changed after `d20f853` |
| Full local browser suite | — | Not run because of host memory (as in 4C–4G). The hosted `check` job runs it. |
| Hosted `check` and seven Compose rehearsals | Final PR head `fcc7f84` | All eight passed. Browser suite 248 of 248, no flaky test; 237 API E2E; 69 unit ([run 49711764482](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49711764482)). |
| `main` push check | `d68639a` | Passed: 248 of 248 browser tests, 237 API E2E and 69 unit tests ([run 49721794710](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49721794710)) |

## 6. Interactive browser and visual evidence

**Scripted matrix (`explore.spec.ts before|after`).** The after run used `d20f853`. P1–P4 were rerun after the probe was adapted to the new confirmations, and the log now merges across runs.

| Probe | Before (`280bb12`) | After (`d20f853`) |
| --- | --- | --- |
| Reference row / New user / New tenant ×3 | 3 POSTs each, 1 stored | 1 POST each, 1 stored |
| Remove logo ×3 | 3 DELETEs, no confirmation | `alertdialog`; confirm ×3 sends 1 DELETE; focus Upload logo |
| Reset password | reset sent at once | `alertdialog`, nothing sent before confirming; Done focuses the Actions button |
| Deactivate user | PATCH sent at once | `alertdialog`, Cancel sends nothing and focuses the Actions button |
| Refused New user (409) / no login | focus `BODY` / alert at the top | focus Username, which carries the error and `aria-invalid` |
| Hex `#ffff00`, `#12` | no `aria-invalid`, no description | `aria-invalid="true"`, described by the message |
| Edit tenant from the menu, then Escape | `BODY` | the row's Actions button |
| Reference row deactivated out of the list | `BODY` | Show inactive |
| Users read 503 | empty table, no message | alert with Retry; Retry focuses the Role filter |
| Reflow (7 views × 3 widths) | 0 | 0 |
| Delayed reads while switching tenants | no leak | no leak |

The scripted P5 failed-read probe reads the page at fixed times while TanStack Query is still retrying, so several of its "after" readings were taken before the alert appeared. The specs' waiting assertions are the evidence for H3. Two scripted Escape readings returned `BODY` during the Radix close animation; the spec and MCP confirm focus lands on the opener once the dialog has closed.

**Interactive (Playwright MCP, `d20f853`, Admin at 390, Dark from the host).**
- Opened a row's menu by keyboard, chose Edit, pressed Escape: focus returned to "Actions for Probe Tech".
- Opened Deactivate from the menu by keyboard: `alertdialog` "Deactivate Probe Tech?", initial focus on Cancel, with a visible focus ring. The inspected screenshot is readable in Dark. Escape returned focus to the Actions button. Page overflow at 390 was −15 (none).
- Console: only the anonymous `/auth/refresh` 401.

**Screenshots.** Inspected: Settings Tenant at 1440 Dark (before), Users at 390 Light (before; the table scrolls inside its region), Users 503 with Retry at 1440 Light (after), the branded Admin's Tenant tab at 1440 Dark (after), and the MCP Deactivate dialog.

**Axe 4.14.1** (WCAG 2.0/2.1/2.2 A/AA and best practice): 23 scans per build (5 tabs, the New user dialog and Tenants at 1440 Light, 1440 Dark and 390 Light, plus the branded Admin's Tenant tab in Light and Dark).
- **Removed:** `empty-table-header` on Users and Tenants (1440 and 390), `heading-order` on Reference data.
- **Unchanged and pre-existing:** `region` ×3 on shell elements at 1440.

**Not tested.**
- Screen readers, real touch devices, Firefox and Safari, tablet widths, zoom beyond 320 CSS px reflow.
- A failed reference picker source read inside the editor (the probe hit a cached list).

## 7. Independent review

A fresh general-purpose agent (Opus) received the requirements, the plan, the range `280bb12..d20f853` and the disposable environment, but none of the implementer's conclusions.
- **Pass on `d20f853`.** It read the diff and ran `settings-ux`, `foundation-users`, `tenant-logo`, `theme`, `foundation-tenants`, `reference-data`, `role-restrictions` and four probes of its own on fresh servers: 27 of 28 passed, the failure being its own probe's timeout; a rerun with a longer timeout passed 2 of 2. Lint and typecheck passed. It confirmed:
  - the guards clear after a refused request, and a refusal in one row action never blocks another;
  - a refused reset, deactivate or logo removal keeps its dialog open with the message, and a retry succeeds;
  - Cancel and Done return focus to the right control;
  - `components/ui`, the lockfile, `package.json` and the API are unchanged;
  - the test changes are not weaker, and query keys stay tenant-scoped.
  - Verdict: **ready to merge with fixes**, no Critical findings.

| Finding | Severity | Resolution |
| --- | --- | --- |
| I1: a failed background refetch (TanStack v5 keeps `data` and sets `isError`) replaced the Tenant form with `LoadError`, discarding unsaved edits | Important | `LoadError` only when there is no data; otherwise `InlineError` above the form. New regression with an installed clock and an offline/online toggle, RED first. |
| M2: a 409 on an email-only user marked the empty Username field | Minor | The error goes to the login field the user filled. New regression, RED first. |
| M3: a refused reset or deactivate showed a toast as well as the dialog's message | Minor | No toast while a dialog shows the refusal. Reactivate keeps its toast. New regression, RED first. |
| M4: a network failure showed the browser's raw message in the dialogs | Minor | `ApiError` message, else "Could not reset the password." or "Could not deactivate the user." |
| M5: while one row action was pending, the other dialog's confirm looked enabled but did nothing | Minor | Both confirms are disabled while either request is pending |
| M6: any non-409 save error focused Username | Minor | It focuses First name, which references the form Alert |
| M7: fixed element ids (`brand-colour-message`, `province-search`, `ref-*`) | Minor | Accepted: one form per route and one reference list today. Candidate if the form is ever shown twice. |
| M8: no regression for refused confirmations | Minor | Added for Reset password (M3). The reviewer's probes cover deactivate and logo removal. |

**Follow-up on `b5cd2ca`.** It reran the related specs with its five probes (32 passed) and lint and typecheck (exit 0). It confirmed I1 with its own probe: the unsaved Name survives a failed refetch and a later successful Retry, because the form is keyed by `updatedAt`. It also confirmed M2–M6 and the earlier refusal and focus probes, plus a new one: a refused Reactivate toasts exactly once and leaves no stuck guard. Verdict: **ready to merge: yes**. Its only new note: when both Username and Email are filled and the email is the taken one, the 409 still lands on Username, because the API's message ("Email or username already in use") does not say which. That is a candidate (§9).

The reviewer declined to judge H7's visual result and the axe reruns (code only), `h2` semantics for the reference groups beyond passing `heading-order`, dialog wording, and the unit, API E2E and build gates. The implementer's screenshots and axe runs cover H6 and H7 (§6).

## 8. Governance and delivery

- **Docs.** [Progress report](../../PROGRESS-REPORT.md), [Design system §6](../../../design/DESIGN-SYSTEM.md#6-components), [Web UI plan](../../WEB-UI.md#ui-7-settings), [Slice plan](../../../superpowers/plans/2026-12-15-uiux-phase-04h-settings-tenants.md).
- **Provenance.** No primitive changed. Alert Dialog, Alert, Button (including `variant="link"`), Card, Table and Native Select are used as generated.
- **Pull request and CI.** [PR #42](https://github.com/vitalminds-devops/nexus-app-live/pull/42). All eight jobs passed on the final head `fcc7f84`. It was merged as `d68639a`, and the `main` push check passed.

## 9. Remaining gaps

| Item | Category | Next action |
| --- | --- | --- |
| A Super Admin acting in a tenant sees Users → Last login in the browser timezone. `me.tenant?.timezone` is the pattern in every module. | Candidate, P2, cross-module | Owner decision or Phase 5 |
| Role access and Reference data navigation lists are restyled raw buttons | Candidate, P3 (UX-09) | Phase 5 |
| A failed reference picker source read inside the editor was not reproduced | Unverified | Phase 5 |
| Fixed element ids in the tenant form and reference list (review M7) | Candidate, P3 | If the form is ever rendered twice |
| A taken login with both Username and Email filled marks Username even when the email is the taken one; the API message names both | Candidate, P3, needs a field-specific API message | Owner decision |
| The Tenants table swatch uses `#111827` for the default colour in both themes | Candidate, P3 | Phase 5 |
| Axe `region` on shell elements at 1440 | Candidate, pre-existing shell | Phase 5 |
| Screen readers, real devices, Firefox and Safari, tablet widths | Unverified | Phase 5 |
| G24 interaction and CI timing | Not measured like-for-like. Only local spec durations are available (§5). No timing claim is made. | Phase 6 |
| Local Compose and the full local browser suite | Blocked locally (no Docker, low memory) | Covered by the hosted runs (§5) |

## 10. Recommendation

The owner-authorized merge of PR #42 records final approval, and every mandatory gate passed on the merged revision. The slice is VERIFIED within the recorded coverage. The candidates in §9 carry forward to an owner decision or Phase 5. Phase 4 completion still needs the coverage register reconciled across all slices, and the next step waits for the owner's instruction.
