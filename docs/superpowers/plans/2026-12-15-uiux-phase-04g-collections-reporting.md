# UI/UX Phase 04G: collections, dashboard and reporting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the Collections, Dashboard, Reports and Activation targets defects reproduced on `029996a` (UX-07, UX-11, one WCAG 2.5.3 label, with UX-03, UX-08 and UX-09 checked) without changing payloads, amounts, permissions, report definitions or API contracts.

**Architecture:** Web-only. Reuse the synchronous `saving`-ref guard (4B–4F), the Alert Dialog confirmation of `kyc-files.tsx`, `OptionsError` (4F) and the focus-before-Retry rule (DESIGN-SYSTEM §6 Read failure). `LoadError` gains an optional `focusAfter`, as `InlineError` already has, so its other consumers are unchanged. One new Playwright spec holds the regressions.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:**
- [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md)
- [Slice 4G](../../plan/nexus-uiux-package/prompts/04-module-slices.md)
- [Approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence): UX-03, UX-08–11 and gap G14
- [Design system §6](../../design/DESIGN-SYSTEM.md): Confirm dialog lists "approve a collection day"; Read failure; Form submit

**Baseline** `029996a`. **Branch** `feat/uiux-phase-04g-collections-reporting`.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change. `netPreview`, `money`, decimal strings, tenant `today`/timezone, report polling and download file names stay as they are.
- No new feature: no payment deletion UI, no Calendar/Popover, no URL date state.
- A submit guard is a `useRef(false)` set before `mutate` and cleared in `onSettled`, so a refused request can be retried.
- `LoadError` without `focusAfter` behaves exactly as before (Warehouse, Business Center and Settings use it).

## Baseline defects (reproduced on `029996a`: `explore.spec.ts before` plus Playwright MCP)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/collections-reporting-ux.spec.ts`) |
| --- | --- | --- | --- | --- |
| C1 | UX-11, P1 (data) | Three submits: Attach evidence stored 3 files; IBAS import created 3 import records; Generate Excel queued 3 jobs; Save reconciliation sent 3 PUTs. Verify, Approve and Reopen sent 3 POSTs (one 200, two 409) and Approve/Reopen then showed a false error. Remove evidence sent 3 DELETEs (204, 404, 404). | One `saving` ref around every `update.mutate` in `DayDetails`; refs in `IbasDay` and `ReportsContent` | One request each, one file, one import, one job (API read-back); no alert after a successful sign-off |
| C2 | UX-11, P1 (DESIGN-SYSTEM §6) | Approve locks the day with no confirmation. Remove evidence uses a generic Dialog, and focus goes to `BODY` after the removal is confirmed. | Alert Dialogs for Approve and Remove evidence. Focus returns to the opener, or when it is gone, Remove → Evidence file input and Approve → the Sign-off heading (`tabIndex={-1}`) | `alertdialog` role; Cancel sends nothing and returns focus to the opener; confirm sends one request; focus lands on the fallback |
| C3 | UX-07, P1 | A failed `/payments/options` read shows the message with no Retry | `OptionsError` in `PaymentDialog` | Alert with Retry; Retry lists Payment type choices; focus stays in the dialog |
| C4 | UX-11, P2 | Retry drops focus to `BODY` on Collection day, Dashboard, Report types, Report requests and Activation targets. Verify drops focus to `BODY` when its button disappears. | `LoadError({ focusAfter? })`: Collection day input, the dashboard tab panel, `tabIndex={-1}` regions around the Reports and Targets sections. A successful sign-off focuses the Sign-off heading. | Focus after Retry is not `BODY` (Collection day, Dashboard); after Verify it is the Sign-off heading |
| C5 | WCAG 2.5.3 (A), P1 | Axe `label-content-name-mismatch`: report Download buttons show "Excel" but are named "Download {title}" | `aria-label={`Download ${title} Excel`}` | The button's accessible name contains "Excel"; the existing `reporting` spec name match still holds |
| C6 | DESIGN-SYSTEM §6 Read failure, P2 | The target editor's Plan family picker says "No plan families available" while the plans read has failed (Retry and disabled Save are already present) | Placeholder "Plan families could not be loaded" while `plans.isError` | Covered by MCP replay; one-line copy change |

**Checked, not defects:** page reflow 0 on all 6 routes at 320/360/390; new payment and new target dialogs return focus to their openers; target editor plans failure already has Retry, Save disabled and focus kept in the dialog; UX-09 (Native Select, StatusBadge, CursorPager already used); UX-03/UX-08 (tokens, both themes render; axe shows only the pre-existing shell `region` and table `scrollable-region-focusable` candidates).

**Candidates, not in this slice:** Reopen has no confirmation (not listed in §6; admins only, reversible by re-verifying); collection-day and dashboard range are local state, not URL state; text loading placeholders on Dashboard/Reports/Targets instead of Skeleton (P3); report status changes are not announced to assistive technology; the API's `DELETE /payments/:id` has no UI (new feature).

## Review Focus

- A refused sign-off (409 from another user's concurrent action) clears the guard and shows the server message: covered by the guard's `onSettled` and the existing `onError` invalidation; reviewer probe.
- Approve confirmed, then the request fails: the dialog stays open with the error and can be cancelled.
- Removing the last evidence file: the Remove opener and the list are gone, focus goes to the Evidence file input.
- A Super Administrator with a selected tenant keeps `tenantId` on the confirm and Retry paths (no query change; `collections`, `reporting` specs).
- `collections` spec approval flow confirms through the new dialog rather than being weakened.

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/collections-reporting-ux.spec.ts`; modify `apps/web/e2e/collections.spec.ts` (Approve confirms in the Alert Dialog)

- [x] Tests C1 (reconciliation guard and IBAS/Generate), C2 (Approve and Remove confirmations, focus), C3 (payment options Retry), C4 (Retry focus on Collection day and Dashboard; Verify focus), C5 (download name contains "Excel"). Use `resetAndSeed`, the payment options created through the API as in `collections.spec`, 503 fulfilments with CORS headers that wait until the retried reads were served before unrouting (4F B2 lesson), triple `requestSubmit`/`click` inside `evaluate`, and API read-back.
- [x] Run against the `029996a` source with `CI=1 --retries=0`: every test fails at its defect assertion. Record `red-baseline.log`.

### Task 2: Fixes (C1–C6)

**Files:** `components/warehouse/list-parts.tsx` (`LoadError({ error, onRetry, focusAfter? })`), `app/(app)/collections/page.tsx`, `ibas/page.tsx`, `reconciliation/page.tsx`, `app/(app)/dashboard/page.tsx`, `app/(app)/reports/page.tsx`, `components/reporting/activation-targets.tsx`

- [x] Implement the fixes in the table above.
- [x] Run the new spec plus `collections`, `reporting`, `business-center-ux`, `foundation-recovery`, `warehouse-ux`: all pass.
- [x] Mutation run with the reconciliation guard removed: C1 fails. Restore it.
- [x] Commit.

### Task 3: Evidence, docs, review, PR

- [x] `explore.spec.ts` with `PHASE=after` on a fresh seed, and an MCP replay of C1/C2 at 390.
- [x] Lint, typecheck, unit tests, API E2E and the CI-equivalent build.
- [x] Docs: DESIGN-SYSTEM §6 and WEB-UI UI-6/UI-8 as needed, the phase-4g report, checklist and coverage, the progress report.
- [x] Independent review by a fresh agent. Fix its findings and get a follow-up.
- [x] Push, open the PR and watch the eight hosted jobs: PR #40, all eight passed on the final head, merged as `6dbf2a1`.
