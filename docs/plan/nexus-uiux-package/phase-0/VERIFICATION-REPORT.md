# Nexus verification report — UI/UX Phase 0

**Status** PARTIALLY VERIFIED. Automated suites and representative interactive audits ran. Local Compose, complete manual WCAG verification and exhaustive interaction states remain open. The owner confirmed that the authorized merge of PR #23 constitutes final Phase 0 approval.

## Identity and scope

On 13 December 2026 in Asia/Manila, fetched main and the clean local checkout both resolved to `3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4`. Branch `audit/uiux-phase-0` contains the documentation follow-up for the same tree of product sources. The original audit commit is `6959052065251a6ec972c07a7e5294948e9da7ad`. Closeout fetch confirmed it was the remote branch tip and direct child of the unchanged main baseline.

Superpowers guided scope and planning, systematic debugging of process, font and locator assumptions, fresh independent review, and verification before committing. Product TDD was inapplicable to discovery. Read the tracked execution package in `docs/plan/nexus-uiux-package/`, repository and app instructions, ADRs 0001–0012, design system, frontend plan, and progress report. See the [prioritized plan](AUDIT-AND-REMEDIATION.md), [coverage ledger](COVERAGE.md) and [registry inventory](SHADCN-INVENTORY.md).

## Environment

- Windows x64, Node 26.13.1, pinned pnpm 12.15.0 for final checks, Playwright 1.65.1 with Chromium 159.0.8154.6, PostgreSQL 19.0, Prisma 7.10.1 and Vitest 4.1.12. App versions were Next 16.4.6, React 19.3.0, Tailwind 4.3.3, shadcn 4.23.0 and Radix UI 1.8.1.
- Disposable cluster in `%TEMP%/nexus-uiux-3536b89/pg` bound to `127.0.0.1:55490`. Checked database name, server address, port and `data_directory`. Separate `nexus_test`, `nexus_test_audit` and `nexus_test_browser` databases served API E2E, exploratory and browser suites.
- Built from an exact Git archive with frozen dependencies. Checked exploratory API `localhost:3100/auth/me` (401), web `localhost:3101/login` (200) and listening PIDs. Exploratory web bound loopback, and Nest used its default listen behavior. Requests were local and uploads were isolated. The full Chromium suite used the unchanged one-worker config with `CI=1` to disable server reuse, generated test credentials and the archive's private `.e2e-uploads`.
- Exploration used en-PH, Asia/Manila, reduced motion and touch emulation for the technician. The seed supplied Demo MSP and all nine role types, with synthetic business records. Audit Blue MSP was created with `#163b54` and both tenants were checked in the platform switcher.
- Sandboxed `pg_ctl` could not create a restricted token. Direct `postgres.exe` started the disposable instance. The first build hit font fetch and pnpm lock issues. The network-enabled isolated build passed unchanged. An exploratory worker logged missing tables before migration and seeding.

## Automated command evidence

Commands ran in the exact archive unless indicated. Test secrets were passed via process environment.

| Invoked command | Exit | Counts and elapsed | Local log |
| --- | --- | --- | --- |
| `pnpm.cmd install --offline --frozen-lockfile` | 0 | 1,040 packages from local store, 35 s | `install.log`. Prisma preinstall emitted a Node version notice. |
| `pnpm.cmd --filter @nexus/shared build`, `pnpm.cmd --filter @nexus/api db:generate` | 0 / 0 | Also repeated by the final build | `shared-build.log`, `prisma-generate.log`, `isolated-build.log`. |
| `pnpm.cmd lint` | 0 | 16.6 s, API warnings | `isolated-lint.log`. |
| `pnpm.cmd typecheck` | 0 | 10.7 s | `isolated-types.log`. |
| `pnpm.cmd test` | 0 | 69 passed, no failures/skips, 3.1 s | `isolated-unit.log`. Eight shared and 61 API. |
| `pnpm.cmd test:e2e` | 0 | 237 passed in 12 files, no failures/skips, 173.1 s | `api-e2e.log`. Clean checkout, disposable DB with 20 migrations. Contains deliberate test exceptions and a pg deprecation notice. |
| `pnpm.cmd build` with verified local `NEXT_PUBLIC_API_URL` | 0 | 28.8 s | `isolated-build.log`. Initial setup build exit 1. |
| `node --check` for eight `.github/scripts/*smoke.mjs` files | 0 | Eight syntax checks, 0.4 s | PowerShell output. Syntax only. |
| `pnpm.cmd test:browser` with `CI=1` | 0 | 126 passed, no failures/skips reported, 343.3 s | `browser-suite.log`, `browser-html/index.html`. |
| `node <audit-dir>/interactive.cjs`, `focused.cjs`, `supplement.cjs` | 0 exit for each script, per-case results recorded | 96 initial visits or measurements, 58 steps, five caught locator timeouts | `artifacts/interactive.json`, `focused.json`, `supplement.json`. Three timeouts reflect denied-route assumptions, one was the drawer Escape failure and one incorrectly expected a dialog on desktop. |
| Local Compose | Not run | Docker unavailable | Exact-baseline hosted push CI check passed. Its PR-only Compose matrix was skipped. [GitHub Actions run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49009887039) |

