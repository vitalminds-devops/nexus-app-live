# Nexus UI/UX Phase 07 coverage ledger

Audit revision `32171b3b336158992cd3b8520dfecf5fbc7d472f`. Route files and scope were reconciled against the App Router tree, shared permissions, and each applicable phase report. See the [Phase 0 ledger](../phase-0/COVERAGE.md), [Phase 05 reconciliation](../phase-5/COVERAGE.md) and [verification report](VERIFICATION-REPORT.md).

## Inventory and scope

44 tracked page files comprise one root entry, two auth pages, 32 signed-in Nexus pages and nine VeriFi pages. The signed-in count includes the catch-all and `/no-access`. Error and not-found boundaries are separate files. The VeriFi admin catch-all serves Overview, Review and Reports. Drawer, account/tenant menus, module tabs and job-order sheets are interactions inside these routes.

| Coverage ID | Routes, roles and interactions | Repository evidence and residual scope |
| --- | --- | --- |
| R01, R26 | Dashboard and Reports. Administrator, platform and restricted roles. Role-specific panels, period, report polling and private workbook | `reporting.spec.ts` and reporting API E2E verify totals, exports, failed jobs and authenticated read-back. Live Ready/Failed announcements remain open. |
| R02 | Customers. Administrator and Viewer, keyboard row and sheet, details, KYC, query states and pagination | `component-compliance.spec.ts`, `pipeline.spec.ts`, `sales.spec.ts`. Compare the phone sheet with Phase 0. Partial cross-product of widths, roles and KYC actions. |
| R03–R05 | Pipeline, job orders, Dispatch and Crews. Sales Agent, Sales Support, Dispatch, Administrator, Viewer and Technician own-scope | `pipeline.spec.ts`, `sales.spec.ts`, `job-orders-dispatch.spec.ts`, `dispatch.spec.ts` and job-order API E2E exercise move/hold, stale saves, crew assignment, board order, filters and persistence. See 04B/04C for UI-state limitations. |
| R06–R15 | Stock, Setup, Serials & reels, Deliveries, New delivery, New transfer, Movements, Usage, Recoveries, staff Tool declarations | Inventory Staff and Administrator share authorized warehouse entry. Separate tests cover setup tabs, cursor paging, evidence, adjustments, delivery/transfer and reversal. Matched 320 px Setup replay focused Tools and brought it into view. Preserving local scroll while editing or rerendering every list is outside the sampled interactions. |
| R16–R21, R25 | Communication logs, CX, Outbound, Inquiries, Surveys, Business center Recoveries and Outages | BC Officer for workflow, Administrator for render, and Inventory Staff for persisted recovery. `business-center*.spec.ts` and API E2E cover linked Dispatch, callbacks, nine ratings, recovery and outage states. No staff operational acceptance is inferred. |
| R22–R24 | Payments, Reconciliation and IBAS. Administrator, BC Officer, Viewer, restricted roles and platform scope | `collections*.spec.ts` and Collections API E2E cover separate sign-off roles, refused writes, exact decimals, imports, evidence and read-back. Finance approval remains open. |
| R27–R28 | Settings and Tenants. Administrator, platform administrator, Viewer denial and restricted navigation | `settings-ux.spec.ts`, `foundation-users.spec.ts`, `foundation-tenants.spec.ts`, `reference-data.spec.ts`, `role-restrictions.spec.ts`, `tenant-logo.spec.ts` and `theme.spec.ts`. Reference editor dependent-read behavior remains a separate check. |
| R29–R31 | Root redirect, Login and Change password, password recovery through an administrator | `foundation-auth.spec.ts`, `foundation-users.spec.ts`, `auth-forms.spec.ts` and `theme.spec.ts`. Reference screenshot is the 360 px invalid login. |
| R32–R33 | Technician Today, Tools and job sheet SAR, own-scope and staff PDF access | `technician.spec.ts`, `tool-declarations.spec.ts`, `field-sar.spec.ts`, `offline-sar.spec.ts` and `sar.spec.ts`. Signed report, offline cache and replay, crew visibility, and refusal paths remain covered by the established suites. Keyboard-only signing remains an owner-approved restriction. |
| R34–R36 | Denied routes, no-access, fallback, render error, responsive shell, drawers and overlays | `foundation-recovery.spec.ts` and `shell-navigation.spec.ts`; role gates also assert suppressed reads on denied Settings/Dispatch. Test the supported breakpoint and menu focus in Chromium. Open-menu accessibility and broader assistive coverage remain open. |
| V01–V09 | VeriFi Home, Jobs, History, Validation, Profile, Administration, dynamic job detail, Capture and SAR | Five existing `verifi-*.spec.ts` suites cover synthetic technician and administration flows, including dynamic routes, offline sync and denied access. Decision 0013 and the approved light-only exception govern scope. The targeted run visited a dynamic job, saved a site-condition change and read it back after reload. It reached the Capture heading and SAR notice with the simulated phone. Physical capture and live AI remain open. |

