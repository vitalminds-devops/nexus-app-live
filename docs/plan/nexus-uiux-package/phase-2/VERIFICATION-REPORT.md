# Nexus UI/UX Phase 02 verification

**Status** Locally verified on 14 December 2026, Asia/Manila. The owner authorized execution on 13 December. The final workflow run and owner handoff are recorded on the [Phase 02 pull request](https://github.com/vitalminds-devops/nexus-app-live/pulls?q=is%3Apr+head%3Afeat%2Fuiux-phase-02-components).

**Baseline and scope** `vitalminds-devops/nexus-app-live`, `main` at `0348dfbb79b5dbcb7971f24102476acc9214449b`, isolated branch `feat/uiux-phase-02-components`. The [approved audit](../phase-0/AUDIT-AND-REMEDIATION.md) assigns UX-01, UX-07 and UX-09–11. Superpowers guided scope review, isolation, test-first reproduction, debugging, independent review and verification.

## Entry verification

GitHub identified `nodexmon` as the merger of both prerequisite PRs, matching the owner authorization recorded for Phase 0. GitHub’s final Phase 01 PR head `4eb28202013e5a062e74b1b2fc770f56c76fa8e2` and squash `49e85b25aa9e2a1ecd08e4680875d929ae00e864` share tree `90c8d31694d1b41382095f7a9fc72431c312d291`. Both final prerequisite PR runs passed the standard check and seven Compose rehearsals. The Phase 01 merge and current baseline passed their main-branch checks. The two subsequent main commits only updated the kickoff prompt. [Phase 0 PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49055148990) · [Phase 01 PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49122483585) · [Phase 01 merge check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49124839930) · [Current main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49125173406)

## Reproduction and changes

| Finding | Baseline observation | Change |
|---|---|---|
| UX-01 and UX-10 | Jose Rizal’s row had zero keyboard actions. Closing the phone sheet or desktop panel returned focus to BODY. Edit and Close overlapped by 400 CSS px² at 390 px. | Named row action, one detail title, distinct header controls, and focus return to the originating row with a search fallback. Pointer row activation and access controls remain supported. |
| UX-07 | Three synthetic 503s led to an empty table without Retry. Reload restored seeded records. | Loading announcement and skeleton, query-local Retry with focus return, and official Empty composition for a successful empty read. |
| UX-09 | Hand-positioned password controls, raw styled selects, parallel picker results, local Switch styling and native service-address radios. | Input Group, inline official Combobox, Field and Native Select, Radio Group, existing Checkbox and pinned official Switch. |
| UX-11 | The neutral status label used dark gray in both themes, and Dispatch used a light-only hover surface. Consequential confirmations used generic Dialog. | Official Badge with semantic theme colors, semantic hover, keyset paging landmark, and Alert Dialog for tenant deactivation and usage reversal. |

## Environment and provenance

Windows, Node 24.23.0, pnpm 12.15.0, Next.js 16.4.6, shadcn 4.24.1, Playwright Chromium. The browser target was a production Next.js build and real Nexus API on local ports 3101/3100. PostgreSQL 19 on loopback port 55527 hosted `nexus_test_phase02` and `nexus_test_phase02_api` in a new UTF-8 cluster. Verified database identity with `current_database()`, `inet_server_port()`, the data directory and server encoding. Applied 20 repository migrations and used the repository’s synthetic Demo MSP fixture and phase-specific requests. Upload state was isolated. Local Docker was unavailable. Compose rehearsals use the existing hosted jobs.

[Registry manifest](../../../../apps/web/components.provenance.json) records the official URLs, upstream JSON byte hashes, generated source hashes and declared dependencies. Each body came from `pnpm --filter @nexus/web exec shadcn add <name> --view src/components/ui/<name>.tsx` using the pinned CLI and repo preset. The CLI resolves the official preset and aliases. The offline check accepts CRLF and an optional terminal newline, and rejects changed source. `@base-ui/react` 1.9.0 is the only new direct runtime dependency and is imported by the official Radix Nova Combobox. The lockfile adds its graph without updating unrelated dependencies. The picker uses its supported inline list inside Radix modal boundaries.

## Automated evidence

| Command | Observed result |
|---|---|
| `pnpm.cmd install --frozen-lockfile` | Baseline and Phase 02 passed using Node 24.23.0 and pnpm 12.15.0. |
| `pnpm.cmd test` | 69 unit tests passed across Shared and API. |
| `pnpm.cmd test:e2e` | 237 PostgreSQL API tests passed in 149.62 s on `nexus_test_phase02_api`. Fault-injection cases logged their expected exceptions. |
| `node --test .github/scripts/ui-provenance.test.mjs` | 11 passed, including existing source equality, normalization and drift rejection fixtures. |
| `pnpm.cmd lint`, `pnpm.cmd typecheck` | Workspace gates passed. The API linter reported warnings in unchanged files. Web ESLint also passed after the final frontend changes. |
| `pnpm.cmd build`, `pnpm.cmd --filter @nexus/web build` | The workspace production build passed. The web production build passed again after the final changes with `NEXT_PUBLIC_API_URL=http://localhost:3100`. |
| `pnpm.cmd --filter @nexus/web exec playwright test --config <evidence>/existing-servers.config.cjs` | Exercised all 140 cases in the isolated production build. The first full run had 139 passes and one reporting setup failure. The API used a different upload directory from the path in the existing reporting test. After aligning the API to `apps/api/.e2e-uploads`, the same case passed in 7.8 s with its persisted-failure and download assertions intact. See `resume-final-chromium.log` and `resume-reporting-storage-rerun.log`. |
| Baseline and follow-up focused Playwright | The original regressions exposed missing Customers row actions and loading announcement, the missing customer combobox role and the generic tenant dialog. The first focused green run passed 42 cases. The later cached-empty regression failed before the guard and passed after it. The final tenant pending and denial case passed. |
| `node --check` on the existing Compose smoke scripts | Eight passed. |

## Independent review

A fresh review agent, `phase02_reviewer`, independently matched all eight generated bodies and upstream hashes, ran web ESLint and TypeScript, verified the provenance fixtures, and sampled Native Select reflow in Chromium. It found hidden inline picker feedback, a stale Jose locator, a tenant confirmation race and a missing reversal focus destination. Changes keep the polite live region mounted, expose errors even with retained options, update role-based locators, serialize tenant activation actions, scope dismissal to the target and return focus to stable headings after reversal. Review also prompted an explicit mobile heading focus assertion, a controlled pending picker read and visible KYC access coverage. An earlier broader browser run exposed pointer interception from the portalled picker inside a Radix dialog. Inline composition restored pointer action in Business Center, Collections and recovery consumers.

The fresh reviewer `phase02_final_reviewer` inspected the tracked and new files, matched all eight pinned CLI outputs and both hashes per primitive, and ran provenance, ESLint and web TypeScript. The reviewer reproduced TanStack Query retaining `data: []` after a failed refetch and found a misplaced Pagination row in the design system. Chromium reproduced the cached-empty regression before the fix. Customers now shows Empty only for successful reads, and the design system heading and table were restored. The tenant test now holds the PATCH open, checks both disabled buttons, presses Escape and Enter, and verifies a single request. Follow-up review verified these changes and checked the shared Field layout in Chromium using final CSS. It identified no remaining code issues in the fixes.

## Visual and accessibility evidence

Reviewed 21 initial before/after pairs and eight follow-up pairs from a fresh baseline build. Artifacts are under `%TEMP%/nexus-uiux-phase02-evidence/`. The original captures are in `before/`, `after/`, `before-consumers/` and `after-consumers/`. `before-layout/` and `after-layout/` replace the original mismatched loading and settled Collections captures and show matched toolbar states at 390 and 1440 CSS px.

| Views | Comparison |
|---|---|
| Login and Customers | The password toggle remains inside the input with the same label and sign-in layout. Dark mode displays a readable Prospect badge. The 390 px sheet gives Edit and Close separate positions and a visible heading focus outline. The desktop Viewer keeps the read-only details and loses neither columns nor content. The error state displays Retry in place and recovered data matches the seeded rows. |
| Business Center picker | The Dark result appears below the search inside the modal. Committing the customer reveals the same fields, with the Change control visibly focused. The default Started time follows each seed and capture time. |
| Sales, Job orders, Outages and Settings | Native selects are compact with consistent chevrons. Table columns, action positions and status labels remain visible in the sampled states. Seeded job timestamps and last-login values differ by capture time. |
| Reports, Dashboard and Collections | Initial migration made Reports fields full width. The shared Field correction restored intrinsic widths in flex toolbars. A fresh matching replay verified aligned desktop inputs and actions, equivalent mobile wrapping and zero document overflow for Reports, Dashboard, Payments and IBAS imports. Payments and IBAS retain their pre-existing scrollable table region on mobile. |
| Tenants and Warehouse | The Dark confirmations keep their consequence text and explicit Cancel, with a disabled reversal until a reason is entered. Delivery, transfer and usage controls fit at 390 px, with existing table-region scrolling. Date and label spacing changed with the official Field and Native Select. |

Interactive replay measured 400 CSS px² of Edit/Close overlap at baseline and 0 after the change. Dismissing the phone sheet or desktop panel returned focus to Jose Rizal’s row button. Retry recovered the same customer list after three controlled 503s. The console errors matched the expected anonymous refresh 401s and controlled 503s. No uncaught page exceptions or unexpected failed requests were observed. Search samples were 111 to 94 ms on the phone and 144 to 111 ms on desktop. These are individual replay timings.

Axe 4.14.1 found zero violations across the five sampled states. The picker left `aria-hidden-focus` incomplete for the Radix focus guards and the hidden background shell, and `color-contrast` incomplete for text overlapped by the modal. The expanded replay found an exposed inline option and active descendant while keyboard focus stayed in the combobox. All 14 subsequent Tab stops stayed inside the modal and outside hidden subtrees. The final replay is in `after-final-checked/observations.json`. The sampled Dark option text over the measured dialog surface was 12.98:1. These checks cover the sampled modal, with screen-reader and broader theme coverage tracked in later phases.

See the [coverage ledger](COVERAGE.md) and [acceptance checklist](ACCEPTANCE-CHECKLIST.md).

## Remaining work

Sidebar layout and drawer behavior remain assigned to Phase 03. SAR field-specific controls and a separately approved accessible signature design remain assigned to Phase 4D. Existing near-threshold tenant primary hover contrast and cross-module accessibility coverage remain in the applicable later slices. Owner acceptance is recorded by an authorized merge after all eight hosted jobs pass on the submitted head. The [pull request](https://github.com/vitalminds-devops/nexus-app-live/pulls?q=is%3Apr+head%3Afeat%2Fuiux-phase-02-components) carries the exact head, workflow outcome and handoff.
