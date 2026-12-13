# Nexus UI/UX modernization — master specification

**Agreement:** 2026-12-13 (Asia/Manila)  
**Repository:** `vitalminds-devops/nexus-app-live`  
**Status:** Requirements and the Phase 0 discovery and remediation plan approved.

**Authority:** This specification records the owner's decisions for this initiative. It does not authorize changes to business rules, major navigation, or architectural exceptions without separate approval.

## 1. Mission and success criteria

Make Nexus a cohesive, compact, accessible, white-label enterprise application built on official shadcn/ui components and documented compositions. Audit and refine every existing route, module, role-specific interface and relevant interaction state; do not merely replace markup or restyle screenshots. Preserve all business behavior and establish permanent evidence-based engineering practices for both frontend and backend. A change is complete only when its applicable acceptance criteria have reproducible evidence and independent review.

## 2. Existing foundation (observed, not a fresh runtime audit)

Prior read-only inspection of `main` established the following. Reconfirm the exact HEAD and versions in Phase 0; do not treat this inventory as exhaustive or evidence of passing tests.

| Area | Observed foundation |
|---|---|
| Workspace | Node >=24; pnpm workspace (`apps/*`, `packages/*`); root package manager previously `pnpm@12.15.0` |
| Web | `apps/web`, `@nexus/web`; Next.js App Router (previous manifest 16.4.6), React 19.3.0, TypeScript, Tailwind 4.3.3 |
| UI | `apps/web/components.json`: `radix-nova`, neutral base, CSS variables, Lucide; shadcn manifest range `^4.23.0`; Radix UI, Sonner, Geist and Geist Mono |
| API/shared | `apps/api` NestJS, Prisma/PostgreSQL, Vitest; `packages/shared` roles, permission matrix, shared types/labels |
| Client | TanStack React Query; HTTP-only access to API; session provider and in-memory access token; refresh via HttpOnly cookie |
| Design | `apps/web/src/app/globals.css`, `docs/design/DESIGN-SYSTEM.md`, `docs/plan/WEB-UI.md`, `docs/ui-mockup/`, `docs/logo/` |
| Components | `apps/web/src/components/ui/` (21 files observed), shared and module compositions in `src/components/`; App Router groups `(app)` and `(auth)`; actual routes include technician `today` and `tools` under `(app)` |
| Tests | `apps/web/e2e/`, `apps/web/playwright.config.ts`, root `pnpm test:browser`; existing auth, sales, dispatch, warehouse, technician, business-center, collections, reporting, role/tenant coverage and phone tests |
| CI | `.github/workflows/ci.yml`: pnpm install, shared build, Prisma generation, lint/typecheck/tests, API E2E, production build, Playwright Chromium and caching, failure reports, seven PR Compose rehearsal jobs |
| Governance | `CLAUDE.md`, `docs/plan/PROGRESS-REPORT.md`, existing decisions and migration/UI plans; root `AGENTS.md` was not found during prior inspection, verify again |

Observed UI files: alert, avatar, badge, button, card, checkbox, dialog, dropdown-menu, input, label, select, separator, sheet, sidebar, skeleton, sonner, switch, table, tabs, textarea, tooltip. This is a filename inventory, not provenance verification. Candidates for inspection include `password-input.tsx`, `customer-picker.tsx`, `cursor-pager.tsx`, `status-badge.tsx`, `app-sidebar.tsx`, `app-shell.tsx`, `page-header.tsx`, `app-recovery.tsx`, and `sar-signature-pad.tsx`. Names alone do not establish violations.

## 3. Absolute shadcn policy

- Official shadcn registry primitives, official blocks and documented patterns are the single UI authority. Preserve Radix Nova, use its compatible official components and existing aliases. No replacement primitives, unauthorized edits to generated primitive behavior/styles, duplicate equivalents, superficial alias wrappers, or competing UI kits.
- Allowed: semantic HTML for document/layout semantics, framework links, ordinary Tailwind layout utilities, supported primitive props/variants, official dependencies (including Radix, Lucide, Sonner and appropriate documented pattern dependencies), centralized theme tokens, and feature/layout compositions using these primitives. Do not confuse a business component with a primitive.
- Preserve necessary specialized business functionality with no equivalent (e.g. SAR signature canvas), using shadcn around it. Inventory the rationale and scope; do not expand this allowance into new general-purpose primitives. Hidden file input mechanics, chart rendering, or other native/platform mechanics must be justified by actual needs, not used to recreate an available primitive. Unresolved or new architectural exceptions require owner approval before implementation.
- Choose official components according to actual need: e.g. Button, Input, Input Group, Field, Select/Combobox, Dialog/Alert Dialog, Sheet, Sidebar, Dropdown Menu, Table/Data Table pattern, Empty, Skeleton, Tooltip, Calendar/Popover and Pagination. Do not install the entire catalog or force inappropriate widgets. Forms/tables can be feature compositions; preserve server validation, cursor paging, existing query semantics and supported API capabilities. Never invent totals, bulk actions, filters or sorts unsupported by the server.
- Audit the latest stable compatible shadcn release, registry output, framework/React/Tailwind and Radix compatibility, lockfile and transitive changes before upgrading. Use official documentation/registry and an isolated generation comparison. Do not migrate to another preset/library or upgrade unrelated packages. If no safe compatible update exists, retain the current version and report the blocker. CLI version alone does not prove component provenance; record exact registry/style/source revision or immutable content hashes plus reproducible generated baseline, with only documented mechanical import/alias/format normalization. Theme customization is outside generated primitives. Do not use hashes of arbitrary current files as proof of upstream origin.
- Inventory official components with upstream references, installed revision/hash, required dependencies and allowed normalizations. Introduce lightweight deterministic local/CI checks with positive and negative fixtures; avoid network-dependent checks and brittle blanket bans on semantic markup. Review call-site styling that visually overrides the official system. Do not suppress failures, approve exceptions yourself, or replace working specialized capabilities to satisfy a metric.

