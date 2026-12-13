# Phase 0 evidence manifest

**Audited product** `3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4` · **Original audit** `6959052065251a6ec972c07a7e5294948e9da7ad`

The original evidence was found in `%TEMP%/nexus-uiux-3536b89/`. Closeout copied 192 selected files byte-for-byte to the host-local `%LOCALAPPDATA%/NexusAudit/3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4/original/`. Paths below are relative to that directory. The adjacent `SHA256.json` records each relative path, size and SHA-256 verified against the original. Its SHA-256 is `47758468974104283c9f32e95f6bda78b401405dc1961b38359766fe0967e3b9`.

The host-local copy is outside the repository and temporary directory. Access depends on this host and its local permissions. Treat all raw files as restricted. Credential-pattern triage flagged the HTML report for inspection, and encoded report content, attachments, scripts and logs are withheld from external sharing. No original artifacts were uploaded. Database files, upload directories, browser state, environment files and source/build trees are excluded from retention. Use the vetted observations and reproduction steps in Git for public review.

## Original browser and accessibility evidence

Every entry below is from the same baseline. E04 and E16 were never assigned in the audit. E03 documents permitted own-scope access.

| Evidence | Retained artifact | Reproduce on synthetic fixtures |
| --- | --- | --- |
| E01 | `artifacts/01-login-invalid-phone.png` | Anonymous, 360 px, submit invalid sign-in and scan the error. |
| E02 | `artifacts/02-brand-tenant-settings.png` | Super Admin, create and select the second synthetic tenant, save its brand and reread Tenant settings. |
| E03 | `artifacts/03-technician-denied.png` | Assigned technician, visit Job orders and confirm own-scope visibility. |
| E05 | `artifacts/05-dashboard-768.png`, `artifacts/05-dashboard-320.png` | Sign in as Admin and measure Dashboard layout at named widths. |
| E06 | `artifacts/06-dashboard-dark-os.png` | Emulate dark OS preference and reload Dashboard. Record canvas and sidebar contrast. |
| E07 | `artifacts/07-reflow-warehouse-setup.png` | At 320 px visit Warehouse Setup and compare document and viewport widths. |
| E08 | `artifacts/08-mobile-nav.png` | Open the drawer by keyboard at 320 px and attempt Escape dismissal. |
| E09–E10 | `artifacts/09-field-today.png`, `artifacts/10-field-sar.png` | Assigned technician at 390 px, open Today job and SAR. Inspect unsigned validation and canvas focus. |
| E11 | `artifacts/11-field-tools-validation.png` | Technician at 360 px, open Tools declaration and exercise invalid count and a synthetic file. |
| E12–E13 | `artifacts/12-customer-desktop-aside.png`, `artifacts/13-customer-phone-sheet.png` | Admin searches for a synthetic customer. Open the result on desktop and phone and inspect tabs and dismissal focus. |
| E14 | `artifacts/14-dispatch-crews.png` | Admin, select Dispatch Crews and wait for URL and panel. |
| E15 | `artifacts/15-customer-read-error.png` | In Playwright intercept only the customer list read with a synthetic 503, then restore and reload. |
| E17–E18 | `artifacts/17-voluntary-change-phone.png`, `artifacts/18-dashboard-business-center.png` | Admin, visit voluntary password form and wait for Dashboard Business Center panel. |
| E19 | `artifacts/19-customer-phone-controls.png` | At 390 px wait for the customer sheet animation, then measure Edit/Close hit rectangles. |
| Axe and interactions | `artifacts/{interactive,focused,supplement}.json`, `interactive.log`, `{interactive,focused,supplement}.cjs`, `axe/package/` | Run the original Playwright scripts from a scratch copy with verified UI/API endpoints. Axe results for invalid login, Dashboard and unsigned SAR are embedded in `interactive.json`. |
| R1 | `independent-audit.cjs`, `independent-320-setup.png` | Launch independent Admin session and repeat Setup reflow, drawer Escape and OS-dark measurements. Reviewer observations are in the [verification report](VERIFICATION-REPORT.md#independent-review). |

## Original suites, registry and runtime

| Evidence | Retained artifact and reproduction |
| --- | --- |
| Automated suites | `install.log`, `shared-build.log`, `prisma-generate.log`, `isolated-{lint,types,unit,build}.log`, `api-e2e.log` and `browser-suite.log`. Use the exact commands in the [verification report](VERIFICATION-REPORT.md#automated-command-evidence). |
| Playwright report | `browser-html/index.html` and its `data/` attachment. Generate with the existing browser suite and report configuration. Keep the raw report local. |
| Registry and source census | `*.registry.json`, `shadcn-*.json`, `tree-*.json`, `canonical/`, `generated*/`, `registry-fixture/`, `cli-*.log`, comparison scripts/JSON and `source-census.*`. Replay the official Radix Nova comparisons using the pinned references, hashes and commands in the [inventory](SHADCN-INVENTORY.md). |
| Environment and fixture | [Audit environment](VERIFICATION-REPORT.md#environment), `seed.log`, `postgres-direct.log`, and exploratory/supplemental API and web logs. Recreate from committed Prisma migrations, the repository seed and synthetic fixture steps in the browser scripts. |

## Replay safeguards

1. Extract `git archive 3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4` into a new scratch `source/` and run a frozen install with pnpm 12.15.0. Build shared, generate Prisma and build the exact app with the verified disposable API URL.
2. Provision disposable PostgreSQL on loopback with separate fresh databases for API E2E, browser E2E and exploration. Check database and cluster identity before any truncating command. Deploy migrations, and use the repository seed on the exploratory database. Use synthetic accounts, process-scoped generated secrets and private disposable uploads.
3. For the existing suite use `CI=1`, the isolated `TEST_DATABASE_URL` and `pnpm test:browser`. For exploratory scripts start the seeded production app on the expected API/web ports 3100/3101 after confirming they are unused and verify build, listener and fixture identity. Review scripts before replay, supply current synthetic credentials and run from a scratch copy so outputs cannot overwrite the retained originals.
4. Inspect actual screenshots, logs and persisted outcomes. Record the browser, runtime, roles, viewport, commands and exit codes. Label any new run as a reproduction at the checked revision. Review all content and embedded attachments before providing any external artifact access.

Hosted results for the closeout are linked from the [handover](PHASE-1-HANDOVER.md). No original audit case was relabeled as a new browser reproduction.

## Closeout replay evidence

**Origin** Newly reproduced at product baseline `3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4`. The sibling `closeout-replay/` directory holds 19 files including six inspected screenshots, structured measurements, scripts and install/build/runtime logs. Its `SHA256.json` digest is `ac25698b24af3e44739a2e9529f4952f1051e1be260cec36585a9f780f6acdcf`. Retention is host-local under the same rules as the originals.

| ID | Retained artifacts | State and replay |
| --- | --- | --- |
| C01 | `01-invalid-login-light-360.png`, `02-default-dashboard-light.png`, `observations.json` | Submit invalid login at 360 CSS px and scan contrast. Sign in as the default-brand Admin at desktop and scan Dashboard. |
| C02 | `03-tenant-branded-settings-light.png`, `06-tenant-branded-dark-os.png`, `observations.json` | Reject the white brand in Settings, save the accepted brand, upload a generated PNG and navigate to read back both. Compare light and dark OS emulation, and check anonymous access to the logo receives HTTP 401. |
| C03 | `04-platform-tenant-menu-light.png`, `05-platform-selected-tenant-light.png`, `observations.json` | Super Admin opens the scope overlay and selects the branded tenant. Compare the Nexus branding and scope label before/after. Measure the current sidebar and document width at 1023, 1024 and 1025 CSS px. |
| C04 | `replay.cjs`, `start-replay.ps1`, `{install,build,seed,init,stop}.log`, `db-identity.txt`, `{api,web}.{out,err}` | Rebuild from the exact Git archive, confirm isolated process/database identity, seed with the repository script and run the interactive browser replay. |

For a fresh run, use the scratch tree layout above and the retained launcher as the command reference. It creates an isolated PostgreSQL 19 cluster on 55491, starts the built API and web, checks their PID and HTTP status, seeds `nexus_test_closeout` with `node apps/api/scripts/seed-warehouse-demo.mjs`, then runs `node replay.cjs` with generated environment credentials and the disposable seed password. Run against a new scratch root and stop the three services before cleanup. The launcher uses the local Node, pnpm and PostgreSQL executables. Its scratch paths and ports may need adjustment on another host.