Passing suites exercised password change/recovery, tenant logos and restrictions, stale Sales/Dispatch/Business Center cases, Warehouse mutations, SAR and field evidence, Collections and reporting. Timings are host invocation timings. No comparative performance experiment or private S3 rehearsal was run locally.

## Interactive browser and accessibility

Playwright drove navigation, inputs, filters, tabs, panels, tenant and technician mutations and real API read-back. A controlled customer list GET returned a synthetic 503 on three attempts. The table stayed blank without Retry. Removing interception and reloading recovered rows. Focused reruns used the desktop aside and phone sheet and waited for URL, selected state or data to verify Sales queues, Dispatch Crews and Dashboard panels.

Axe-core 4.14.1 from a scratch tarball scanned selected states using WCAG 2.0/2.1 A and AA and WCAG 2.2 AA tags. Invalid login had one 4.30:1 target and Dashboard had seven 3.93:1 targets. SAR returned no violations and `aria-hidden-focus` incomplete. Manual checks reproduced the non-focusable signature canvas, customer row and close-focus issue, mobile drawer Escape failure and Warehouse Setup reflow. Full assistive technology, zoom, hardware touch and all-state accessibility remain open.

Primary logs recorded 14 HTTP errors and 14 corresponding console resource errors. Eleven were expected 401 refresh responses on fresh sessions and one was an intentional invalid login. A Sales Agent Dispatch board read returned 403. A tool-detail read after withdrawal returned 404. Thirteen requests were recorded as Chromium cancellations. No uncaught page exception was recorded.

### Browser artifacts

The original browser measurements and screenshots were recovered and copied into host-local retention. See the [evidence manifest](EVIDENCE-MANIFEST.md) for artifacts, checksums and replay steps.

| ID | File | Inspected state |
| --- | --- | --- |
| E01 | `01-login-invalid-phone.png` | Invalid login and low contrast at 360 px. |
| E02 | `02-brand-tenant-settings.png` | Saved Audit Blue MSP value and preview under platform identity. |
| E03 | `03-technician-denied.png` | Initial filename reflects attempted case. The image shows allowed own-scope job orders. |
| E05 | `05-dashboard-768.png`, `05-dashboard-320.png` | Expanded tablet rail and measured phone reflow. |
| E06 | `06-dashboard-dark-os.png` | Light UI under dark OS preference and low-contrast sidebar. |
| E07 | `07-reflow-warehouse-setup.png` | 320 px Setup with clipped inner tabs. |
| E08 | `08-mobile-nav.png` | Drawer without visible Close. |
| E09/E10 | `09-field-today.png`, `10-field-sar.png` | Assigned visit, Call and unsigned signature pads. |
| E11 | `11-field-tools-validation.png` | Invalid count and file evidence control at 360 px. |
| E12/E13 | `12-customer-desktop-aside.png`, `13-customer-phone-sheet.png` | KYC desktop aside and phone sheet. |
| E14 | `14-dispatch-crews.png` | Crews panel after URL selection. |
| E15 | `15-customer-read-error.png` | No rows, failure notice or Retry after controlled 503s. |
| E17/E18 | `17-voluntary-change-phone.png`, `18-dashboard-business-center.png` | Voluntary password form and loaded Business Center dashboard tab. |
| E19 | `19-customer-phone-controls.png` | Edit and Close hit rectangles overlap by 20 × 20 CSS px at 390 px. |

## Independent review

Fresh-context reviewer `independent_review` ran a separate read-only browser session, compared registry output and reviewed source, screenshots, logs and the audit documentation.