## 4. Visual, interaction and responsive standards

Preserve Nexus's existing enterprise identity: quiet chrome, prominent data, dense but readable layouts, neutral surfaces, dark sidebar, Geist/Geist Mono, Lucide icons and semantic status colors. Existing mockups guide tone, not content or rigid layouts. Use centralized tokens (`globals.css`), consistent typography, spacing, borders, focus, supported component sizes and variants. Avoid hardcoded component colors, arbitrary overrides, unnecessary cards, gradients, shadows, decorative motion, and over-abstraction. Retain data-driven tenant logos and primary colors; Nexus is the platform fallback, not a hardcoded tenant brand. Retain permission-aware navigation and role-specific landing behavior.

Adaptive strict: standardize page hierarchy, tables, forms, filters, row actions, dialogs/sheets, confirmation, toasts, loading/empty/error/recovery states and navigation patterns; adapt composition by page type. Preserve existing URL filters, state restoration, cursor pagination and tenant timezone/money formatting. Do not make every page look identical. Accessible destructive confirmations, clear validation near fields, pending/disabled states and duplicate-submission protection must preserve existing server behavior. Major navigation and business-workflow changes require owner approval. Ordinary UI/UX improvements within scope do not.

Staff: desktop-first, fully responsive. Technician Today/Tools/SAR: phone-first, field-appropriate touch targets (retain the existing 44px field target guidance), accessible action placement and keyboard alternatives. Support controlled table-region horizontal overflow, not page-wide overflow; avoid clipped dialogs, inaccessible actions, hidden essential data or focus loss. Verify at representative desktop 1920×1080, 1440×900, 1280×720; tablet 1024×768, 768×1024; mobile 390×844, 360×800 CSS-pixel viewports; exercise 320 CSS px reflow and zoom where applicable for WCAG. Record the actual viewport matrix and any equivalence grouping; do not imply every state was tested at every size if not.

## 5. Themes and accessibility

Replace the existing light-only v1 policy with complete light, dark and system preferences, persisted across reloads and appropriate navigation/session transitions on the same browser. A standard shadcn-composed theme control must expose all three choices; system mode follows OS changes while explicit choices do not. Preserve server/client hydration and avoid incorrect initial theme flash as far as practical. Store only nonsensitive preference data, never auth tokens. Preserve tenant brand overrides and contrast guarantees in both themes, including status/chart/canvas/sidebar tokens, popovers, dialogs, overlays, disabled states, logos, focus, and printed/exported artifacts where applicable. Verify tenant switching, sign-in/out, system changes and reload with synthetic tenants (default and representative valid brand colors); do not silently change tenant validation or branding semantics.

Target WCAG 2.2 AA. Automated accessibility tooling plus manual keyboard, focus, labels, error announcement, semantic structure, contrast, zoom/reflow, reduced motion, and touch verification are required where applicable. Status must not rely on color alone. Check relevant authentication and field workflows, focus restore after dialogs and keyboard-operable navigation. Report tested criteria, violations, and manual gaps; zero automated findings is not a certification. If official behavior conflicts with accessibility, first try supported composition/props/theme; stop for approval if a primitive modification or exception is necessary.

## 6. Audit coverage and priorities

Discover routes from the current tree (including redirects, layouts, dynamic routes, fallback/404/no-access, and module tabs) and build a coverage matrix of actual route × authorized/denied role × relevant state × viewport/theme. Include auth/account recovery, dashboard, customers, sales/pipeline, job orders, dispatch/crews, warehouse/stock/setup/serials/reels/deliveries/transfers/movements/usage/recoveries/tools, business center/communication/outbound/CX/inquiries/surveys/recoveries, collections/reconciliation/IBAS, outages, reports/exports, settings/users/role restrictions/reference data, tenants, technician Today/Tools/SAR and shared components. Reconcile actual route inventory with docs and permissions; don't implement nonexistent screens. Cover each role's relevant permitted and restricted paths, tenant switching and restrictions; use justified equivalence groups for identical behavior, record omissions rather than implying exhaustive Cartesian coverage.