The grouped visits share the same authenticated shell and viewport. A page heading and width establish the route render and reflow sample. They establish neither an authorized mutation nor all tab, data and recovery states. Different tenant scopes, actor permissions and signed-field paths rely on their own explicit cases. The full browser and API runs exercise the existing tests listed above.

## Findings from Phase 0

| Finding | Disposition on this revision |
| --- | --- |
| UX-01 | Customer row has a named keyboard action. Sales/Job orders queue has the same affordance with a sheet and return-focus coverage in 04B/04C. Cross-role detail and KYC permutations remain sampled. |
| UX-02 | Supported mobile drawer exposes keyboard dismissal and focus return below 1024 px. Open account-menu axe results require separate disposition. |
| UX-03 | Semantic pairs replaced original login/sidebar contrast failures. Tenant branded hover and broader state checks have Phase 05 evidence. Full manual contrast across all states remains open. |
| UX-04 | Setup nested tabs scroll inside their strip. Phase 05 added named table regions where wide read-only tables overflow. |
| UX-05 | Owner kept handwritten engineer and customer signatures. Offline restoration and correction have regression evidence. Keyboard-only signing is still unavailable pending business approval of an accessible signing workflow. |
| UX-06 | Settings and Dispatch gate reads and provide role-appropriate recovery. The device or shell only hides unavailable actions. The server enforces access. Technician job orders keep their own-scope grant. |
| UX-07 | Customers distinguish loading, failed and empty reads. Confirmed earlier recoveries in other modules are tested by slice. Settings dependent reference options reproduced a P1 failure in the browser. See F07-01. On re-verification, an untouched Edit save kept the stored team. |
| UX-08 | Light, Dark and System remain on auth and the staff shell. VeriFi retains the owner-approved light-only policy. |
| UX-09 | All 28 installed primitives match pinned Radix Nova previews. The seven approved exceptions remain in the reviewed tree. Styled native navigation buttons and governance enforcement gaps remain visible in review. |
| UX-10 | Customer edit and dismiss targets have distinct hit areas in the existing regression. The 390 px replay measured zero overlap and confirmed return focus on current main. |
| UX-11 | Slice coverage includes stale states, retries, forms, consequential confirmations and cursor paging. Residual candidates include missing focus after scope Retry and report status announcements. |
| UX-12 | Decision 02 is implemented in the staff shell at 1024 CSS px. Existing tests cover the drawer, desktop rail and breakpoint resize focus. |

## Baseline gap reconciliation

| Phase 0 gap | Disposition |
| --- | --- |
| G01–G06 | Historical hosted prerequisite checks and a new exact baseline replay for login, Dashboard, Warehouse Setup and Customers. Original host-local Phase 0 artifact retention directory was absent on this host. Recaptures are new evidence. |
| G07–G10 | Theme, row focus, shell and isolation are covered by targeted existing suites and a sampled browser matrix. Cold and pending states must retain separate observations. |
| G11–G18 | Prior slice evidence and current full suites remain the main data for workflows and state permutations. Current observations are credited only to their tested route, role, fixture and state. |
| G19 | Manifest, live upstream bytes, dependencies and pinned preview all matched all 28 installed primitives. No dependency upgrade was tested or needed for this audit. |
| G20 | Docker was unavailable locally. The required seven hosted rehearsals ran on prerequisite PRs. Production storage and cutover remain separate. |
| G21 | Chromium checks provide selected reflow, keyboard and axe observations. Physical devices, native Safari and comprehensive assistive technology and all-state WCAG checks remain open. Prior Firefox/WebKit/NVDA samples retain their own scope. |
| G22–G24 | This audit records independent reconciliation, reviewer findings and hosted/static durations. Earlier owner merge events retain final approval. Observed durations do not establish like-for-like application performance improvement. |