| Review evidence | Result and disposition |
| --- | --- |
| R1 · `node <audit-dir>/independent-audit.cjs` | Independently reproduced the 356 px document at 320, with no page overflow at 360/390. Confirmed drawer Escape failure, seven sidebar contrast nodes and unchanged light canvas despite dark OS. Inspected `independent-320-setup.png`. |
| Source and artifact inspection | Confirmed the Viewer Settings and Sales Agent Dispatch recovery findings from source and primary logs. Corrected the technician route to allowed own-scope and documented the actual 404 transport status. Challenged the desktop panel and asynchronous tab locator assumptions, which were reconciled by focused reruns. |
| Registry replay | Verified downloaded hashes for Button and Sidebar. Identified CRLF-only raw comparison differences. Independently replayed all 21 targeted previews with each CLI and verified saved hashes, then recanonicalized generated and local sources. Eighteen match, and Sidebar, Sonner and Switch differ. |
| Documentation | Reviewed the audit, coverage, registry and verification drafts. The docs record coverage and local-artifact retention limits. |

## Closeout verification

The historical results above retain their original scope and counts. Closeout verified the hosted baseline push run had the exact product SHA, a successful Node 24 check and a skipped PR-only job. The closeout PR, current CI job results and independent review are tracked in the [handover](PHASE-1-HANDOVER.md). Local Docker remains unavailable.

### Targeted Playwright replay

A fresh archive of the exact baseline passed `pnpm.cmd install --offline --frozen-lockfile` and `pnpm.cmd build` with `NEXT_PUBLIC_API_URL=http://localhost:3100`. The launcher then ran the migration-backed warehouse demo seed and `node replay.cjs`, both exit 0. Windows used Node 26.13.1, pnpm 12.15.0, PostgreSQL 19 on loopback port 55491, Playwright 1.65.1, Chromium 159.0.8154.6 and the retained axe-core 4.14.1. PostgreSQL database, listener PIDs and expected HTTP responses were checked before browser interaction. A Windows PowerShell native stderr handling issue and two exploratory locator mismatches were corrected in the scratch harness. Only the final replay counts as complete.

| Evidence | Observed on the unchanged baseline |
| --- | --- |
| C01 | The invalid login error at 360 x 900 CSS px measured 4.30:1. The 1440 x 900 CSS px Admin Dashboard had seven contrast targets at 3.93:1. |
| C02 | The tenant `--primary` changed from `#111827` to persisted `#163b54`, displayed as 11.7:1 with white text by the form. A white brand showed an error and disabled Save. The generated PNG decoded from an authenticated response after navigation, and the anonymous logo request returned 401. Canvas remained `rgb(249, 250, 251)` under light and dark OS preferences. |
| C03 | Super Admin kept the Nexus logo and `#111827` primary before and after selecting the branded tenant. The desktop selector showed the selected tenant. Its overlay sampled `rgb(255, 255, 255)` background and `rgb(17, 24, 39)` text. The sidebar was visible without a drawer trigger at 1023/1024/1025 CSS px and the document matched viewport width at each size. At 1023 px this differs from the approved future breakpoint. |

All six screenshots were inspected. Browser listeners recorded four expected 401 responses from login/refresh, corresponding resource console messages, four authenticated logo responses and zero uncaught page errors or request failures. The separate anonymous logo check also returned 401. These measurements sample one tenant in default and branded states and one platform context. Cross-tenant cache and late-response coverage remain in G10. The system preference emulation verified existing light-only behavior.

The retained original and replay evidence support the sampled cases. The [gap matrix](COVERAGE.md#closeout-gap-disposition-matrix) identifies additional matching baseline measurements before affected implementation and future verification by phase. The [owner decisions](OWNER-DECISIONS.md) supplement the specification.

## Environment cleanup

The original API, web and PostgreSQL ports (3100, 3101 and 55490) had no listeners at closeout inspection. The stale PostgreSQL PID file identified the disposable cluster and its original port, and its PID was no longer active. After verifying retained artifact hashes, closeout removed the verified disposable `pg`, `exploratory-uploads` and `source/apps/api/.e2e-uploads` directories under the audit root. Each path was resolved under the audit root, checked for reparse points and verified absent afterward. Closeout then stopped the fresh replay listeners and removed only its three disposable cluster directories (including setup attempts) and its private upload directory after retaining the replay artifacts. All four resolved paths were verified absent.
