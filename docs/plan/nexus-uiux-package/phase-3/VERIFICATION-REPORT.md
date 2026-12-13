# Nexus UI/UX Phase 03 shell and navigation verification

**Status** Merged on 14 December 2026, Asia/Manila.

- **Merge.** `nodexmon` merged [PR #26](https://github.com/vitalminds-devops/nexus-app-live/pull/26), with final head `fa05e29`, as squash merge `6d861bb`. Both commits have tree `05cb239`.
- **PR gates.** All eight jobs passed on the final head ([run 49142902435](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49142902435)).
- **Post-merge check.** The push check on `main` passed ([run 49144281323](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49144281323)).
- **Cleanup.** The disposable PostgreSQL cluster and worktree were removed after the merge. See the [coverage ledger](COVERAGE.md) and [acceptance checklist](ACCEPTANCE-CHECKLIST.md).

## Identity and prerequisites

The baseline is `2005b8bd4d64107a63ee7c50f06a0be2c4e1f73b`, which was still `origin/main` when fetched again before submission. The short-lived branch is `feat/uiux-phase-03-shell-navigation`. [Phase prompt](../prompts/03-shell-navigation.md) · [Approved audit](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) · [Owner decisions](../phase-0/OWNER-DECISIONS.md) · [Implementation plan](../../../superpowers/plans/2026-12-14-uiux-phase-03-shell-navigation.md)

GitHub identifies `nodexmon` as the merger of PRs #23, #24 and #25. Each final PR head tree equals its squash merge tree:

| PR | Head | Squash merge | Tree |
| --- | --- | --- | --- |
| #23 | `0383c45` | `d30a379` | `cbcf9eb` |
| #24 | `4eb2820` | `49e85b2` | `90c8d31` |
| #25 | `8edcfb0` | `c3e30ee` | `daf5689` |

Every final PR head passed the standard `check` job and all seven Compose rehearsals. Main passed its push check on the exact baseline. The tree delta from `c3e30ee` to the baseline changes only the kickoff prompt. [Phase 0](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49055148990) · [Phase 01](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49122483585) · [Phase 02](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49132040379) · [Baseline push CI](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49134017751)

The work ran in two sessions:

- **First session.** Used Superpowers for requirements review, worktree isolation, test-first reproduction, debugging, review and verification. Fresh reviewer `phase03_reviewer` reviewed it.
- **Continuation session.** Superpowers skills were not installed there, so they did not run. That session instead used an advisor review of the plan before changes, a second fresh-context reviewer, test strengthening driven by the review, and the reruns below.

## Environment

Windows, Next.js 16.4.6, pinned shadcn 4.24.1, Playwright 1.65.1 and Chromium 159.0.8154.6.

- **Node.** The first session ran Node 24.23.0 with pnpm 12.15.0. The continuation's final local reruns used Node 26.13.1, the only Node installed at that point, which satisfies `engines >=24`. The hosted Node 24 job is the authoritative gate.
- **Targets.** A production Next.js build on 3101 against the real API on 3100.
- **Database.** A new PostgreSQL 19 cluster on 127.0.0.1:55528 held `nexus_test_phase03` (browser) and `nexus_test_phase03_api` (API E2E). Database identity was checked with `current_database()`, `inet_server_port()`, the data directory, UTF8 encoding and 20 finished migrations. The first session checked it, and the continuation checked it at its start and again before the final browser run. Every test command used a launcher that accepts only these two database names on port 55528.
- **Secrets.** Credentials were injected by a local launcher that never prints them. Each run generated a fresh random `JWT_SECRET`.
- **Data and Docker.** Fixtures are the repository's synthetic Demo MSP and dispatch seeds, with isolated `apps/api/.e2e-uploads`. Local Docker is unavailable, so the Compose rehearsals run only on the hosted jobs.

The evidence root is `%TEMP%/nexus-uiux-phase03-2005b8b/`:

- `before-corrected/` and `after/`: the original replay.
- `before-matched/` and `after-matched/`: matched settled Today, job detail and compact headers, captured from the exact baseline export and the final candidate.
- `baseline-source/`: the exact baseline export.

The temporary replay harnesses `zzz-phase03-evidence.spec.ts` and `zzz-matched.spec.ts` are kept outside the repository. The evidence contains no production records or request credentials.

## Reproduction and changes

| Finding | Unchanged baseline | Change |
| --- | --- | --- |
| UX-02 | At 320, 360 and 390 CSS px, Enter opened the drawer. There was no Close control, Escape left it open and focus did not return. | A named Open menu Sheet trigger and a visible Close navigation action. Focus stays in the drawer and returns to the opener on Escape, Close, navigation and resize. Account and tenant menus remain inside the drawer. |
| UX-06 | A Viewer on Settings saw empty tabs. A Sales Agent on Dispatch saw the board before its API read returned 403. | The existing `can(me, module, "R")` check runs before Settings or Dispatch content mounts, and `AccessDenied` links to the role's landing page. Technicians keep `DISPATCH R:own`, and Sales Support keeps Reference data and Activation targets. |
| UX-03 | The platform selector was hidden in compact chrome. Collapsed controls relied on hidden text and tooltips. | The compact header and collapsed platform rail show **Selected tenant: name** or **Platform scope**. The visible prefix keeps the name from reading as a filter on platform-wide pages. The switcher is described by its visible "Selected tenant" label. Rail links carry names and `aria-current`, and the tenant logo stays data-driven. |
| UX-12 | The desktop sidebar rendered at 768 and 1023 CSS px. | The approved 1024 CSS px staff breakpoint, as `(width < 1024px)` in JS and `min-[1024px]` in CSS. It holds with a 24 px browser default font. Header and menu text can wrap, and the collapsed rail scrolls on short viewports. |

**Sidebar provenance.** Sidebar matches the official Radix Nova output from `pnpm --filter @nexus/web exec shadcn add sidebar --view src/components/ui/sidebar.tsx`. The earlier local rail-width edit was removed, and the shell supplies the 64 px rail through the documented `SidebarProvider` style. The manifest records the upstream and generated hashes. The reviewer independently downloaded the registry JSON and matched its SHA-256. [shadcn Sidebar](https://ui.shadcn.com/docs/components/radix/sidebar) · [shadcn Sheet](https://ui.shadcn.com/docs/components/radix/sheet)

**Permission matrix.** All nine roles were checked against `permissionScope` and `UNRESTRICTABLE_ROLES`. No role has the Users, Tenant, Role access or Activation targets permission without `SETTINGS R`. Roles with only `SALES R` (Sales Agent, Dispatch, BC Officer and Viewer) already had no Targets tab at baseline. Sales Agent is the only role without `DISPATCH R`. The `reporting.spec.ts` change is intentional: the old expectation asserted the UX-06 defect, a Sales Agent seeing an empty Settings page.

## Automated verification

| Command | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed on the baseline export (first session) and the final tree. |
| `pnpm lint`, `pnpm typecheck` | Passed on the final tree. The 30 API warnings (`no-misused-spread`) are all in unchanged files. Web lint and typecheck passed again after the review fixes. |
| `pnpm test` | 69 passed: 8 Shared and 61 API. |
| `pnpm test:e2e` | 237 passed across 12 files in 135.69 s on `nexus_test_phase03_api`. The fault-injection logs are expected. |
| `node --test .github/scripts/ui-provenance.test.mjs` | 12 passed. |
| `node --check` on eight smoke scripts | All passed. |
| Baseline `shell-navigation.spec.ts --retries=0` (first session) | Eight expected failures: no named phone drawer, no tablet opener, no desktop expanded state and no denied-route recovery. |
| Full `pnpm test:browser --retries=0` (candidate before review fixes) | 151 of 151 passed in 6.3 min. Includes all 11 shell regressions and the auth, recovery, roles, role restrictions, tenants, theme, logo, phone, technician, dispatch and reporting suites. |
| Full `pnpm test:browser --retries=0` (final tree) | See [Final rerun](#final-rerun). |

## Interactive and visual verification

The first session's replay covered:

- Dashboard at 320, 360, 390, 768, 1023, 1024, 1025, 1280, 1440 and 1920 CSS px, in Light and Dark.
- Drawer open and close, and the 1440 collapsed rail.
- The 24 px default font at 1023 and 1024.
- All nine role landings with a denied or unknown route and recovery to the landing page.
- The technician Call control, which measured 44 px.

On the candidate, document width equalled the viewport at every width. Escape closed every drawer and returned focus to the opener. Every role landed on its expected page.

**Matched pairs, exact baseline vs final candidate, same seed:**

- **Technician Today and job detail, Light, 390×900.** The content is identical. The only difference is the compact header's Open menu target, which grew from 40 to 44 px. The Call control is 44 px in both, with no overflow.
- **Administrator compact header, Dark, 390×844.** The first-session candidate had centered the tenant name because two `ml-auto` margins split the free space. This was fixed: the name is again right-aligned beside the theme control, 52 px from the right edge compared with 60 px at baseline, because the opener is wider.
- **Super Administrator compact header.** The baseline showed no scope. The candidate shows "Platform scope".
- **Seeded times.** These differ by capture time.

**Console and network.**

- **Expected.** Anonymous `/auth/refresh` 401s with their console messages.
- **Cancelled navigations.** `ERR_ABORTED` reads cancelled by route changes and context teardown. The single aborted `/dispatches` read came from the `dispatch` fixture, which is allowed. The Sales Agent made no `/dispatches` or `/crews` request, which the regression asserts.
- **Not observed.** No uncaught page exceptions and no other 4xx/5xx responses.

**Accessibility.**

- **Axe 4.14.1.** Found zero violations on drawer-320, drawer-390 and rail-1440. `aria-hidden-focus` was incomplete on both drawers because of the Radix focus guards around the modal Sheet. Keyboard checks confirmed that Tab and Shift+Tab stay inside the drawer.
- **Axe scope.** Axe sampled only these three states. The tenant menu, account menu, denied pages and branded tenants were not scanned.

## Independent review

1. **`phase03_reviewer` (first session).** A fresh-context reviewer compared the changes with the pinned registry and verified technician own-scope access. It reproduced a breakpoint mismatch with a 24 px default font and tested nested-menu Escape and focus return in an isolated Radix fixture. Fixes followed for scope wording, explicit CSS-pixel gates, wrapping and focus handoff on resize. A later browser run found invisible collapsed group labels intercepting pointer input, and hidden mobile tooltips intercepting Escape. Both were fixed before the continuation.
2. **Continuation reviewer.** A fresh general-purpose agent received the requirements and diff but not the implementer's conclusions. It ran provenance (12 passed), downloaded and hashed the registry, ran web lint and typecheck, and ran `shell-navigation.spec.ts` itself (11 of 11). It verified the following:
   - The permission gates across all roles.
   - Hook order.
   - Tooltips are mounted only on the collapsed desktop rail.
   - Hidden group labels use `display:none`.
   - Focus cleanup on resize.
   - The CSS and JS breakpoints agree.
   - The regression is not vacuous.

   It found **no P0 or P1 issues**. Its findings and their resolutions:
   - **P2: scope could read as a filter.** The prefix is now visible.
   - **P3: switcher lacked context.** Added `aria-describedby`, asserted in the spec.
   - **P3: Escape tested only from Close.** Escape is now pressed from a nav link.
   - **P3: rail never pointer-clicked.** A real pointer click on a collapsed rail link is now tested.
   - **P3: `aria-controls` missing on the rail toggle.** Not changed. The official primitive does not expose a stable sidebar id.

   The reviewer did not check Dark or branded visuals, or technician screens at 768–1023 px.
3. **Follow-up review.** See [Final rerun](#final-rerun).

## Final rerun

The final tree contains the review fixes.

| Check | Result |
| --- | --- |
| Web lint and typecheck | Passed after each review fix, including the final two-line scope label. |
| `pnpm test:browser --retries=0` | Passed 151 of 151 three times: 6.3 min before the review fixes, 6.4 min after them, and 7.2 min on the submitted tree with the two-line scope label. |
| `NEXT_PUBLIC_API_URL=http://localhost:3000 pnpm build` (as in CI) | Passed before the final label change. The hosted job rebuilds the submitted revision. |
| Interactive replay into `after-final/` | Same 10 widths, 24 px font and nine roles. Document width equalled the viewport throughout. Escape closed each drawer and returned focus. Every role reached its landing and recovered from its denied route. The technician Call control measured 44 px. Only the expected 401s and cancelled navigations, with no page exceptions. |

**Axe on settled drawers.** The replay's drawer-390 scan reported `color-contrast` at 3.81:1 because axe ran during the Sheet's opening fade. Every flagged node was the same 66.4% blend of `--sidebar-muted-foreground` `#9ca3af` over `#101723`, and the token itself is about 7:1. `settled-axe.cjs` waits for `document.getAnimations()` to finish. It found zero violations, with `aria-hidden-focus` incomplete, on three drawers:

- Administrator, Dark, 390.
- Administrator, Light, 320.
- Super Administrator, Dark, 390.

The computed credit color was `rgb(156, 163, 175)`. Results are in `after-final/settled-axe.json`.

**Follow-up review.** The continuation reviewer checked the review fixes and ran the shell spec (11 of 11). It found **no remaining P0 or P1 issues**. Its findings and their resolutions:

- **P2: the pointer click on Settings could not reach the old overlap.** The click now targets Collections, which sits directly above the Administration label. A mutation check put back the old transparent, pointer-receiving group label. Both rail tests then timed out. The retained trace shows the test hanging on the pointer hover over Reports, with Playwright logging that the hidden "Sales" group label "subtree intercepts pointer events". The test therefore catches the original defect. With the fix restored, it passes.
- **Scope label width.** On the same line, the visible prefix left only 22 px of a long tenant name at 320 CSS px. The prefix now sits on its own line above the name. With "Synthetic Connectivity Services for Long Tenant Names" selected, the name gets the full label width: 116, 156 and 186 px at 320, 360 and 390. It is truncated with the full name in its title. The two-line status is 32 px tall inside the 56 px header, with no document overflow. Screenshots are `after-final/scope-header-long-*.png`.
- **P3: a duplicate `tenant-switcher-description` id.** It exists briefly for a Super Administrator during the 1023→1024 exit animation, while the closing Sheet is still mounted. It is harmless and left as is.

## Remaining work and limitations

- **Hosted gates.** The standard Node 24 job and all seven Compose rehearsals on the final PR revision are tracked on the pull request.
- **Assistive technology and devices.** Screen readers, real phones and tablets, and touch hardware were not tested. Coverage is limited to Chromium emulation.
- **Axe gaps.** Axe was not run on the open tenant and account menus or on branded-tenant drawers. `aria-hidden-focus` remains incomplete under the Radix modal guards.
- **Assigned to later phases.** Module-specific Warehouse Setup reflow at 320 CSS px and SAR keyboard signing remain in 4E and 4D. Any change to signing semantics needs separate owner approval.
- **Next phase.** Phase 04 waits for owner direction after an owner-authorized Phase 03 merge and successful mandatory checks.
