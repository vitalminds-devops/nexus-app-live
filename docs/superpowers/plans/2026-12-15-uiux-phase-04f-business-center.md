# UI/UX Phase 04F: business center and outages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the Business Center and Outages defects reproduced on `3b4b5d0` (UX-07, UX-11, with UX-09/10 checked) without changing payloads, permissions, transition rules or API contracts.

**Architecture:** Web-only. Six screens share `LogForm`, `LogDialog` and `LogTable` in `components/business-center/common.tsx`, so each defect is fixed once there. Reuse the synchronous `saving`-ref guard (4B–4E), `useReturnFocus` (`src/lib/focus.ts`), `InlineError` (`components/warehouse/list-parts.tsx`) and the focusable-region pattern of `job-order-queue.tsx`. One new Playwright spec holds the regressions.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:**
- [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md)
- [Slice 4F](../../plan/nexus-uiux-package/prompts/04-module-slices.md)
- [Approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence): UX-07, UX-09–11 and gap G13
- [Design system §6](../../design/DESIGN-SYSTEM.md)

**Baseline** `3b4b5d0`. **Branch** `feat/uiux-phase-04f-business-center`.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change. FOR_JO forcing, `useCanWriteLogs`, the outage writer roles and the `refresh` invalidations stay as they are.
- **Shared consumers.** Collections (slice 4G) uses `LogDialog`, `LogForm` and `LogTable` (payments, reconciliation, IBAS), and Warehouse Recoveries uses `RecordRecoveryDialog`. The fixes reach them as a side effect. They must keep passing their specs, and no 4G finding is claimed.
- A submit guard is a `useRef(false)` set before `mutate` and cleared in `onSettled`, so a refused save can be corrected and resubmitted.
- A failed option read shows the error with Retry and never offers an empty choice as real (DESIGN-SYSTEM §6 Read failure).

## Baseline defects (reproduced on `3b4b5d0`: `explore.spec.ts` plus Playwright MCP)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/business-center-ux.spec.ts`) |
| --- | --- | --- | --- | --- |
| B1 | UX-11, P1 (data) | Three submits of a FOR_JO communication log created 3 logs **and 3 job orders**. Outbound, CX, inquiry and new outage created 3 rows each, and outage edit sent 3 PATCHes. Surveys sent 3 POSTs, and the server refused 2 (409). | `LogForm`: `saving` ref, cleared in `onSettled` | FOR_JO: one POST, one log, one job order (read-back). Outage: one POST. A refused save (400) followed by a corrected Save sends exactly one more POST. |
| B2 | UX-07, P1 | A failed `/log-options` read: the communication-log dialog shows only the message (no Retry, no Save or Cancel). The CX dialog shows the message and an empty category picker, with no Retry. | `InlineError` with Retry, focusing the dialog before refetching | Both dialogs: alert plus Retry. Retry lists the choices, and CX Save stays disabled until then. |
| B3 | UX-11, P2 | Every `LogDialog` closed to `BODY` after Escape, Cancel and Save, at 1440 and 390. So did BC Record recovery. | `useReturnFocus(fallback)` on `LogDialog` and `RecordRecoveryDialog`. `LogForm` awaits its invalidations before closing, so a row that leaves the list is gone before focus returns. Fallbacks: the Status, Survey type and Outage status filters. | Escape returns to the opener. A resolved outage under "Open" (list GET delayed 800 ms) returns to Outage status. A recorded survey returns to Survey type. |
| B4 | UX-11, P2 | A list Retry (`LogTable`) dropped focus to `BODY` | `LogTable` wraps its content in a `tabIndex={-1}` region and focuses it before refetching | After Retry, focus is in the list region |
| B5 | MASTER-SPEC §4 (clipped dialogs), P2 | At 320 the FOR_JO fieldset and the survey ratings fieldset force the dialog column wider (`fieldset` defaults to `min-inline-size: min-content`). The dialog scrolls sideways by 38 and 8 px, and Save is clipped. | `min-w-0` on both fieldsets | At 320, dialog `scrollWidth <= clientWidth` with the FOR_JO and CONTACTED forms open |

**Checked, not defects:**
- Reflow is 0 on all 7 routes at 320, 360 and 390.
- `JobOrderSheet` from a log's JO link returns focus to the link (4C).
- BC Record recovery with a failed locations read already shows Retry and disables submit.
- UX-09: Native Select, StatusBadge and CursorPager are the Phase 2 compositions.
- Alert Dialog is N/A: these screens have no destructive or irreversible action.

**Candidates, not in this slice:**
- A dialog can be dismissed while its save is pending (one request is sent, and the user sees the toast). P3.
- Communication-log and outage status filters are local state, not URL state. Changing that is a behavior change.
- A Super Administrator's outage list shows the raw tenant ID. The API returns no tenant name.
- Axe `scrollable-region-focusable` on the button-less tables at 390, and `region` on the shell (4E §9, owner decision or Phase 5).

## Review Focus

- A save refused by the server (400 or 409) clears the guard: covered by the B1 resubmit test.
- A slow list refetch after Save no longer returns focus to a row that is about to vanish: covered by the B3 delayed-GET test.
- A Retry that fails again keeps the error and focus inside the dialog: reviewer probe.
- The Collections payment form and the evidence-removal dialog still behave as before: `collections` spec.
- Warehouse Record recovery still closes and records: `recoveries` and `business-center-recoveries` specs.

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/business-center-ux.spec.ts`

- [x] One test per B1–B5. Use `resetAndSeed`, the `seedOptions` fixture from `business-center.spec.ts`, `signIn("care")`, 503 fulfilments with CORS headers (`field-sar.spec`), triple `requestSubmit`, and API read-back filtered by remarks.
- [x] Run against the `3b4b5d0` source with `CI=1 --retries=0`. Each test fails at its defect assertion. Record `red-baseline.log`.

### Task 2: Shared fixes (B1–B5)

**Files:** `components/business-center/common.tsx` (`LogForm`, `LogDialog({ fallback? })`, `LogTable`), `app/(app)/business-center/page.tsx`, `cx/page.tsx`, `surveys/page.tsx`, `outages/page.tsx`, `components/recoveries/record-recovery-dialog.tsx`

- [x] Implement the fixes in the table above.
- [x] Run `business-center-ux` plus `business-center`, `business-center-recoveries`, `recoveries`, `collections` and `foundation-recovery`: all pass.
- [x] Mutation run with the `LogForm` guard removed: B1 fails. Restore it.
- [x] Commit.

### Task 3: Evidence, docs, review, PR

- [x] `explore.spec.ts` with `PHASE=after` on a fresh seed, and an MCP replay of B1 and B3.
- [x] Lint, typecheck, unit tests, API E2E and the CI-equivalent build.
- [x] Docs: DESIGN-SYSTEM §6 (as needed), WEB-UI UI-5, the phase-4f report, checklist and coverage, and the progress report.
- [x] Independent review by a fresh agent. Fix its findings and get a follow-up.
- [x] Push, open the PR and watch the eight hosted jobs: PR #38, all eight passed on the final head, merged as `e03aaf1`.