Prioritize P0 critical functional/security/data regression, P1 significant accessibility/usability/compliance, P2 interaction inconsistency, P3 visual polish. Resolve or explicitly block critical defects first; escalate unrelated security/business failures to owner rather than silently refactoring backend or weakening verification. Each finding needs ID, route/role/state, actual reproduction, expected/actual, source location, evidence, severity, recommendation and acceptance test. Separate confirmed issues from candidates, pre-existing failures and unverified states. Phase 0 approval is mandatory before remediation, and significant plan changes must be approved.

## 7. Preserve business and architecture

No changes to business semantics or backend contracts without separate authorization: authentication/session/first-password-change/recovery; role and tenant restrictions, server authorization, tenant scope, role-specific landing; transition/approval rules, audit trails, financial decimal-string precision and exports, stock/serial integrity, recovery, SAR signatures, authenticated uploads/downloads, tenant timezone/business day, white-label settings, existing cursor pagination and URL filters. Do not add features outside scope (e.g. Verifi, notification system, unsupported CRUD). Web communicates over HTTP only; never import `apps/api` in web. Shared definitions stay in `packages/shared`. Keep existing Prisma migration, secret, file and server-enforcement rules in `CLAUDE.md` intact. No unrelated refactors or backend overhaul; permanent governance applies to future backend work using appropriate backend tests.

## 8. Verification and CI

Follow `AGENT-PROTOCOL.md` for every phase. Superpowers planning/debugging/TDD/review practices, automated tests, interactive Playwright browser operation, visual inspection, evidence, and independent review are mandatory where applicable. Use a dedicated, disposable environment with synthetic representative tenant data, role accounts, and isolated database/uploads/storage. Never target production or use real customer data. Existing Playwright runs a real test API on 3100 and rebuilt Next app on 3101, with one worker, local server reuse for API, Chromium and failure reports (reconfirm). Verify process/build identity and DB safety; do not reuse a potentially stale or wrong local API. Extend existing tests/configuration rather than install a duplicate runner. Add visual baselines and automated accessibility checks where needed after approval; use stable fixture data and reviewed snapshots. No snapshot updates merely to pass CI.

Retain all current quality gates (lint, types, unit/integration, API E2E, browser E2E, build, script syntax checks and Compose rehearsals). Optimize with measurement, caching, safe job separation and reliable affected selection; do not remove required coverage. Run full relevant suites before merge, and preserve existing full-suite triggers unless an equivalent or stronger approved plan replaces them. Don't enable browser parallelism until DB/fixture/upload isolation is proven. Use CI artifacts for screenshots/traces/reports; maintain compact version-controlled verification reports and links from `docs/plan/PROGRESS-REPORT.md`. Only intentionally reviewed visual baseline assets belong in source control. No secrets, personal data or raw noisy artifacts in Git. Record actual CI status, not assumed green.

## 9. Governance and delivery

Use short-lived branches from current approved main, focused commits and pull requests. An owner-authorized merge into main constitutes final owner approval. A separate GitHub review or approval comment is optional. Verify that all mandatory quality gates passed on the merged PR revision. Stop and report evidence of an unauthorized merge or a failed mandatory gate. Outstanding verification requirements and approved scope restrictions still apply after merge. Agents must never automatically merge their own pull requests or push directly to main. Begin a subsequent phase only on the owner's instruction and within the approved scope.

Stop for major navigation, workflow or architecture changes, and isolate blockers. At each meaningful milestone update `docs/plan/PROGRESS-REPORT.md` in the same commit or PR with evidence and outstanding work. Reconcile `DESIGN-SYSTEM.md`, `WEB-UI.md`, `CLAUDE.md`, and applicable `AGENTS.md` rules. Apply evidence-based engineering policies to frontend and backend work. Protect merge eligibility through repository CI and required checks. Report settings that need owner or administrator action.

## 10. Phases and authority

| Phase | Outcome |
|---|---|
| 0 | Read-only product/code discovery and real-browser baseline; audit, prioritized remediation plan, compatibility findings, coverage and blockers; owner approval mandatory |
| 1 | Approved design foundation: official registry/provenance, compatible upgrade, tokens, theme mechanism, documentation and initial tests |
| 2 | Approved shared primitive compliance migration and reusable composition cleanup; verify every impacted consumer |
| 3 | Approved shell/navigation/layout refinements, theme and role/tenant behavior; escalate major navigation changes |
| 4 | Prioritized module refinement in short-lived reviewable slices; each module prompt used only when approved and needed |
| 5 | Cross-module accessibility, responsive, themes and interaction verification; targeted remediation and regression tests |
| 6 | Governance enforcement, permanent agent rules, documentation, CI hardening and performance measurement |
| 7 | Fresh independent final re-audit; complete coverage reconciliation, run final checks, report residual risks; separate remediation PR if needed |

The phase numbering here refers to this UI/UX initiative, not Nexus's historical development phases. The baseline may propose reordering/splitting to address P0/P1 early and avoid overlapping changes. Obtain approval before changing the plan. Every phase has applicable browser verification and tests; phases 5–7 do not excuse earlier omissions. Do not execute future phases automatically. Use `templates/ACCEPTANCE-CHECKLIST.md` and `templates/VERIFICATION-REPORT.md` for all phase reviews.
