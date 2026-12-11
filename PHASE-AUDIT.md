# Nexus Phase 1–7 verification

Audited commit `999eeb3ab07be86e1a013a1a2a34713cf431afef` on 11 December 2026. Sign-off is withheld. The source and test suites were preserved.

| Phase | Current development scope |
|---|---|
| 1 | Incomplete |
| 2 | Incomplete |
| 3 | Incomplete |
| 4 | Complete |
| 5 | Incomplete |
| 6 | Incomplete |
| 7 | Incomplete |

## Scope and execution

The [roadmap](docs/plan/MIGRATION-PLAN.md#L3) explicitly labels the migration details as the earlier rollout. The [current progress report](docs/plan/PROGRESS-REPORT.md#L7) specifies a clean first tenant. Phase totals above cover development for that scope. The original migration deliverables are assessed separately below. Previous CI and historical browser results were excluded from local counts.

The roadmap defines [foundation](docs/plan/MIGRATION-PLAN.md#L31), [sales](docs/plan/MIGRATION-PLAN.md#L41), [field execution](docs/plan/MIGRATION-PLAN.md#L51), [warehouse](docs/plan/MIGRATION-PLAN.md#L61), [Business Center](docs/plan/MIGRATION-PLAN.md#L71), [collections](docs/plan/MIGRATION-PLAN.md#L83) and [reporting](docs/plan/MIGRATION-PLAN.md#L95). The [UI screen contract](docs/plan/WEB-UI.md#L64), [repository rules](CLAUDE.md), [API instructions](apps/api/AGENTS.md), [web instructions](apps/web/AGENTS.md), [architectural decisions](docs/decisions), and the below feature specifications supplement the roadmap.

[2026-11-23-ui-4-warehouse-design](<docs/superpowers/specs/2026-11-23-ui-4-warehouse-design.md#L1>), [2026-11-24-warehouse-browser-tests-design](<docs/superpowers/specs/2026-11-24-warehouse-browser-tests-design.md#L1>), [2026-11-24-warehouse-usage-tab-design](<docs/superpowers/specs/2026-11-24-warehouse-usage-tab-design.md#L1>), [2027-02-09-phase-3-sar-design](<docs/superpowers/specs/2027-02-09-phase-3-sar-design.md#L1>)

The current customer screens and activation account update supersede the early Phase 2 open item. UI-5/6/8 and their browser tests supersede the early web-UI status notes. The [UI implementation note](docs/plan/WEB-UI.md#L5) expressly adopts keyboard reorder controls. The [SAR decision](docs/superpowers/specs/2027-02-09-phase-3-sar-design.md#L36) chooses the tenant folio and defers detailed OSP fields. NAP/map/geocoding, XLSX IBAS uploads and the specified legacy reports are expressly deferred in the [progress report](docs/plan/PROGRESS-REPORT.md#L37).

| Command or environment | Local result |
|---|---|
| Installed pnpm workspace, shared build, Prisma generate | pnpm 12.15.0, Node 26.13.0, PostgreSQL 19 on Windows. Used existing dependencies. README specifies Node 24 and Compose uses PostgreSQL 18.1. Docker absent. Compose and MinIO deployment are **Unverified**. |
| `pnpm.cmd build` | Passed on sequential retry, including web production routes. Initial concurrent Prisma generation encountered EBUSY. |
| `pnpm.cmd lint` / `pnpm.cmd typecheck` | Both passed. Clean lint rerun exited 0 with 30 API warnings (28 class-instance spread and two sort-comparator warnings). Shared, API and web type checks passed. |
| `pnpm.cmd test` | API unit tests, 8 files, 61 passed, 0 failed or skipped. |
| `pnpm.cmd test:e2e` | 12 files, 159 passed, 0 failed or skipped. Real Nest HTTP boundary, Prisma, PostgreSQL and migrations. The [test setup](apps/api/test/helpers.ts#L24) substitutes in-memory private storage. |
| `pnpm.cmd test:browser` | 98 passed, 0 failed, 0 skipped, 0 retries reported. One Chromium worker, 9.1 minutes. |

Started a disposable cluster with initdb, pg_ctl and createdb, bound to 127.0.0.1 on port 56437. Overrode TEST_DATABASE_URL for both suites. API and browser suites ran sequentially against nexus_test. Playwright builds and starts the actual web and API at 3101/3100, uses local private uploads, signs in through the form and seeds through the [fixture](apps/web/e2e/support.ts#L26). The independent manual browser run used ports 3211/3210 and nexus_test_manual in the same cluster.

The manual sales-agent session created Audit Prospect through Pipeline → New lead. The browser observed 201 for both customer and lead creation. Reload rotated the session and returned the persisted lead. Close deal returned 200, opened the new job and fetched its history. The open lead disappeared and verification count became one. A separate admin session moved that JO through verification, validation and confirmation with three real transition requests and reloads. Repository browser tests do not preserve this cross-role regression.

### Additional browser observations

| Journey | Observed result |
|---|---|
| First tenant and user setup | A platform administrator created a tenant, checked the low-contrast colour rejection, and reopened the saved timezone, brand colour and service-area selection after reload. A tenant administrator created a technician and reset the password through Settings. The technician signed in with the issued password, changed it on the forced-change screen and landed on Today. |
| KYC-gated sale | Admin configured a plan requiring an ID. Close deal was disabled while the ID was missing. The first upload returned 500 because the local-storage adapter rejected the Windows short-name path for the temporary uploads directory. After restarting the dedicated API with the canonical directory path, the same form uploaded successfully (201), displayed its private download control and closed the deal (200). A read-only database query confirmed exactly one FOR_VERIFICATION job for this customer. A diagnostic text dump after the successful assertions matched two main elements and errored. |
| Dispatch handoff | The seeded crew had no additional member. Dispatch received HTTP 400 and saw the roster validation message. Dispatch then created a crew with a leader and member (201), assigned the same sales-originated job (200), and the member saw the prospect on Today. |
| Board persistence | Dispatch grouped two jobs into the same municipality, moved the first down and reloaded. Both the group and reversed order persisted. |
| Board read failure | In a separate browser probe, only the dispatch-list GET was intercepted. Three simulated 503 responses exhausted the client retries. The board showed its shell with no error message or recovery control. The query renders loading and populated/empty data only. Add a browser test that asserts a visible error and a successful subsequent reload. [Board query and rendering](apps/web/src/components/dispatch-board.tsx#L47) |
| Activation | Dispatch supplied completion, activation, NAP, port, serials, account and order details on the same job. The transition returned 200. After reload the job was Activated and Customers listed its new account number. |
| Tool catalogue | Inventory created a tool with quantities. The API returned 201. Returning to Setup → Tools after reload showed the saved count. |
| BC recovery | The officer’s navigation offered communication logs, ADS/PDS, surveys, CX and inquiries. No recovery control was present. Opening Warehouse → Recoveries directly displayed Page not found. [BC navigation](apps/web/src/app/(app)/business-center/layout.tsx#L11) |

Repository browser tests used the production Next build. The additional sessions used Next dev, Chromium, the built API and separately seeded data. A manual pass demonstrates current wiring. A row can still be Incomplete when its listed integration regression lacks a repository test or another acceptance condition fails.

## Requirement evidence

Each screen links to its specification. HTTP references point to individual assertions or their enclosing test. Browser references point to the exercised controls and observable result. Phase 1’s non-screen scaffold includes [workspace scripts](package.json), [Compose](docker-compose.yml), [migrations](apps/api/prisma/migrations), [CI](.github/workflows/ci.yml), [shared permissions](packages/shared/src) and [server tenant scoping](apps/api/src/common/tenant-scope.ts). Local app startup and migrations passed.

### Phase 1

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Login, logout, refresh rotation, reuse, lockout, rate limiting](<docs/plan/WEB-UI.md#L68>) | [login](<apps/web/src/app/(auth)/login/page.tsx#L16>) → [HTTP](<apps/api/src/auth/auth.controller.ts#L26>) → [auth.service](<apps/api/src/auth/auth.service.ts#L37>) | [auth L49](<apps/api/test/auth.e2e-spec.ts#L49>), [auth L81](<apps/api/test/auth.e2e-spec.ts#L81>), [auth L91](<apps/api/test/auth.e2e-spec.ts#L91>), [auth L110](<apps/api/test/auth.e2e-spec.ts#L110>), [auth L123](<apps/api/test/auth.e2e-spec.ts#L123>) | [roles L37](<apps/web/e2e/roles.spec.ts#L37>) | HTTP and listed browser tests passed. **Incomplete** | Login exercised through shared signIn. Lockout messaging and explicit logout lack a browser regression. |
| [First-login and voluntary password changes](<docs/plan/WEB-UI.md#L69>) | [change-password](<apps/web/src/app/(auth)/change-password/page.tsx#L16>) → [HTTP](<apps/api/src/auth/auth.controller.ts#L26>) → [auth.service](<apps/api/src/auth/auth.service.ts#L37>) | [auth L130](<apps/api/test/auth.e2e-spec.ts#L130>), [tenancy L94](<apps/api/test/tenancy.e2e-spec.ts#L94>) | — | HTTP passed. No dedicated repository browser test. **Incomplete** | From the one-time password screen assert validation, successful change, session restoration and rejection of the old password. |
| [Role navigation, session, tenant switch, logo, narrowed access](<docs/plan/WEB-UI.md#L70>) | [app-shell](<apps/web/src/components/app-shell.tsx#L15>) → [HTTP](<apps/api/src/role-restrictions/role-restrictions.controller.ts#L59>) | [auth L152](<apps/api/test/auth.e2e-spec.ts#L152>), [tenancy L144](<apps/api/test/tenancy.e2e-spec.ts#L144>), [tenancy L177](<apps/api/test/tenancy.e2e-spec.ts#L177>) | [roles L57](<apps/web/e2e/roles.spec.ts#L57>), [role-restrictions L34](<apps/web/e2e/role-restrictions.spec.ts#L34>), [tenant-logo L22](<apps/web/e2e/tenant-logo.spec.ts#L22>) | HTTP and listed browser tests passed. **Complete** | — |
| [403, 404 and application error recovery](<docs/plan/WEB-UI.md#L71>) | [fallback](<apps/web/src/app/(app)/[...slug]/page.tsx#L12>) | [auth L152](<apps/api/test/auth.e2e-spec.ts#L152>) | [roles L65](<apps/web/e2e/roles.spec.ts#L65>) | HTTP and listed browser tests passed. **Incomplete** | Denied routes have a catch-all. No custom app error boundary was found. Trigger a render error and assert a working return to the landing page. |
| [User create, edit, reset, deactivate and tenant isolation](<docs/plan/WEB-UI.md#L143>) | [users-panel](<apps/web/src/components/users-panel.tsx#L27>) → [HTTP](<apps/api/src/users/users.controller.ts#L7>) → [users.service](<apps/api/src/users/users.service.ts#L42>) | [tenancy L38](<apps/api/test/tenancy.e2e-spec.ts#L38>), [tenancy L94](<apps/api/test/tenancy.e2e-spec.ts#L94>), [tenancy L109](<apps/api/test/tenancy.e2e-spec.ts#L109>), [tenancy L118](<apps/api/test/tenancy.e2e-spec.ts#L118>), [tenancy L127](<apps/api/test/tenancy.e2e-spec.ts#L127>) | — | HTTP passed. No dedicated repository browser test. **Incomplete** | Create and reset through Settings, sign in with the issued password and prove deactivation ends access. |
| [Tenant creation, settings, branding, service area and isolation](<docs/plan/WEB-UI.md#L146>) | [tenant-settings-panel](<apps/web/src/components/tenant-settings-panel.tsx#L18>) → [HTTP](<apps/api/src/tenants/tenants.controller.ts#L13>) → [tenants.service](<apps/api/src/tenants/tenants.service.ts#L14>) | [tenancy L59](<apps/api/test/tenancy.e2e-spec.ts#L59>), [tenancy L70](<apps/api/test/tenancy.e2e-spec.ts#L70>), [tenancy L86](<apps/api/test/tenancy.e2e-spec.ts#L86>), [locations L78](<apps/api/test/locations.e2e-spec.ts#L78>) | [tenant-logo L22](<apps/web/e2e/tenant-logo.spec.ts#L22>), [roles L57](<apps/web/e2e/roles.spec.ts#L57>) | HTTP and listed browser tests passed. **Incomplete** | Create a tenant in Tenants, change timezone, area and colour and assert the saved values after switching away and back. |
| [Customer and JO core, history, allowed moves, own scope, concurrent numbering](<docs/plan/WEB-UI.md#L88>) | [job-order-sheet](<apps/web/src/components/job-order-sheet.tsx#L119>) → [HTTP](<apps/api/src/job-orders/job-orders.controller.ts#L8>) → [job-orders.service](<apps/api/src/job-orders/job-orders.service.ts#L21>) | [job-orders L112](<apps/api/test/job-orders.e2e-spec.ts#L112>), [job-orders L193](<apps/api/test/job-orders.e2e-spec.ts#L193>), [job-orders L222](<apps/api/test/job-orders.e2e-spec.ts#L222>), [job-orders L261](<apps/api/test/job-orders.e2e-spec.ts#L261>), [job-orders L295](<apps/api/test/job-orders.e2e-spec.ts#L295>) | [new-job-order L22](<apps/web/e2e/new-job-order.spec.ts#L22>), [job-order-records L35](<apps/web/e2e/job-order-records.spec.ts#L35>) | HTTP and listed browser tests passed. **Complete** | — |

### Phase 2

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Customer list, detail, account terms, identity, service area and post-activation account number](<docs/plan/WEB-UI.md#L77>) | [customers](<apps/web/src/app/(app)/customers/page.tsx#L30>) → [HTTP](<apps/api/src/customers/customers.controller.ts#L7>) → [customers.service](<apps/api/src/customers/customers.service.ts#L15>) | [sales L97](<apps/api/test/sales.e2e-spec.ts#L97>), [locations L58](<apps/api/test/locations.e2e-spec.ts#L58>), [job-orders L212](<apps/api/test/job-orders.e2e-spec.ts#L212>) | [new-job-order L85](<apps/web/e2e/new-job-order.spec.ts#L85>) | HTTP and listed browser tests passed. **Incomplete** | Edit terms and activate through the UI. Reload customer detail and assert the new account number and terms. |
| [Lead capture, edit, owner, ISP, close deal with KYC and private files](<docs/plan/WEB-UI.md#L78>) | [sales](<apps/web/src/app/(app)/sales/page.tsx#L52>) → [HTTP](<apps/api/src/leads/leads.controller.ts#L7>) → [leads.service](<apps/api/src/leads/leads.service.ts#L17>) | [sales L121](<apps/api/test/sales.e2e-spec.ts#L121>), [sales L130](<apps/api/test/sales.e2e-spec.ts#L130>), [sales L149](<apps/api/test/sales.e2e-spec.ts#L149>), [sales L161](<apps/api/test/sales.e2e-spec.ts#L161>), [sales L178](<apps/api/test/sales.e2e-spec.ts#L178>) | — | HTTP passed. No dedicated repository browser test. **Incomplete** | Submit a lead with a required document. Assert close is blocked before upload and exactly one verification JO appears after close and reload. External agent and alternative service address lack close-deal inputs. |
| [Verification, OMD and CX queues, counts, holds and permissions](<docs/plan/WEB-UI.md#L80>) | [job-order-queue](<apps/web/src/components/job-order-queue.tsx#L41>) → [HTTP](<apps/api/src/job-orders/job-orders.controller.ts#L8>) → [job-orders.service](<apps/api/src/job-orders/job-orders.service.ts#L21>) | [job-orders L112](<apps/api/test/job-orders.e2e-spec.ts#L112>), [job-orders L233](<apps/api/test/job-orders.e2e-spec.ts#L233>), [job-orders L251](<apps/api/test/job-orders.e2e-spec.ts#L251>), [job-orders L275](<apps/api/test/job-orders.e2e-spec.ts#L275>) | — | HTTP passed. No dedicated repository browser test. **Incomplete** | Move a real lead-created JO across roles. Verify queue counts, hold persistence and removal from the previous queue. |
| [Plans, sources, sales teams, external agents, ISP and workforce pickers](<docs/plan/WEB-UI.md#L82>) | [reference-data-panel](<apps/web/src/components/reference-data-panel.tsx#L343>) → [HTTP](<apps/api/src/reference-data/reference-data.controller.ts#L29>) → [reference-data.service](<apps/api/src/reference-data/reference-data.service.ts#L50>) | [sales L61](<apps/api/test/sales.e2e-spec.ts#L61>), [sales L75](<apps/api/test/sales.e2e-spec.ts#L75>), [sales L86](<apps/api/test/sales.e2e-spec.ts#L86>) | [reference-data L22](<apps/web/e2e/reference-data.spec.ts#L22>), [reference-data L71](<apps/web/e2e/reference-data.spec.ts#L71>) | HTTP and listed browser tests passed. **Incomplete** | Select an external agent and ISP from the configured catalogue on a new lead and assert the persisted associations. |

### Phase 3

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Field outcome rules, required dates, NAP and serials](<docs/plan/WEB-UI.md#L89>) | [transition-dialog](<apps/web/src/components/transition-dialog.tsx#L35>) → [HTTP](<apps/api/src/job-orders/job-orders.controller.ts#L8>) → [job-orders.service](<apps/api/src/job-orders/job-orders.service.ts#L21>) | [job-orders L206](<apps/api/test/job-orders.e2e-spec.ts#L206>), [job-orders L212](<apps/api/test/job-orders.e2e-spec.ts#L212>), [dispatch L181](<apps/api/test/dispatch.e2e-spec.ts#L181>) | [sar L20](<apps/web/e2e/sar.spec.ts#L20>) | HTTP and listed browser tests passed. **Incomplete** | SAR browser test transitions by direct HTTP. Submit field result in its dialog and verify missing fields, history and terminal state after reload. |
| [For-dispatch queue, crew management, assignment and attempt roster](<docs/plan/WEB-UI.md#L90>) | [crews-panel](<apps/web/src/components/crews-panel.tsx#L26>) → [HTTP](<apps/api/src/dispatch/dispatch.controller.ts#L8>) → [dispatch.service](<apps/api/src/dispatch/dispatch.service.ts#L41>) | [dispatch L60](<apps/api/test/dispatch.e2e-spec.ts#L60>), [dispatch L73](<apps/api/test/dispatch.e2e-spec.ts#L73>), [dispatch L96](<apps/api/test/dispatch.e2e-spec.ts#L96>), [dispatch L111](<apps/api/test/dispatch.e2e-spec.ts#L111>) | — | HTTP passed. No dedicated repository browser test. **Incomplete** | Preserve the manually verified crew assignment in a browser regression. Sign in as a member and assert the assigned job appears on Today. |
| [Sequence, municipality grouping, monitoring and remark classifications](<docs/plan/WEB-UI.md#L91>) | [dispatch-board](<apps/web/src/components/dispatch-board.tsx#L39>) → [HTTP](<apps/api/src/dispatch/dispatch.controller.ts#L8>) → [dispatch.service](<apps/api/src/dispatch/dispatch.service.ts#L41>) | [dispatch L96](<apps/api/test/dispatch.e2e-spec.ts#L96>), [dispatch L144](<apps/api/test/dispatch.e2e-spec.ts#L144>) | [job-order-records L35](<apps/web/e2e/job-order-records.spec.ts#L35>) | HTTP and listed browser tests passed. **Incomplete** | The manual reorder passed. Add regression assertions for restored order and a visible error after the dispatch list fails. Up/down is the documented keyboard replacement for drag. |
| [Dispatch attempts, contact logs, JO attachments, modem pull-out](<docs/plan/WEB-UI.md#L93>) | [job-order-records](<apps/web/src/components/job-order-records.tsx#L45>) → [HTTP](<apps/api/src/job-orders/job-order-records.controller.ts#L11>) → [job-order-records.service](<apps/api/src/job-orders/job-order-records.service.ts#L13>) | [dispatch L168](<apps/api/test/dispatch.e2e-spec.ts#L168>), [dispatch L193](<apps/api/test/dispatch.e2e-spec.ts#L193>), [dispatch L219](<apps/api/test/dispatch.e2e-spec.ts#L219>) | [job-order-records L35](<apps/web/e2e/job-order-records.spec.ts#L35>), [job-order-records L49](<apps/web/e2e/job-order-records.spec.ts#L49>), [job-order-records L70](<apps/web/e2e/job-order-records.spec.ts#L70>), [job-order-records L97](<apps/web/e2e/job-order-records.spec.ts#L97>) | HTTP and listed browser tests passed. **Complete** | — |
| [Create standard, instant-install and OSP orders](<docs/plan/WEB-UI.md#L94>) | [new-job-order](<apps/web/src/components/new-job-order.tsx#L46>) → [HTTP](<apps/api/src/job-orders/job-orders.controller.ts#L8>) → [job-orders.service](<apps/api/src/job-orders/job-orders.service.ts#L21>) | [job-orders L167](<apps/api/test/job-orders.e2e-spec.ts#L167>), [job-orders L187](<apps/api/test/job-orders.e2e-spec.ts#L187>) | [new-job-order L22](<apps/web/e2e/new-job-order.spec.ts#L22>), [new-job-order L55](<apps/web/e2e/new-job-order.spec.ts#L55>), [new-job-order L101](<apps/web/e2e/new-job-order.spec.ts#L101>) | HTTP and listed browser tests passed. **Complete** | — |
| [Technician Today, mobile detail and field evidence](<docs/plan/WEB-UI.md#L95>) | [today](<apps/web/src/app/(app)/today/page.tsx#L22>) → [HTTP](<apps/api/src/dispatch/dispatch.controller.ts#L8>) → [dispatch.service](<apps/api/src/dispatch/dispatch.service.ts#L41>) | [dispatch L125](<apps/api/test/dispatch.e2e-spec.ts#L125>), [dispatch L203](<apps/api/test/dispatch.e2e-spec.ts#L203>) | [technician L21](<apps/web/e2e/technician.spec.ts#L21>), [technician L36](<apps/web/e2e/technician.spec.ts#L36>) | HTTP and listed browser tests passed. **Complete** | — |
| [Signed SAR, corrections, private PDF, eligibility and material prefill](<docs/plan/WEB-UI.md#L96>) | [job-order-sar](<apps/web/src/components/job-order-sar.tsx#L18>) → [HTTP](<apps/api/src/job-orders/sar.controller.ts#L16>) → [sar.service](<apps/api/src/job-orders/sar.service.ts#L64>) | [sar L157](<apps/api/test/sar.e2e-spec.ts#L157>), [sar L197](<apps/api/test/sar.e2e-spec.ts#L197>), [sar L222](<apps/api/test/sar.e2e-spec.ts#L222>), [sar L253](<apps/api/test/sar.e2e-spec.ts#L253>), [sar L282](<apps/api/test/sar.e2e-spec.ts#L282>) | [sar L20](<apps/web/e2e/sar.spec.ts#L20>) | HTTP and listed browser tests passed. **Complete** | — |

### Phase 4

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Stock summary, ledger, balances and location views](<docs/plan/WEB-UI.md#L107>) | [warehouse](<apps/web/src/app/(app)/warehouse/page.tsx#L34>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L139](<apps/api/test/warehouse.e2e-spec.ts#L139>), [warehouse L315](<apps/api/test/warehouse.e2e-spec.ts#L315>), [warehouse L383](<apps/api/test/warehouse.e2e-spec.ts#L383>) | [stock L20](<apps/web/e2e/stock.spec.ts#L20>), [stock L28](<apps/web/e2e/stock.spec.ts#L28>), [movements L28](<apps/web/e2e/movements.spec.ts#L28>) | HTTP and listed browser tests passed. **Complete** | — |
| [Units, categories, locations, material lifecycle and tools](<docs/plan/WEB-UI.md#L108>) | [warehouse/setup](<apps/web/src/app/(app)/warehouse/setup/page.tsx#L91>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L100](<apps/api/test/warehouse.e2e-spec.ts#L100>), [tool-declarations L53](<apps/api/test/tool-declarations.e2e-spec.ts#L53>) | [setup L28](<apps/web/e2e/setup.spec.ts#L28>), [setup L49](<apps/web/e2e/setup.spec.ts#L49>), [setup L71](<apps/web/e2e/setup.spec.ts#L71>) | HTTP and listed browser tests passed. **Complete** | — |
| [Serial and reel search, filters and lookup](<docs/plan/WEB-UI.md#L109>) | [warehouse/serials](<apps/web/src/app/(app)/warehouse/serials/page.tsx#L18>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L405](<apps/api/test/warehouse.e2e-spec.ts#L405>), [warehouse L413](<apps/api/test/warehouse.e2e-spec.ts#L413>), [warehouse L422](<apps/api/test/warehouse.e2e-spec.ts#L422>) | [serials L20](<apps/web/e2e/serials.spec.ts#L20>), [serials L45](<apps/web/e2e/serials.spec.ts#L45>), [serials L58](<apps/web/e2e/serials.spec.ts#L58>) | HTTP and listed browser tests passed. **Complete** | — |
| [Delivery, private documents, atomic receipts](<docs/plan/WEB-UI.md#L110>) | [warehouse/deliveries/new](<apps/web/src/app/(app)/warehouse/deliveries/new/page.tsx#L79>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L100](<apps/api/test/warehouse.e2e-spec.ts#L100>), [warehouse L114](<apps/api/test/warehouse.e2e-spec.ts#L114>), [warehouse L287](<apps/api/test/warehouse.e2e-spec.ts#L287>) | [deliveries L48](<apps/web/e2e/deliveries.spec.ts#L48>), [deliveries L58](<apps/web/e2e/deliveries.spec.ts#L58>), [deliveries L67](<apps/web/e2e/deliveries.spec.ts#L67>) | HTTP and listed browser tests passed. **Complete** | — |
| [Transfers, stock checks, adjustments and concurrent withdrawals](<docs/plan/WEB-UI.md#L110>) | [warehouse/transfers/new](<apps/web/src/app/(app)/warehouse/transfers/new/page.tsx#L122>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L123](<apps/api/test/warehouse.e2e-spec.ts#L123>), [warehouse L139](<apps/api/test/warehouse.e2e-spec.ts#L139>), [warehouse L157](<apps/api/test/warehouse.e2e-spec.ts#L157>), [warehouse L367](<apps/api/test/warehouse.e2e-spec.ts#L367>) | [transfers L53](<apps/web/e2e/transfers.spec.ts#L53>), [transfers L63](<apps/web/e2e/transfers.spec.ts#L63>), [stock L43](<apps/web/e2e/stock.spec.ts#L43>) | HTTP and listed browser tests passed. **Complete** | — |
| [JO usage, serial FKs, reversal, audit reason and stock restoration](<docs/plan/WEB-UI.md#L111>) | [job-order-materials](<apps/web/src/components/job-order-materials.tsx#L93>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L197](<apps/api/test/warehouse.e2e-spec.ts#L197>), [warehouse L238](<apps/api/test/warehouse.e2e-spec.ts#L238>), [warehouse L304](<apps/api/test/warehouse.e2e-spec.ts#L304>), [warehouse L490](<apps/api/test/warehouse.e2e-spec.ts#L490>) | [job-order-materials L52](<apps/web/e2e/job-order-materials.spec.ts#L52>), [usage L102](<apps/web/e2e/usage.spec.ts#L102>), [usage L120](<apps/web/e2e/usage.spec.ts#L120>) | HTTP and listed browser tests passed. **Complete** | — |
| [Receive pull-outs and terminated recoveries into stock](<docs/plan/WEB-UI.md#L112>) | [warehouse/recoveries](<apps/web/src/app/(app)/warehouse/recoveries/page.tsx#L27>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L331](<apps/api/test/warehouse.e2e-spec.ts#L331>), [warehouse L350](<apps/api/test/warehouse.e2e-spec.ts#L350>) | [recoveries L35](<apps/web/e2e/recoveries.spec.ts#L35>), [recoveries L50](<apps/web/e2e/recoveries.spec.ts#L50>), [job-order-records L119](<apps/web/e2e/job-order-records.spec.ts#L119>) | HTTP and listed browser tests passed. **Complete** | — |
| [Technician declarations, attachments, withdrawal and staff review](<docs/plan/WEB-UI.md#L99>) | [tool-declaration](<apps/web/src/components/tool-declaration.tsx#L17>) → [HTTP](<apps/api/src/tool-declarations/tool-declarations.controller.ts#L12>) → [tool-declarations.service](<apps/api/src/tool-declarations/tool-declarations.service.ts#L19>) | [tool-declarations L59](<apps/api/test/tool-declarations.e2e-spec.ts#L59>), [tool-declarations L70](<apps/api/test/tool-declarations.e2e-spec.ts#L70>), [tool-declarations L83](<apps/api/test/tool-declarations.e2e-spec.ts#L83>) | [technician L52](<apps/web/e2e/technician.spec.ts#L52>), [tool-declarations L36](<apps/web/e2e/tool-declarations.spec.ts#L36>) | HTTP and listed browser tests passed. **Complete** | — |

### Phase 5

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Inbound matrix, linked JO creation and callback](<docs/plan/WEB-UI.md#L121>) | [business-center](<apps/web/src/app/(app)/business-center/page.tsx#L42>) → [HTTP](<apps/api/src/business-center/business-center.controller.ts#L17>) → [business-center.service](<apps/api/src/business-center/business-center.service.ts#L33>) | [business-center L73](<apps/api/test/business-center.e2e-spec.ts#L73>), [business-center L84](<apps/api/test/business-center.e2e-spec.ts#L84>), [business-center L102](<apps/api/test/business-center.e2e-spec.ts#L102>) | [business-center L56](<apps/web/e2e/business-center.spec.ts#L56>) | HTTP and listed browser tests passed. **Complete** | — |
| [ADS/PDS customer lists and outbound calls](<docs/plan/WEB-UI.md#L122>) | [business-center/outbound](<apps/web/src/app/(app)/business-center/outbound/page.tsx#L30>) → [HTTP](<apps/api/src/business-center/business-center.controller.ts#L17>) → [business-center.service](<apps/api/src/business-center/business-center.service.ts#L33>) | [business-center L121](<apps/api/test/business-center.e2e-spec.ts#L121>) | [business-center L88](<apps/web/e2e/business-center.spec.ts#L88>) | HTTP and listed browser tests passed. **Complete** | — |
| [Survey eligibility, nine ratings and duplicate protection](<docs/plan/WEB-UI.md#L123>) | [business-center/surveys](<apps/web/src/app/(app)/business-center/surveys/page.tsx#L37>) → [HTTP](<apps/api/src/business-center/business-center.controller.ts#L17>) → [business-center.service](<apps/api/src/business-center/business-center.service.ts#L33>) | [business-center L146](<apps/api/test/business-center.e2e-spec.ts#L146>), [business-center L169](<apps/api/test/business-center.e2e-spec.ts#L169>) | [business-center L107](<apps/web/e2e/business-center.spec.ts#L107>) | HTTP and listed browser tests passed. **Complete** | — |
| [CX categories and client/non-client inquiries](<docs/plan/WEB-UI.md#L124>) | [business-center/cx](<apps/web/src/app/(app)/business-center/cx/page.tsx#L26>) → [HTTP](<apps/api/src/business-center/business-center.controller.ts#L17>) → [business-center.service](<apps/api/src/business-center/business-center.service.ts#L33>) | [business-center L132](<apps/api/test/business-center.e2e-spec.ts#L132>) | [business-center L134](<apps/web/e2e/business-center.spec.ts#L134>) | HTTP and listed browser tests passed. **Complete** | — |
| [Outage recording and resolution](<docs/plan/WEB-UI.md#L125>) | [outages](<apps/web/src/app/(app)/outages/page.tsx#L27>) → [HTTP](<apps/api/src/network/network.controller.ts#L7>) → [network.service](<apps/api/src/network/network.service.ts#L12>) | [business-center L190](<apps/api/test/business-center.e2e-spec.ts#L190>) | [business-center L159](<apps/web/e2e/business-center.spec.ts#L159>) | HTTP and listed browser tests passed. **Complete** | — |
| [BC officer equipment recovery](<docs/plan/WEB-UI.md#L115>) | [business-center](<apps/web/src/app/(app)/business-center/page.tsx#L42>) → [HTTP](<apps/api/src/warehouse/warehouse.controller.ts#L25>) → [warehouse.service](<apps/api/src/warehouse/warehouse.service.ts#L41>) | [warehouse L350](<apps/api/test/warehouse.e2e-spec.ts#L350>) | [recoveries L35](<apps/web/e2e/recoveries.spec.ts#L35>) | HTTP and listed browser tests passed. **Incomplete** | Warehouse recovery exists. BC officers lack that navigation and the required Business Center control. Assert a BC officer records an installed unit and sees its new warehouse status. |

### Phase 6

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Payments, bank validation, EWT, collector, OR uniqueness, edits, deletion](<docs/plan/WEB-UI.md#L135>) | [collections](<apps/web/src/app/(app)/collections/page.tsx#L52>) → [HTTP](<apps/api/src/collections/collections.controller.ts#L19>) → [collections.service](<apps/api/src/collections/collections.service.ts#L33>) | [collections L62](<apps/api/test/collections.e2e-spec.ts#L62>), [collections L83](<apps/api/test/collections.e2e-spec.ts#L83>), [collections L102](<apps/api/test/collections.e2e-spec.ts#L102>) | [collections L18](<apps/web/e2e/collections.spec.ts#L18>) | HTTP and listed browser tests passed. **Complete** | — |
| [CSV import, transaction rollback, source, de-duplication](<docs/plan/WEB-UI.md#L136>) | [collections/ibas](<apps/web/src/app/(app)/collections/ibas/page.tsx#L32>) → [HTTP](<apps/api/src/collections/collections.controller.ts#L19>) → [collections.service](<apps/api/src/collections/collections.service.ts#L33>) | [collections L116](<apps/api/test/collections.e2e-spec.ts#L116>) | [collections L18](<apps/web/e2e/collections.spec.ts#L18>) | HTTP and listed browser tests passed. **Incomplete** | The private source is written at collections.service.ts L165 before the locked-day check at L169. A rejected import can retain a file with no import row. Assert a refused import leaves all import rows, file metadata and stored bytes unchanged. |
| [Daily totals, evidence, separate verify/approve, invalidate, lock and reopen](<docs/plan/WEB-UI.md#L137>) | [collections/reconciliation](<apps/web/src/app/(app)/collections/reconciliation/page.tsx#L50>) → [HTTP](<apps/api/src/collections/collections.controller.ts#L19>) → [collections.service](<apps/api/src/collections/collections.service.ts#L33>) | [collections L139](<apps/api/test/collections.e2e-spec.ts#L139>), [collections L149](<apps/api/test/collections.e2e-spec.ts#L149>), [collections L171](<apps/api/test/collections.e2e-spec.ts#L171>) | [collections L18](<apps/web/e2e/collections.spec.ts#L18>) | HTTP and listed browser tests passed. **Incomplete** | Evidence attachment/removal checks and clears sign-off before the file operation, across two transactions (service L291–309). Assert a failed evidence edit preserves sign-off and committed evidence cannot change after approval. Existing tests cover sequential successful edits. |

### Phase 7

| Requirement and specification | UI → API → backend | HTTP integration tests | Chromium tests | Execution and verdict | Remaining gap |
|---|---|---|---|---|---|
| [Sales, dispatch, BC dashboards, timezone and restricted totals](<docs/plan/WEB-UI.md#L153>) | [dashboard](<apps/web/src/app/(app)/dashboard/page.tsx#L58>) → [HTTP](<apps/api/src/reports/reports.controller.ts#L9>) → [dashboards.service](<apps/api/src/reports/dashboards.service.ts#L21>) | [reports L94](<apps/api/test/reports.e2e-spec.ts#L94>), [reports L122](<apps/api/test/reports.e2e-spec.ts#L122>), [reports L141](<apps/api/test/reports.e2e-spec.ts#L141>) | [reporting L21](<apps/web/e2e/reporting.spec.ts#L21>) | HTTP and listed browser tests passed. **Complete** | — |
| [15 queued private Excel reports, worker failures and content](<docs/plan/WEB-UI.md#L154>) | [reports](<apps/web/src/app/(app)/reports/page.tsx#L33>) → [HTTP](<apps/api/src/reports/reports.controller.ts#L9>) → [reports.worker](<apps/api/src/reports/reports.worker.ts#L21>) | [reports L164](<apps/api/test/reports.e2e-spec.ts#L164>), [reports L172](<apps/api/test/reports.e2e-spec.ts#L172>), [reports L202](<apps/api/test/reports.e2e-spec.ts#L202>), [reports L214](<apps/api/test/reports.e2e-spec.ts#L214>) | [reporting L63](<apps/web/e2e/reporting.spec.ts#L63>), [reporting L95](<apps/web/e2e/reporting.spec.ts#L95>) | HTTP and listed browser tests passed. **Incomplete** | All-types test checks DONE. Only selected sales content is read back. Compare headers, scoped rows and totals for each populated workbook. Exercise a real failure and verify FAILED, persisted error and no download. |
| [Activation targets by source, month and plan family](<docs/plan/WEB-UI.md#L155>) | [reporting/activation-targets](<apps/web/src/components/reporting/activation-targets.tsx#L20>) → [HTTP](<apps/api/src/reports/reports.controller.ts#L9>) → [reports.service](<apps/api/src/reports/reports.service.ts#L17>) | [reports L76](<apps/api/test/reports.e2e-spec.ts#L76>) | [reporting L117](<apps/web/e2e/reporting.spec.ts#L117>) | HTTP and listed browser tests passed. **Complete** | — |
| [Plan points and sales aggregation](<docs/plan/WEB-UI.md#L156>) | [reference-data-panel](<apps/web/src/components/reference-data-panel.tsx#L343>) → [HTTP](<apps/api/src/reference-data/reference-data.controller.ts#L29>) → [reference-data.service](<apps/api/src/reference-data/reference-data.service.ts#L50>) | [reports L94](<apps/api/test/reports.e2e-spec.ts#L94>), [sales L61](<apps/api/test/sales.e2e-spec.ts#L61>) | [reference-data L22](<apps/web/e2e/reference-data.spec.ts#L22>) | HTTP and listed browser tests passed. **Complete** | — |

## Cross-cutting verification

The [shared role matrix](packages/shared/src/permissions.ts#L34), [tenant filtering](apps/api/src/common/tenant-scope.ts) and [authenticated HTTP client](apps/web/src/lib/api.ts#L33) underlie the phase routes. Private file journeys also use [FilesService](apps/api/src/files/files.service.ts#L45). The local database independently contained exactly one ACTIVATED job for Audit Prospect and one FOR_VERIFICATION job for Kyc Prospect.

The [transition integration matrix](apps/api/test/job-orders.e2e-spec.ts#L111) asserts allowed response, persisted history, wrong-role 403 and wrong-state 409. Cases derive from the implementation table. Deleting an allowed row also deletes its generated case. An independent ADR 0002 fixture should enumerate every allowed edge and assert coverage before exercising the matrix. The [unit tests](apps/api/src/job-orders/transitions.spec.ts#L18) independently pin selected edges.

The [report failure UI test](apps/web/e2e/reporting.spec.ts#L95) fulfills the list request with a fabricated FAILED job. The success test queues a real job and downloads it. The [SAR browser test](apps/web/e2e/sar.spec.ts#L64) injects one 503 to check form retention, removes the interception, submits signatures and downloads the actual PDF. Its job resolution step uses direct HTTP. The [storage failure integration test](apps/api/test/sar.e2e-spec.ts#L253) injects a write failure and verifies the previous PDF survives.

The [catch-all route](apps/web/src/app/(app)/[...slug]/page.tsx#L11) still contains planned-screen copy. The sidebar destinations have explicit pages. That fallback alone does not establish a disconnected module. Loading indicators and errors are exercised selectively, including missing stock, duplicate units, refused recoveries and SAR submission failure. No suite-wide delayed-response, reload or error-boundary test was found.

## Sign-off blockers

1. **Foundation.** Verify the specified 403, 404 and application-error recovery paths. Preserve the reset, forced-change and deactivation journey as a regression. Compose and S3-compatible storage were unavailable locally. [UI-1 contract](docs/plan/WEB-UI.md#L68)
2. **Sales.** The close-deal form sends plan, source, installation type and dates. An external agent and an alternate service address have no matching inputs. The lead service can carry an external agent and the DTO accepts service address fields. Confirm the intended UI scope and cover the complete KYC-gated close and role handoff in the browser. [Form submission](apps/web/src/app/(app)/sales/page.tsx#L485) · [Lead service](apps/api/src/leads/leads.service.ts#L75) · [DTO](apps/api/src/leads/leads.dto.ts#L32)
3. **Dispatch.** Surface a failed board read and cover reassignment, grouping and order persistence. The technician browser tests start with existing assignments. The independent run linked a new sale to the assigned technician. [Today fixture](apps/web/e2e/technician.spec.ts#L21)
4. **Business Center.** Provide the officer’s recovery entry, exercise it with that role and verify the resulting serial status and receiving location. Inventory’s recovery test proves the stock mutation from Warehouse. [Current scope](docs/plan/PROGRESS-REPORT.md#L24) · [Warehouse recovery assertions](apps/web/e2e/recoveries.spec.ts#L35)
5. **Collections.** Keep the source-file lifecycle and evidence changes consistent with the day’s lock and sign-off. The import persists the file before the transaction. Evidence writes/removals occur after the lock-check transaction. These are source-level findings. The seven passing collections HTTP tests demonstrate sequential outcomes. Add assertions for retained file metadata, failed edits preserving verification and overlapping sign-off. [Import](apps/api/src/collections/collections.service.ts#L165) · [Evidence](apps/api/src/collections/collections.service.ts#L291) · [File persistence](apps/api/src/files/files.service.ts#L78)
6. **Reporting.** The all-types test waits for DONE, and the workbook inspection checks sales rows, headers and role filtering. Establish seeded cell-level expectations for the other definitions and exercise an actual failed job through its persisted status and download behavior. [Definitions](apps/api/src/reports/definitions.ts#L40) · [Workbook tests](apps/api/test/reports.e2e-spec.ts#L164) · [Browser failure fixture](apps/web/e2e/reporting.spec.ts#L95)

**Warehouse verdict scope.** Complete for the current local operational workflows. The historical stock snapshot, production storage integration and the earlier migration programme have separate results below. Production and staging acceptance were outside this local run.

## Earlier migration requirements

| Phase and source | Original deliverable | Status against earlier plan |
|---|---|---|
| [1](<docs/plan/MIGRATION-PLAN.md#L33>) | Identity, customers, JO status/history, importer skeleton, crosswalk and reconciliation | Incomplete. Crosswalk model exists at [schema line 617](apps/api/prisma/schema.prisma#L617). No executable legacy importer and reconciliation entry point found. |
| [2](<docs/plan/MIGRATION-PLAN.md#L44>) | Call cards, KYC files, teams, agents and sales catalogue | Unverified. No source snapshot, reconciliation output or observed cutover supplied. |
| [3](<docs/plan/MIGRATION-PLAN.md#L54>) | Final Phase 1–3 import, freeze, read-only switch and credential retirement | Unverified. No source snapshot, reconciliation output or observed cutover supplied. |
| [4](<docs/plan/MIGRATION-PLAN.md#L64>) | Materials, locations, serials, reels, opening movements, tools and declarations | Incomplete. The [warehouse cutover document](docs/plan/WAREHOUSE-CUTOVER.md#L3) explicitly records the pending importer. |
| [5](<docs/plan/MIGRATION-PLAN.md#L74>) | Inbound, outbound, survey, CX, inquiry, outage and NAP data | Unverified. No source snapshot, reconciliation output or observed cutover supplied. |
| [6](<docs/plan/MIGRATION-PLAN.md#L86>) | Payments, IBAS history, daily summaries and evidence | Unverified. No source snapshot, reconciliation output or observed cutover supplied. |
| [7](<docs/plan/MIGRATION-PLAN.md#L99>) | Expand target rows by plan family and source | Unverified. No source snapshot, reconciliation output or observed cutover supplied. |

Legacy-only reference values, production snapshot comparisons, Finance approval and workbook parity remain outside the observed local environment. The [warehouse](docs/plan/WAREHOUSE-CUTOVER.md), [Business Center](docs/plan/BUSINESS-CENTER-CUTOVER.md), [collections](docs/plan/COLLECTIONS-CUTOVER.md) and [reporting](docs/plan/REPORTING-CUTOVER.md) acceptance documents identify the outstanding decisions. A representative redacted IBAS CSV and confirmed survey/category lists are still needed for operational acceptance. The warehouse declaration replay token is recorded as unported in the [roadmap](docs/plan/MIGRATION-PLAN.md#L63). Confirm whether retry suppression is in current scope before promising idempotent declarations.

## Assertion index

The index covers unit, API integration and browser suites. Links open the test body. Each entry includes the first assertion where present. Serial browser groups can skip dependent tests if an earlier step fails.

### Unit


**password-policy.spec.ts**

- [enforces 12 characters to 72 bytes](<apps/api/src/auth/password-policy.spec.ts#L6>) · [assertion](<apps/api/src/auth/password-policy.spec.ts#L7>)
- [rejects passwords containing the user’s own identifiers](<apps/api/src/auth/password-policy.spec.ts#L14>) · [assertion](<apps/api/src/auth/password-policy.spec.ts#L15>)

**communication-rules.spec.ts**

- [technical logs always need an action, from the concern list when it has one](<apps/api/src/business-center/communication-rules.spec.ts#L12>) · [assertion](<apps/api/src/business-center/communication-rules.spec.ts#L13>)
- [an action that opens a ticket forces FOR_JO](<apps/api/src/business-center/communication-rules.spec.ts#L19>) · [assertion](<apps/api/src/business-center/communication-rules.spec.ts#L20>)
- [non-technical logs check the action only when the concern restricts it](<apps/api/src/business-center/communication-rules.spec.ts#L24>) · [assertion](<apps/api/src/business-center/communication-rules.spec.ts#L25>)
- [after-sales logs validate only the status](<apps/api/src/business-center/communication-rules.spec.ts#L31>) · [assertion](<apps/api/src/business-center/communication-rules.spec.ts#L32>)

**ibas-csv.spec.ts**

- [handles BOM, quotes, doubled quotes, embedded commas and newlines, CRLF, blank lines](<apps/api/src/collections/ibas-csv.spec.ts#L5>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L7>)
- [recognizes the compact subscriber header documented in the CRM schema](<apps/api/src/collections/ibas-csv.spec.ts#L18>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L19>)
- [maps legacy headers, parses amounts with thousands separators, keeps the raw row](<apps/api/src/collections/ibas-csv.spec.ts#L22>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L24>)
- [hashes the normalized row: column order and padding do not matter, values do](<apps/api/src/collections/ibas-csv.spec.ts#L30>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L32>)
- [rejects the whole file when an amount is bad or the amount column is missing](<apps/api/src/collections/ibas-csv.spec.ts#L37>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L38>)
- [deducts EWT on the VAT-exclusive base, rounded to centavos](<apps/api/src/collections/ibas-csv.spec.ts#L46>) · [assertion](<apps/api/src/collections/ibas-csv.spec.ts#L47>)

**env.spec.ts**

- [fails on any missing required variable](<apps/api/src/config/env.spec.ts#L14>) · [assertion](<apps/api/src/config/env.spec.ts#L15>)
- [rejects a short JWT secret](<apps/api/src/config/env.spec.ts#L19>) · [assertion](<apps/api/src/config/env.spec.ts#L20>)
- [loads a valid env](<apps/api/src/config/env.spec.ts#L23>) · [assertion](<apps/api/src/config/env.spec.ts#L24>)
- [UPLOADS_DIR switches to local disk and drops the S3 requirement](<apps/api/src/config/env.spec.ts#L27>) · [assertion](<apps/api/src/config/env.spec.ts#L29>)
- [defaults the auth rate-limit multiplier to 1](<apps/api/src/config/env.spec.ts#L33>)
- [accepts a positive integer multiplier](<apps/api/src/config/env.spec.ts#L34>) · [assertion](<apps/api/src/config/env.spec.ts#L35>)

**sniff.spec.ts**

- [trusts the bytes for images and PDF, whatever the name](<apps/api/src/files/sniff.spec.ts#L8>) · [assertion](<apps/api/src/files/sniff.spec.ts#L9>)
- [takes the office type from the extension only inside a matching container](<apps/api/src/files/sniff.spec.ts#L12>) · [assertion](<apps/api/src/files/sniff.spec.ts#L13>)
- [accepts CSV only as UTF-8 text with no NUL bytes](<apps/api/src/files/sniff.spec.ts#L21>) · [assertion](<apps/api/src/files/sniff.spec.ts#L22>)

**sar.spec.ts**

- [accepts a complete repair report](<apps/api/src/job-orders/sar.spec.ts#L35>) · [assertion](<apps/api/src/job-orders/sar.spec.ts#L36>)
- [rejects blank, truncated and oversized signatures](<apps/api/src/job-orders/sar.spec.ts#L56>) · [assertion](<apps/api/src/job-orders/sar.spec.ts#L57>)
- [rejects PNG signatures with a repeated image header or bytes after the end](<apps/api/src/job-orders/sar.spec.ts#L67>) · [assertion](<apps/api/src/job-orders/sar.spec.ts#L69>)
- [uses folio pages and keeps both images after long notes](<apps/api/src/job-orders/sar.spec.ts#L81>) · [assertion](<apps/api/src/job-orders/sar.spec.ts#L95>)
- [keeps a multiline catalog description in one measured material row](<apps/api/src/job-orders/sar.spec.ts#L103>) · [assertion](<apps/api/src/job-orders/sar.spec.ts#L126>)

**transitions.spec.ts**

- [has at most one rule per (from, to, type family)](<apps/api/src/job-orders/transitions.spec.ts#L5>) · [assertion](<apps/api/src/job-orders/transitions.spec.ts#L11>)
- [never leaves a terminal status except the CANCELLED reopen (Q0002-3)](<apps/api/src/job-orders/transitions.spec.ts#L18>) · [assertion](<apps/api/src/job-orders/transitions.spec.ts#L20>)
- [routes field returns of activations per Q0002-1/2 and drops FOC → CX (Q0002-4)](<apps/api/src/job-orders/transitions.spec.ts#L26>) · [assertion](<apps/api/src/job-orders/transitions.spec.ts#L28>)
- [distinguishes invalid moves from forbidden ones](<apps/api/src/job-orders/transitions.spec.ts#L34>) · [assertion](<apps/api/src/job-orders/transitions.spec.ts#L35>)

**shared-enums.spec.ts**

- [every KYC kind is a FileKind](<apps/api/src/shared-enums.spec.ts#L79>) · [assertion](<apps/api/src/shared-enums.spec.ts#L80>)

### HTTP integration


**auth.e2e-spec.ts**

- [logs in by email or username, case-insensitive, and sets a locked-down refresh cookie](<apps/api/test/auth.e2e-spec.ts#L49>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L52>)
- [gives the same error for unknown users, wrong passwords and inactive users](<apps/api/test/auth.e2e-spec.ts#L63>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L68>)
- [accepts imported $2y$ bcrypt hashes](<apps/api/test/auth.e2e-spec.ts#L75>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L78>)
- [locks the account after 10 failures](<apps/api/test/auth.e2e-spec.ts#L81>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L84>)
- [rate-limits login attempts per IP and login](<apps/api/test/auth.e2e-spec.ts#L91>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L93>)
- [multiplies the login limit when AUTH_RATE_LIMIT_MULTIPLIER is set](<apps/api/test/auth.e2e-spec.ts#L97>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L102>)
- [rotates refresh tokens and revokes the family on reuse](<apps/api/test/auth.e2e-spec.ts#L110>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L112>)
- [logout revokes the refresh token](<apps/api/test/auth.e2e-spec.ts#L123>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L125>)
- [forces a password change before anything else, and enforces the policy](<apps/api/test/auth.e2e-spec.ts#L130>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L132>)
- [enforces @Roles() and denies handlers without it](<apps/api/test/auth.e2e-spec.ts#L152>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L155>)
- [rejects existing access tokens as soon as a user is deactivated](<apps/api/test/auth.e2e-spec.ts#L165>) · [assertion](<apps/api/test/auth.e2e-spec.ts#L167>)

**business-center.e2e-spec.ts**

- [are settings: an admin writes them, a concern only lists actions of its own tenant](<apps/api/test/business-center.e2e-spec.ts#L62>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L63>)
- [enforce the concern/action matrix on the server](<apps/api/test/business-center.e2e-spec.ts#L73>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L74>)
- [FOR_JO opens a dispatch job order in the same transaction; the log then stays FOR_JO](<apps/api/test/business-center.e2e-spec.ts#L84>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L85>)
- [a callback becomes FOR_JO on update, opening the job order then](<apps/api/test/business-center.e2e-spec.ts#L102>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L103>)
- [are tenant-scoped](<apps/api/test/business-center.e2e-spec.ts#L110>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L111>)
- [call-outs match the customer status, and ADS/PDS lists are customer filters](<apps/api/test/business-center.e2e-spec.ts#L121>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L123>)
- [CX logs take a CX category; inquiries name a customer or a person](<apps/api/test/business-center.e2e-spec.ts#L132>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L133>)
- [pages PIS eligibility across installed activations and excludes unqualified or other-tenant orders](<apps/api/test/business-center.e2e-spec.ts#L146>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L149>)
- [only eligible job orders, ratings iff contacted, one per JO per type](<apps/api/test/business-center.e2e-spec.ts#L169>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L170>)
- [outages: BC and admins write them; resolved = resolvedAt set](<apps/api/test/business-center.e2e-spec.ts#L190>) · [assertion](<apps/api/test/business-center.e2e-spec.ts#L192>)

**collections.e2e-spec.ts**

- [uses Collections permissions for payment options and scopes platform reads to the selected tenant](<apps/api/test/collections.e2e-spec.ts#L62>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L65>)
- [take the collector from the session, compute the net, and validate type, bank, EWT and OR number](<apps/api/test/collections.e2e-spec.ts#L83>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L85>)
- [edits keep the collector; only admins delete (soft), which frees the OR number](<apps/api/test/collections.e2e-spec.ts#L102>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L103>)
- [is CSV only, all or nothing, and a re-import adds nothing](<apps/api/test/collections.e2e-spec.ts#L116>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L117>)
- [shows the three totals](<apps/api/test/collections.e2e-spec.ts#L139>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L140>)
- [verify then approve by someone else; approved days are locked until an admin reopens them](<apps/api/test/collections.e2e-spec.ts#L149>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L150>)
- [a change to a verified day clears the verification](<apps/api/test/collections.e2e-spec.ts#L171>) · [assertion](<apps/api/test/collections.e2e-spec.ts#L172>)

**dispatch.e2e-spec.ts**

- [take only active technicians of the tenant, and are managed by Dispatch](<apps/api/test/dispatch.e2e-spec.ts#L60>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L61>)
- [needs a crew for today, not for a future day, and keeps one row per attempt](<apps/api/test/dispatch.e2e-spec.ts#L73>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L75>)
- [rejects crews of another tenant and unknown classifications](<apps/api/test/dispatch.e2e-spec.ts#L96>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L98>)
- [takes the members and driver picked for this dispatch; a null driver means none](<apps/api/test/dispatch.e2e-spec.ts#L111>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L113>)
- [see the job orders they went out on, and today’s list](<apps/api/test/dispatch.e2e-spec.ts#L125>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L127>)
- [orders a day by sequence and municipality group, within the tenant](<apps/api/test/dispatch.e2e-spec.ts#L144>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L147>)
- [logs contact attempts with the session user as author](<apps/api/test/dispatch.e2e-spec.ts#L168>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L171>)
- [requires substandard items for a substandard FOC install](<apps/api/test/dispatch.e2e-spec.ts#L181>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L182>)
- [stores JO attachments privately, in the JO’s scope](<apps/api/test/dispatch.e2e-spec.ts#L193>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L195>)
- [lets the crew upload field evidence to the job orders they went out on, and nothing more](<apps/api/test/dispatch.e2e-spec.ts#L203>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L207>)
- [keeps one pull-out record, on pull-out job orders only](<apps/api/test/dispatch.e2e-spec.ts#L219>) · [assertion](<apps/api/test/dispatch.e2e-spec.ts#L220>)

**job-orders.e2e-spec.ts**

- [a close deal starts in FOR_VERIFICATION, owned by the agent, with an ACT number](<apps/api/test/job-orders.e2e-spec.ts#L136>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L149>)
- [rejects incomplete close deals and close deals from Dispatch](<apps/api/test/job-orders.e2e-spec.ts#L156>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L158>)
- [instant installs start in FOR_DISPATCH with a plan, source, type and the plan’s KYC](<apps/api/test/job-orders.e2e-spec.ts#L167>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L169>)
- [non-sales job orders start in FOR_DISPATCH](<apps/api/test/job-orders.e2e-spec.ts#L187>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L188>)
- [gives concurrent creates distinct, gapless numbers](<apps/api/test/job-orders.e2e-spec.ts#L193>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L199>)
- [requires the rule’s fields](<apps/api/test/job-orders.e2e-spec.ts#L206>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L208>)
- [enforces date order on activation and updates the customer](<apps/api/test/job-orders.e2e-spec.ts#L212>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L214>)
- [lets only one of two concurrent identical transitions win](<apps/api/test/job-orders.e2e-spec.ts#L222>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L228>)
- [holds stay inside their queue, are role-checked, logged, and cleared by a transition](<apps/api/test/job-orders.e2e-spec.ts#L233>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L238>)
- [lists the moves the caller may make](<apps/api/test/job-orders.e2e-spec.ts#L251>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L253>)
- [a SALES_AGENT sees only their own job orders; VIEWER can read but not move](<apps/api/test/job-orders.e2e-spec.ts#L261>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L265>)
- [counts per status within the caller’s scope and tenant](<apps/api/test/job-orders.e2e-spec.ts#L275>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L277>)
- [isolates tenants on every job order and customer endpoint](<apps/api/test/job-orders.e2e-spec.ts#L295>) · [assertion](<apps/api/test/job-orders.e2e-spec.ts#L298>)

**locations.e2e-spec.ts**

- [seeds every level, with Metro Manila as a province](<apps/api/test/locations.e2e-spec.ts#L39>) · [assertion](<apps/api/test/locations.e2e-spec.ts#L41>)
- [lists provinces, then the children of a code](<apps/api/test/locations.e2e-spec.ts#L50>) · [assertion](<apps/api/test/locations.e2e-spec.ts#L51>)
- [stores codes with their names and rejects a broken chain](<apps/api/test/locations.e2e-spec.ts#L58>) · [assertion](<apps/api/test/locations.e2e-spec.ts#L59>)
- [keeps addresses inside the tenant service area](<apps/api/test/locations.e2e-spec.ts#L78>) · [assertion](<apps/api/test/locations.e2e-spec.ts#L79>)
- [copies the customer's address to a close deal's job order](<apps/api/test/locations.e2e-spec.ts#L91>) · [assertion](<apps/api/test/locations.e2e-spec.ts#L93>)

**reports.e2e-spec.ts**

- [are rows per month, plan family and source; support creates, only admins change](<apps/api/test/reports.e2e-spec.ts#L76>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L78>)
- [sales: tenant timezone days, points, targets; agents see only their own deals](<apps/api/test/reports.e2e-spec.ts#L94>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L95>)
- [counts Dispatch attempts by business date and keeps the current backlog independent of the range](<apps/api/test/reports.e2e-spec.ts#L122>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L131>)
- [counts tenant-local Business Center activity and applies Collections and Network restrictions](<apps/api/test/reports.e2e-spec.ts#L141>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L143>)
- [every report type builds a workbook](<apps/api/test/reports.e2e-spec.ts#L164>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L165>)
- [apply the range in the tenant timezone, narrow to own deals, and download as xlsx](<apps/api/test/reports.e2e-spec.ts#L172>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L174>)
- [lists only the requester’s jobs and filters the platform list by the selected tenant](<apps/api/test/reports.e2e-spec.ts#L202>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L203>)
- [check the module behind each report, including tenant restrictions, and the range](<apps/api/test/reports.e2e-spec.ts#L214>) · [assertion](<apps/api/test/reports.e2e-spec.ts#L215>)

**sales.e2e-spec.ts**

- [is read by sales roles, maintained under SETTINGS, and isolated per tenant](<apps/api/test/sales.e2e-spec.ts#L61>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L62>)
- [lets SUPER_ADMIN narrow a list to one tenant; tenantId means nothing to anyone else](<apps/api/test/sales.e2e-spec.ts#L75>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L76>)
- [rejects a sales team from another tenant on external agents](<apps/api/test/sales.e2e-spec.ts#L86>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L87>)
- [keep account terms, assign only active users of the tenant, and page newest first](<apps/api/test/sales.e2e-spec.ts#L97>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L98>)
- [an agent sees only their own leads](<apps/api/test/sales.e2e-spec.ts#L121>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L123>)
- [closes once into an ACTIVATION job order in FOR_VERIFICATION](<apps/api/test/sales.e2e-spec.ts#L130>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L132>)
- [enforces the source-of-sales role subset on the server](<apps/api/test/sales.e2e-spec.ts#L142>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L144>)
- [rejects plans and sources of another tenant](<apps/api/test/sales.e2e-spec.ts#L149>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L151>)
- [blocks a close deal until the plan’s KYC files are uploaded](<apps/api/test/sales.e2e-spec.ts#L161>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L163>)
- [accepts only JPEG, PNG or PDF by content, whatever the name says](<apps/api/test/sales.e2e-spec.ts#L171>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L173>)
- [serves files only through the owner’s scope, privately, and soft-deletes](<apps/api/test/sales.e2e-spec.ts#L178>) · [assertion](<apps/api/test/sales.e2e-spec.ts#L180>)

**sar.e2e-spec.ts**

- [publishes a signed folio while dispatched with authorized PDF retrieval](<apps/api/test/sar.e2e-spec.ts#L157>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L158>)
- [enforces role, tenant, dispatch date, and assignment boundaries](<apps/api/test/sar.e2e-spec.ts#L197>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L199>)
- [allows only the current crew to correct a report and rejects duplicate revisions](<apps/api/test/sar.e2e-spec.ts#L222>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L223>)
- [keeps the previous PDF when a later storage write fails](<apps/api/test/sar.e2e-spec.ts#L253>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L254>)
- [allows signed submission after Dispatch resolves the job](<apps/api/test/sar.e2e-spec.ts#L282>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L291>)
- [records catalog material quantities after stock is used](<apps/api/test/sar.e2e-spec.ts#L299>) · [assertion](<apps/api/test/sar.e2e-spec.ts#L342>)

**tenancy.e2e-spec.ts**

- [an ADMIN sees and edits only their own tenant’s users](<apps/api/test/tenancy.e2e-spec.ts#L38>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L40>)
- [ignores a tenantId sent by an ADMIN and creates in their own tenant](<apps/api/test/tenancy.e2e-spec.ts#L49>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L55>)
- [SUPER_ADMIN sees every tenant and must name the tenant when creating](<apps/api/test/tenancy.e2e-spec.ts#L59>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L61>)
- [an ADMIN sees and edits only their own tenant row, and cannot (de)activate it](<apps/api/test/tenancy.e2e-spec.ts#L70>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L72>)
- [deactivating a tenant locks out its users immediately](<apps/api/test/tenancy.e2e-spec.ts#L86>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L88>)
- [creates users with a one-time temporary password that must be changed](<apps/api/test/tenancy.e2e-spec.ts#L94>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L100>)
- [rejects duplicate logins, null required fields and platform-role escalation](<apps/api/test/tenancy.e2e-spec.ts#L109>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L111>)
- [a role change ends the user’s sessions and is audited](<apps/api/test/tenancy.e2e-spec.ts#L118>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L120>)
- [soft-deletes users](<apps/api/test/tenancy.e2e-spec.ts#L127>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L128>)
- [roles with own-scope see only themselves and cannot create users](<apps/api/test/tenancy.e2e-spec.ts#L134>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L136>)
- [an ADMIN can switch a module off for a role in their tenant only](<apps/api/test/tenancy.e2e-spec.ts#L144>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L153>)
- [cannot restrict ADMIN or SUPER_ADMIN, and other roles cannot manage restrictions](<apps/api/test/tenancy.e2e-spec.ts#L162>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L164>)
- [an ADMIN replaces their own tenant’s logo; every user of the tenant can load it, no one else](<apps/api/test/tenancy.e2e-spec.ts#L177>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L180>)
- [takes only PNG or JPEG, from those who may edit the tenant](<apps/api/test/tenancy.e2e-spec.ts#L202>) · [assertion](<apps/api/test/tenancy.e2e-spec.ts#L204>)

**tool-declarations.e2e-spec.ts**

- [keeps tool counts with warehouse staff; technicians read the list](<apps/api/test/tool-declarations.e2e-spec.ts#L53>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L54>)
- [needs items, valid counts, known tools and an attachment](<apps/api/test/tool-declarations.e2e-spec.ts#L59>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L60>)
- [shows technicians their own declarations, staff all of them, with private files](<apps/api/test/tool-declarations.e2e-spec.ts#L70>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L71>)
- [lets a technician withdraw their own declaration in the same month only](<apps/api/test/tool-declarations.e2e-spec.ts#L83>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L84>)
- [filters the staff list by technician and, for SUPER_ADMIN, by tenant](<apps/api/test/tool-declarations.e2e-spec.ts#L96>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L97>)
- [lists the technicians to filter by: the tenant for staff, only themselves for a technician](<apps/api/test/tool-declarations.e2e-spec.ts#L109>) · [assertion](<apps/api/test/tool-declarations.e2e-spec.ts#L110>)

**warehouse.e2e-spec.ts**

- [receive serials, reels and bulk into a warehouse, all or nothing](<apps/api/test/warehouse.e2e-spec.ts#L100>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L102>)
- [accept a 2,000-serial delivery with MACs (body over the 100 KB default)](<apps/api/test/warehouse.e2e-spec.ts#L114>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L117>)
- [move serials, reels and quantities, and never overdraw](<apps/api/test/warehouse.e2e-spec.ts#L123>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L125>)
- [serialize concurrent withdrawals on the balance row](<apps/api/test/warehouse.e2e-spec.ts#L139>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L143>)
- [moves serials and reels named by number](<apps/api/test/warehouse.e2e-spec.ts#L149>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L153>)
- [rejects the whole transfer and names every bad number with its reason](<apps/api/test/warehouse.e2e-spec.ts#L157>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L162>)
- [returns the same body shape on the ID path, and refuses both forms or duplicates in one item](<apps/api/test/warehouse.e2e-spec.ts#L173>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L176>)
- [moves a serial sent in other case, refuses case-only duplicates, and looks it up](<apps/api/test/warehouse.e2e-spec.ts#L184>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L187>)
- [draws from the crew’s location once the job is done, and reverses without deleting](<apps/api/test/warehouse.e2e-spec.ts#L197>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L205>)
- [rejects a usage reversal while its reel is at another location](<apps/api/test/warehouse.e2e-spec.ts#L238>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L247>)
- [checks stock at the location and returns a replaced unit as defective](<apps/api/test/warehouse.e2e-spec.ts#L264>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L268>)
- [stores office documents by content, privately, on the delivery](<apps/api/test/warehouse.e2e-spec.ts#L287>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L293>)
- [links the JO’s serial text to the installed unit, and unlinks on reversal](<apps/api/test/warehouse.e2e-spec.ts#L304>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L309>)
- [summarizes usable stock by location type and non-usable serials by status](<apps/api/test/warehouse.e2e-spec.ts#L315>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L319>)
- [receives a pulled-out unit once, as PULLED_OUT, and locks its serial text](<apps/api/test/warehouse.e2e-spec.ts#L331>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L335>)
- [records a terminated subscriber’s unit once, as TERMINATED](<apps/api/test/warehouse.e2e-spec.ts#L350>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L354>)
- [adjust bulk only, within stock, and stay in the tenant](<apps/api/test/warehouse.e2e-spec.ts#L367>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L369>)
- [requires a super admin to name the tenant on warehouse reads, and scopes to it](<apps/api/test/warehouse.e2e-spec.ts#L383>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L386>)
- [names the serial, reel and creator on movements, deliveries and recoveries](<apps/api/test/warehouse.e2e-spec.ts#L395>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L398>)
- [matches exactly, by material and location, and reports what is missing in order](<apps/api/test/warehouse.e2e-spec.ts#L405>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L407>)
- [returns every material holding the same number, and finds MAC clashes](<apps/api/test/warehouse.e2e-spec.ts#L413>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L417>)
- [stays in the tenant and needs warehouse read](<apps/api/test/warehouse.e2e-spec.ts#L422>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L424>)
- [allows more scans per minute than the global limit](<apps/api/test/warehouse.e2e-spec.ts#L428>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L430>)
- [lists usages newest first with job order, customer, crew, people and lines](<apps/api/test/warehouse.e2e-spec.ts#L447>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L450>)
- [filters by material (whole row kept), crew and q (JO number or serial, any case)](<apps/api/test/warehouse.e2e-spec.ts#L457>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L460>)
- [hides reversed usages by default; lines exclude reversal movements](<apps/api/test/warehouse.e2e-spec.ts#L467>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L469>)
- [from/to use the tenant timezone](<apps/api/test/warehouse.e2e-spec.ts#L477>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L482>)
- [undo needs a reason and keeps it on the usage](<apps/api/test/warehouse.e2e-spec.ts#L490>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L492>)
- [shows a replaced unit as a zero pull-out line, findable by serial, newest usage first](<apps/api/test/warehouse.e2e-spec.ts#L501>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L505>)
- [refuses an undo aimed at a usage that is no longer the live one](<apps/api/test/warehouse.e2e-spec.ts#L517>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L520>)
- [stays in the tenant, needs USAGE read, and a super admin names the tenant](<apps/api/test/warehouse.e2e-spec.ts#L529>) · [assertion](<apps/api/test/warehouse.e2e-spec.ts#L531>)

### Browser


**business-center.spec.ts**

- [Dispatch creates an inbound log and opens a repair from its concern and action](<apps/web/e2e/business-center.spec.ts#L56>) · [assertion](<apps/web/e2e/business-center.spec.ts#L64>)
- [BC records call-outs for ADS and PDS subscribers](<apps/web/e2e/business-center.spec.ts#L88>) · [assertion](<apps/web/e2e/business-center.spec.ts#L95>)
- [BC sees only eligible survey jobs and records ratings only when contacted](<apps/web/e2e/business-center.spec.ts#L107>) · [assertion](<apps/web/e2e/business-center.spec.ts#L109>)
- [BC records CX and both types of inquiries](<apps/web/e2e/business-center.spec.ts#L134>) · [assertion](<apps/web/e2e/business-center.spec.ts#L142>)
- [BC resolves an outage while Dispatch and Viewer have read-only access](<apps/web/e2e/business-center.spec.ts#L159>) · [assertion](<apps/web/e2e/business-center.spec.ts#L171>)

**collections.spec.ts**

- [Collections supports payment, import and reconciliation with separate sign-off users](<apps/web/e2e/collections.spec.ts#L18>) · [assertion](<apps/web/e2e/collections.spec.ts#L22>)

**deliveries.spec.ts**

- [Save says a location is missing](<apps/web/e2e/deliveries.spec.ts#L27>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L29>)
- [pasted serials skip blanks and repeats](<apps/web/e2e/deliveries.spec.ts#L33>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L39>)
- [a serial already in stock is flagged and blocks Save](<apps/web/e2e/deliveries.spec.ts#L48>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L52>)
- [saving opens the delivery panel](<apps/web/e2e/deliveries.spec.ts#L58>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L61>)
- [a document uploads, downloads and is removed](<apps/web/e2e/deliveries.spec.ts#L67>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L71>)
- [New delivery starts empty after a save](<apps/web/e2e/deliveries.spec.ts#L83>) · [assertion](<apps/web/e2e/deliveries.spec.ts#L85>)

**job-order-materials.spec.ts**

- [Maria's job order lists what her usage took](<apps/web/e2e/job-order-materials.spec.ts#L40>) · [assertion](<apps/web/e2e/job-order-materials.spec.ts#L44>)
- [encode Lena's materials from Crew Alpha](<apps/web/e2e/job-order-materials.spec.ts#L52>) · [assertion](<apps/web/e2e/job-order-materials.spec.ts#L55>)
- [undo from the job order reopens encoding](<apps/web/e2e/job-order-materials.spec.ts#L95>) · [assertion](<apps/web/e2e/job-order-materials.spec.ts#L102>)
- [viewer sees the materials but cannot encode or undo](<apps/web/e2e/job-order-materials.spec.ts#L108>) · [assertion](<apps/web/e2e/job-order-materials.spec.ts#L111>)

**job-order-records.spec.ts**

- [the sheet opens on Overview; Dispatches lists the attempt and how it ended](<apps/web/e2e/job-order-records.spec.ts#L35>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L37>)
- [log a call](<apps/web/e2e/job-order-records.spec.ts#L49>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L52>)
- [upload, download and remove an attachment](<apps/web/e2e/job-order-records.spec.ts#L70>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L73>)
- [a viewer reads the tabs without the buttons](<apps/web/e2e/job-order-records.spec.ts#L86>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L89>)
- [fill in Jose's pull-out record](<apps/web/e2e/job-order-records.spec.ts#L97>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L102>)
- [receive Jose's unit into the main warehouse](<apps/web/e2e/job-order-records.spec.ts#L119>) · [assertion](<apps/web/e2e/job-order-records.spec.ts#L127>)

**movements.spec.ts**

- [material filter survives a reload](<apps/web/e2e/movements.spec.ts#L28>)
- [incoming rows show +, outgoing rows show the minus sign](<apps/web/e2e/movements.spec.ts#L36>) · [assertion](<apps/web/e2e/movements.spec.ts#L37>)
- [a Delivery source link opens that delivery](<apps/web/e2e/movements.spec.ts#L41>) · [assertion](<apps/web/e2e/movements.spec.ts#L44>)
- [Stock panel View all lands on Movements filtered to ONU](<apps/web/e2e/movements.spec.ts#L49>) · [assertion](<apps/web/e2e/movements.spec.ts#L53>)

**new-job-order.spec.ts**

- [dispatch opens a repair for Maria from the Job orders page](<apps/web/e2e/new-job-order.spec.ts#L22>) · [assertion](<apps/web/e2e/new-job-order.spec.ts#L28>)
- [dispatch opens an instant install from Converge for Jose](<apps/web/e2e/new-job-order.spec.ts#L55>) · [assertion](<apps/web/e2e/new-job-order.spec.ts#L66>)
- [an admin opens a visit from Lena's customer panel](<apps/web/e2e/new-job-order.spec.ts#L85>) · [assertion](<apps/web/e2e/new-job-order.spec.ts#L93>)
- [dispatch opens an OSP job through the standard job-order flow](<apps/web/e2e/new-job-order.spec.ts#L101>) · [assertion](<apps/web/e2e/new-job-order.spec.ts#L110>)
- [a sales agent can't open a dispatch job order](<apps/web/e2e/new-job-order.spec.ts#L115>) · [assertion](<apps/web/e2e/new-job-order.spec.ts#L117>)

**phone.spec.ts**

- [the tab bar scrolls sideways](<apps/web/e2e/phone.spec.ts#L32>) · [assertion](<apps/web/e2e/phone.spec.ts#L35>)
- [KPI cards sit 2 by 2 with one-line labels](<apps/web/e2e/phone.spec.ts#L39>) · [assertion](<apps/web/e2e/phone.spec.ts#L41>)
- [no sideways page scroll on ${route}](<apps/web/e2e/phone.spec.ts#L59>) · [assertion](<apps/web/e2e/phone.spec.ts#L61>)
- [a material panel is full width with its own Close button](<apps/web/e2e/phone.spec.ts#L68>) · [assertion](<apps/web/e2e/phone.spec.ts#L72>)

**recoveries.spec.ts**

- [record Maria's installed ONU into Main warehouse](<apps/web/e2e/recoveries.spec.ts#L35>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L39>)
- [the recovered serial is Terminated at Main warehouse](<apps/web/e2e/recoveries.spec.ts#L50>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L53>)
- [a serial that is not installed is refused](<apps/web/e2e/recoveries.spec.ts#L58>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L61>)
- [Maria's usage can no longer be undone automatically](<apps/web/e2e/recoveries.spec.ts#L71>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L78>)
- [dispatch has no Recoveries tab](<apps/web/e2e/recoveries.spec.ts#L86>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L88>)
- [viewer sees the list but cannot record](<apps/web/e2e/recoveries.spec.ts#L92>) · [assertion](<apps/web/e2e/recoveries.spec.ts#L94>)

**reference-data.spec.ts**

- [an admin adds a plan that needs an ID, then changes its points](<apps/web/e2e/reference-data.spec.ts#L22>) · [assertion](<apps/web/e2e/reference-data.spec.ts#L27>)
- [an action that opens a job order, allowed on a concern](<apps/web/e2e/reference-data.spec.ts#L50>) · [assertion](<apps/web/e2e/reference-data.spec.ts#L57>)
- [a deactivated sales team leaves the list until Show inactive](<apps/web/e2e/reference-data.spec.ts#L71>) · [assertion](<apps/web/e2e/reference-data.spec.ts#L81>)
- [a super admin picks a tenant before editing its lists](<apps/web/e2e/reference-data.spec.ts#L86>) · [assertion](<apps/web/e2e/reference-data.spec.ts#L89>)

**reporting.spec.ts**

- [dashboard dates use tenant days and dashboard tabs use module permissions](<apps/web/e2e/reporting.spec.ts#L21>) · [assertion](<apps/web/e2e/reporting.spec.ts#L28>)
- [queues an Excel report, downloads it, and filters platform history by tenant](<apps/web/e2e/reporting.spec.ts#L63>) · [assertion](<apps/web/e2e/reporting.spec.ts#L70>)
- [shows a worker failure and offers no download for the failed request](<apps/web/e2e/reporting.spec.ts#L95>) · [assertion](<apps/web/e2e/reporting.spec.ts#L109>)
- [admin can create and edit a target while a sales agent has no management controls](<apps/web/e2e/reporting.spec.ts#L117>) · [assertion](<apps/web/e2e/reporting.spec.ts#L129>)

**role-restrictions.spec.ts**

- [an admin lists the roles they can narrow, with only the modules each role has](<apps/web/e2e/role-restrictions.spec.ts#L21>) · [assertion](<apps/web/e2e/role-restrictions.spec.ts#L26>)
- [switching Warehouse off for Dispatch takes it away, switching it on gives it back](<apps/web/e2e/role-restrictions.spec.ts#L34>) · [assertion](<apps/web/e2e/role-restrictions.spec.ts#L36>)

**roles.spec.ts**

- [viewer: every tab except Setup → Tools, no action buttons](<apps/web/e2e/roles.spec.ts#L37>) · [assertion](<apps/web/e2e/roles.spec.ts#L39>)
- [dispatch: no Recoveries tab, Tool declarations to read, no warehouse action buttons](<apps/web/e2e/roles.spec.ts#L46>) · [assertion](<apps/web/e2e/roles.spec.ts#L48>)
- [root: pick a tenant, then Demo MSP's stock](<apps/web/e2e/roles.spec.ts#L57>) · [assertion](<apps/web/e2e/roles.spec.ts#L59>)
- [sales: /warehouse is not available](<apps/web/e2e/roles.spec.ts#L65>) · [assertion](<apps/web/e2e/roles.spec.ts#L67>)

**sar.spec.ts**

- [a technician signs and corrects a SAR on a phone and Dispatch downloads the PDF](<apps/web/e2e/sar.spec.ts#L20>) · [assertion](<apps/web/e2e/sar.spec.ts#L30>)

**serials.spec.ts**

- [search finds a serial regardless of case](<apps/web/e2e/serials.spec.ts#L20>) · [assertion](<apps/web/e2e/serials.spec.ts#L24>)
- [status filter Installed](<apps/web/e2e/serials.spec.ts#L28>) · [assertion](<apps/web/e2e/serials.spec.ts#L32>)
- [location filter Crew Alpha shows only crew serials](<apps/web/e2e/serials.spec.ts#L37>) · [assertion](<apps/web/e2e/serials.spec.ts#L41>)
- [Next then Previous changes then restores the first row](<apps/web/e2e/serials.spec.ts#L45>) · [assertion](<apps/web/e2e/serials.spec.ts#L49>)
- [Reels tab shows R-0001](<apps/web/e2e/serials.spec.ts#L58>) · [assertion](<apps/web/e2e/serials.spec.ts#L60>)

**setup.spec.ts**

- [create unit, category, location and material; Stock lists the material with zeros](<apps/web/e2e/setup.spec.ts#L28>) · [assertion](<apps/web/e2e/setup.spec.ts#L45>)
- [deactivated material leaves Stock and the transfer picker, and returns under Show inactive](<apps/web/e2e/setup.spec.ts#L49>) · [assertion](<apps/web/e2e/setup.spec.ts#L54>)
- [duplicate unit shows the API's message](<apps/web/e2e/setup.spec.ts#L71>) · [assertion](<apps/web/e2e/setup.spec.ts#L77>)

**stock.spec.ts**

- [KPI cards: ONU 25 in warehouses, 3 with crews](<apps/web/e2e/stock.spec.ts#L20>) · [assertion](<apps/web/e2e/stock.spec.ts#L24>)
- [click ONU-HG8145: balances, latest movements, serial counts](<apps/web/e2e/stock.spec.ts#L28>) · [assertion](<apps/web/e2e/stock.spec.ts#L30>)
- [Adjust stock: FC-SC-APC at Main warehouse -1 reads 479](<apps/web/e2e/stock.spec.ts#L43>) · [assertion](<apps/web/e2e/stock.spec.ts#L53>)

**technician.spec.ts**

- [a technician lands on Today: the open visit first, the closed ones under Done](<apps/web/e2e/technician.spec.ts#L21>) · [assertion](<apps/web/e2e/technician.spec.ts#L22>)
- [the job sheet shows what the crew needs, without staff actions, and takes field photos](<apps/web/e2e/technician.spec.ts#L36>) · [assertion](<apps/web/e2e/technician.spec.ts#L39>)
- [declare tools with a photo, then withdraw the declaration](<apps/web/e2e/technician.spec.ts#L52>) · [assertion](<apps/web/e2e/technician.spec.ts#L54>)

**tenant-logo.spec.ts**

- [an admin uploads the tenant logo; everyone in the tenant sees it in the sidebar](<apps/web/e2e/tenant-logo.spec.ts#L22>) · [assertion](<apps/web/e2e/tenant-logo.spec.ts#L25>)
- [removing it brings the Nexus logo back](<apps/web/e2e/tenant-logo.spec.ts#L41>) · [assertion](<apps/web/e2e/tenant-logo.spec.ts#L43>)

**tool-declarations.spec.ts**

- [a technician declares a cleaver with one missing](<apps/web/e2e/tool-declarations.spec.ts#L22>) · [assertion](<apps/web/e2e/tool-declarations.spec.ts#L33>)
- [inventory staff see it under Warehouse → Tool declarations, filter by technician, open the evidence](<apps/web/e2e/tool-declarations.spec.ts#L36>) · [assertion](<apps/web/e2e/tool-declarations.spec.ts#L39>)
- [viewer: no Tool declarations tab, and the URL is not found](<apps/web/e2e/tool-declarations.spec.ts#L59>) · [assertion](<apps/web/e2e/tool-declarations.spec.ts#L61>)

**transfers.spec.ts**

- [scanned serials are checked at the source](<apps/web/e2e/transfers.spec.ts#L37>) · [assertion](<apps/web/e2e/transfers.spec.ts#L46>)
- [saving without the bad rows lands on Movements](<apps/web/e2e/transfers.spec.ts#L53>) · [assertion](<apps/web/e2e/transfers.spec.ts#L57>)
- [a unit moved from another tab is flagged on save](<apps/web/e2e/transfers.spec.ts#L63>) · [assertion](<apps/web/e2e/transfers.spec.ts#L75>)
- [a bulk quantity above Available warns and is refused](<apps/web/e2e/transfers.spec.ts#L83>) · [assertion](<apps/web/e2e/transfers.spec.ts#L88>)
- [New transfer starts empty after a save](<apps/web/e2e/transfers.spec.ts#L95>) · [assertion](<apps/web/e2e/transfers.spec.ts#L99>)

**usage.spec.ts**

- [tabs in order, two live usages](<apps/web/e2e/usage.spec.ts#L32>) · [assertion](<apps/web/e2e/usage.spec.ts#L34>)
- [material and serial search narrow to Maria and survive a reload](<apps/web/e2e/usage.spec.ts#L51>) · [assertion](<apps/web/e2e/usage.spec.ts#L54>)
- [a JO number opens the job order in place](<apps/web/e2e/usage.spec.ts#L70>) · [assertion](<apps/web/e2e/usage.spec.ts#L74>)
- [Jose's panel lists his lines](<apps/web/e2e/usage.spec.ts#L80>) · [assertion](<apps/web/e2e/usage.spec.ts#L84>)
- [Show reversed: Lena's reversed usage, no Undo](<apps/web/e2e/usage.spec.ts#L90>) · [assertion](<apps/web/e2e/usage.spec.ts#L93>)
- [Undo Jose's usage needs a reason, then reverses it](<apps/web/e2e/usage.spec.ts#L102>) · [assertion](<apps/web/e2e/usage.spec.ts#L107>)
- [the undone serial is back at Crew Alpha](<apps/web/e2e/usage.spec.ts#L120>) · [assertion](<apps/web/e2e/usage.spec.ts#L123>)
- [dispatch can undo Maria's usage](<apps/web/e2e/usage.spec.ts#L128>) · [assertion](<apps/web/e2e/usage.spec.ts#L131>)
- [viewer sees Usage but no Undo](<apps/web/e2e/usage.spec.ts#L134>) · [assertion](<apps/web/e2e/usage.spec.ts#L136>)
- [375 px: core columns only, full-width panel with its own Close](<apps/web/e2e/usage.spec.ts#L142>) · [assertion](<apps/web/e2e/usage.spec.ts#L145>)
