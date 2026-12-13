# Nexus UI/UX Phase 01 verification

**Status:** VERIFIED for the approved Phase 01 foundation on tested code commit `be6414a0e3526817e84bb2b115767739b8e78982`. The evidence-only follow-up carries the same executable tree. The current merge gate follows the exact PR head with [live results on PR #24](https://github.com/vitalminds-devops/nexus-app-live/pull/24/checks).

## Identity and scope

13 December 2026, Asia/Manila. Branch `feat/uiux-phase-01-foundation` from `origin/main` at `d30a379060086596b129d69fba52d69c817212a2`. The owner confirmed the authorized merge of Phase 0 [PR #23](https://github.com/vitalminds-devops/nexus-app-live/pull/23). All eight jobs passed on its final source revision. The merge tree matched that revision. Original and closeout replay manifest hashes matched all 211 files. [Final Phase 0 run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49055148990) · [Approved scope](../phase-0/OWNER-DECISIONS.md)

Scope covers contrast and branding UX-03, theme preferences UX-08, and compatible registry provenance UX-09. The theme provider surrounds the existing provider tree. Its `nexus-theme` storage entry contains only the preference. Radix Nova, Geist and Lucide remain. Tenant settings validation, permissions, scope ownership, session lifecycle and API behavior are untouched. The Phase 0 approved breakpoint and SAR work remain assigned to later phases. Superpowers guided requirements review, isolated baseline replay, planning, test-first preference regressions, independent review and verification. See the [coverage ledger](COVERAGE.md) and [checklist](ACCEPTANCE-CHECKLIST.md).

## Environment and baseline

Local verification used Windows, Node 24.23.0 for the implementation suites and pnpm 12.15.0. Chromium 159.0.8154.6 ran on Playwright 1.65.1. Browser explorations used en-PH, Asia/Manila and reduced motion. A fresh local PostgreSQL 19 cluster served each replay against checked disposable database names and paths, generated process secrets and isolated local uploads. The real Nexus web and API listeners were checked by PID and readiness response. Demo MSP and the other synthetic records came from the repository seed. The retained baseline build was checked against product commit `3536b89`, which has the same product, lockfile and workflow tree as the Phase 0 merge `d30a379`.

Reviewed synthetic screenshots, structured measurements and registry previews were retained at `%LOCALAPPDATA%/NexusAudit/phase-01-d30a379/` in `before/`, `after/` and `registry/`. The 21-file manifest has SHA-256 `015188401d79e4d0039147f908c5d4a2d8e03490d2b59e87376d12fc9694f033`. Raw logs and replay scripts remain host-local under `%TEMP%/nexus-uiux-phase01-evidence/`. The Phase 0 retention procedure applies to transfer of raw artifacts. [Original baseline and replay safeguards](../phase-0/EVIDENCE-MANIFEST.md)

## Findings and evidence

| Finding | Phase 01 change | Observed result |
| --- | --- | --- |
| UX-03 P1 | Centralized surface, focus, sidebar and semantic text pairs. Paired tenant fills with the validated white foreground. Applied neutral active module indicators. | A 4.30:1 login alert and seven 3.93:1 sidebar targets became zero violations in those sampled light states. Invalid Dark login also had zero contrast-rule findings. A synthetic branded logo decoded after authenticated read-back. Anonymous read returned 401. |
| UX-08 P1 | Documented shadcn Next.js theme provider, official Dropdown Menu radio choices, logo asset selection and official Sonner theme. | Default OS Dark rendered a Dark canvas, palette and logo. The menu's earlier Light surface `rgb(255,255,255)` became `rgb(34,43,56)` in Dark with text `rgb(243,244,246)`. Live keyboard and mobile interaction exercised selection, Escape and focus return. |
| UX-09 P1 | Evaluated and pinned shadcn 4.24.1, restored official Sonner and used existing Button and Dropdown Menu. | Both CLI versions emitted identical Sonner source and identical Button, Dropdown Menu and Sonner dry-run file and dependency plans. The Radix Nova preset is unchanged. |

## Registry provenance

Verified npm `latest` as shadcn 4.24.1. On Node 24, copied `components.json`, the web manifest and TypeScript config, and `src/app/globals.css` into an isolated fixture. For each version `4.23.0` and `4.24.1`, ran `npx --yes shadcn@<version> add sonner --view src/components/ui/sonner.tsx` and `npx --yes shadcn@<version> add button dropdown-menu sonner --dry-run`. The previews matched byte for byte by command. Dependencies were `cn`, `sonner` and `next-themes`. The canonical Sonner generated body hashes to `2dd975ad2170ba2570b00e58713dcbda90f26a7fffdaceb1ef7255f450c2d2a6` after line-ending and trailing-whitespace normalization. Independent review matched the installed source to that output. Fixture output is under `registry/`.

Candidate transitive changes are limited to shadcn's registry and ts-morph graph, including `@shadcn/registry` 0.3.1, `ts-morph` 28.0.0 and its updated glob resolution. Next.js, React, Tailwind, Radix and Sonner remain at their existing versions. The only new web runtime dependency is `next-themes` 0.4.6, used for the official Sonner integration, pre-hydration class and OS/media and storage synchronization. Product code added no new primitive family. The Phase 0 census tracks the existing Sidebar and Switch deltas for their assigned consumer work. [Registry JSON](https://ui.shadcn.com/r/styles/radix-nova/sonner.json) · [CLI release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.24.1) · [Phase 0 inventory](../phase-0/SHADCN-INVENTORY.md)

## Automated checks

| Command | Observed outcome | Log |
| --- | --- | --- |
| `pnpm.cmd install --frozen-lockfile` | Exit 0 on Node 24 | `frozen-install.log` |
| `pnpm.cmd lint` | Exit 0, existing API warnings | `lint.log` |
| `pnpm.cmd typecheck` | Exit 0 on the implementation, prior to the expanded theme tests | `typecheck.log` |
| `pnpm.cmd test` | Exit 0, 69 unit tests passed | `unit.log` |
| `pnpm.cmd build` | Exit 0, local isolated API URL | `build.log` |
| `node --check` for the eight existing Compose smoke scripts | All eight passed. Targeted theme ESLint and web TypeScript also passed after the test correction. | Local command output |
| `pnpm.cmd --filter @nexus/web exec playwright test theme.spec.ts --retries=0` | Baseline exited 1 with 2 expected failures. First implementation run exited 0 with 2 passed in 29.9 seconds. | `red-browser.log`, `green-browser.log` |
| `pnpm.cmd test:e2e` initial local environment | Exit 1, 236 passed and 1 failed. PostgreSQL inherited WIN1252 from the Windows locale and refused the existing Unicode customer email with SQLSTATE 22P05. The test passed at the previous UTF-8 baseline. The rerun uses a fresh cluster initialized with UTF-8 and locale C. There is no API or test assertion change for this environment issue. | `all-init.log`, `all-api-e2e.log` |
| `pnpm.cmd test:e2e` on UTF-8 | Exit 0, 237 passed in 12 files, 204.96 seconds. | `apiutf8-results.log` |
| `pnpm.cmd test:browser` on UTF-8, first full run | Exit 1, 129 passed, 1 failed and 1 passed on retry. The branded mobile test treated the sign-in theme button as shell readiness. The existing logo test timed out in setup and passed on retry. | `browserutf8-results.log` |
| `pnpm.cmd --filter @nexus/web exec playwright test theme.spec.ts tenant-logo.spec.ts --retries=0` after correcting readiness | Exit 0, 7 passed in 45.5 seconds, including the existing logo tests. The controlled tenant read asserts scope, branding and theme in both pending and failed states. | `focusedutf8-results.log` |
| Hosted Node 24 check and seven Compose rehearsals on `7b95762` | All seven Compose jobs passed. The initial standard job passed through API E2E and production build, then reproduced the branded mobile test readiness failure. The test now uses the existing authenticated-shell helper. | [Initial run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49119134814) · [PR #24 checks](https://github.com/vitalminds-devops/nexus-app-live/pull/24/checks) |
| Hosted Node 24 check and seven Compose rehearsals on `be6414a` | Eight jobs passed. Standard check on Node 24.22.3 passed frozen install, lint, types, 69 unit tests, 237 API E2E tests, production build, all eight smoke syntax checks and 131 Chromium tests. Foundation, Sales, Dispatch and Field, Warehouse, Business Center and Outages, Collections and Reporting Compose rehearsals all passed with disposable PostgreSQL and MinIO. | [Passing implementation run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49120891940) |

## Interactive and independent review

The baseline browser replay covered invalid login, default and branded Admin, platform selector, and the existing 1023–1025 CSS px shell. Follow-up added OS changes, a 390×844 menu, keyboard selection and dismissal, and Dark overlay palette measurements. Actual screenshot inspection confirmed readable Light and Dark alert text, the correct logo variant, and a visible mobile theme menu without page overflow. The follow-up replay recorded four expected auth HTTP 401 responses and four matching resource console errors, five authenticated logo 200 responses, zero page exceptions and zero failed requests. The separate anonymous file request returned the expected 401.

Independent reviewer `foundation_reviewer` compared the actual diff, the official preview, all eight prior hosted checks and the compiled CSS. The reviewer ran targeted ESLint and a Chromium login response test with all 14 external JS requests blocked. System Dark and saved Dark resolved dark without hydration, and saved Light resolved light with a dark OS. The reviewer identified the low-contrast sidebar focus border and branded Dark module indicators. The revised sidebar border measured 12.71:1 and its ring 3.96:1 against the dark sidebar. Shared module indicators now use the theme foreground. The reviewer confirmed the computed Business Center indicator and checked the revised focus classes.

The reviewer then checked exact commit `be6414a0e3526817e84bb2b115767739b8e78982`, the authenticated-shell readiness fix, the controlled refusal assertions, the UTF-8 fixture identity, evidence hashes and the seven passing focused browser tests. The reviewer found no remaining code or focused test blocker at that revision.

## Performance and cleanup

Five fresh Chromium contexts per revision after one warm-up used the same Node 24.23.0 runtime, browser, 1440×900 viewport, Light preference and synthetic fixtures on loopback. Median login first contentful paint was 100 ms before (64–104 ms) and 84 ms after (72–136 ms). Median from sign-in click to Dashboard heading and summary visibility was 276 ms before (258–296 ms) and 275 ms after (266–332 ms). The ranges overlap. This small local sample does not establish a performance change. Measurements are in `perf-baseline/performance.json` and `perf-after/performance.json`.

The unchanged hosted Node 24 workflow took 401 seconds on the Phase 0 closeout and 594 seconds on the corrected Phase 01 implementation. Browser E2E took 246 versus 373 seconds while adding five tests. API E2E, production build and frozen install also took longer on this pair of runs (73 to 102, 17 to 29, and 4 to 8 seconds respectively). Different hosted runners and test workloads limit attribution. The seven Phase 01 Compose jobs took 163–183 seconds each. [Phase 0 CI](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49055148990) · [Phase 01 CI](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49120891940)

No local verification service was still listening on its test port after the runs. The command runner rejected recursive cleanup of the stopped synthetic database and upload directories. They remain host-local under the temporary evidence root and are excluded from Git and the retained evidence manifest.

## Outstanding coverage and owner decision

The focused contrast samples do not certify complete WCAG compliance. Existing official filled button hover uses 80% primary opacity. A near-threshold tenant color such as `#767676` drops from about 4.54:1 to 3.14:1 with white text in Light hover. Keep that baseline issue visible for supported composition in Phase 02 and the affected module slices. Full device and cross-module color coverage, approved mobile navigation and active scope presentation, and untouched component migrations remain assigned to the later phases. Follow the [coverage ledger](COVERAGE.md) for affected consumers.

Phase 01 is submitted to the owner in [PR #24](https://github.com/vitalminds-devops/nexus-app-live/pull/24). The owner-authorized merge records final approval after quality verification. The next phase additionally requires the owner's instruction.
