# UI/UX Phase 04C: job orders and dispatch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the job-order and dispatch defects reproduced on `a1e537b` (UX-06 regression, UX-07, UX-09–11) without changing transitions, payloads, permissions or API contracts.

**Architecture:** Web-only changes in the existing components. Reuse `useReturnFocus` and `useAfterMenuCloses` (`src/lib/focus.ts`), `LoadError` (`components/warehouse/list-parts.tsx`), official Alert, Alert Dialog, Badge and Button. One new Playwright spec holds the regressions.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:** [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md), [slice 4C](../../plan/nexus-uiux-package/prompts/04-module-slices.md), [approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) (UX-06, UX-09–11; gap G11), [4B handover](../../plan/nexus-uiux-package/phase-4b/VERIFICATION-REPORT.md#9-remaining-gaps). **Baseline** `a1e537b`. **Branch** `feat/uiux-phase-04c-job-orders-dispatch`.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change.
- Keep the captured `expectedDispatchId` of an open outcome form: a retry after a 409 must still be refused (`dispatch.spec`).
- Keyboard sequence controls stay buttons; no drag-only control. The board day stays local state (URL state would be new behavior).
- UX-06 on Dispatch (Phase 3) and the StatusBadge/hover fixes (Phase 2) are not redone; they are re-run as regressions.
- Crew deactivation is reversible and keeps its menu item without a confirmation.

## Baseline defects (reproduced on `a1e537b`, Playwright MCP unless noted)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/job-orders-dispatch.spec.ts`) |
| --- | --- | --- | --- | --- |
| D1 | UX-07, P1 (data) | With the technicians read failing, Edit crew shows no members or leader options; Save sends `leaderId: null, driverId: null` and the read-back shows Crew Bravo lost its leader and driver. | Alert with Retry; Save disabled until technicians load. | Edit with failed read: Save disabled, no PATCH, crew unchanged |
| D2 | UX-07, P1 | Crews tab read failure: empty table, no message or Retry. | `LoadError`; "No crews yet." only on success. | Crews read failure and Retry |
| D3 | UX-07, P1 | Row menu with a failed transitions read shows only "Move to". | Error item with the API message and a Retry item. | Menu failure and Retry |
| D4 | UX-07, P1 | Dispatch dialog with a failed crews read offers only "No crew yet", no error. | Alert with Retry; submit disabled while the crews read failed. | Crews failure in the dialog |
| D5 | UX-11/keyboard, P1 | Move up/down by keyboard drops focus to `BODY` (button disabled while pending, row moved). | Guard in `move`, not `disabled`; after the save focus the same control of the moved row, or its other direction at the group edge. | Enter on Move up: focus stays on the row's control |
| D6 | UX-01/11, P1 | Focus goes to `BODY` after the Group dialog (Cancel, Save, Escape), Edit crew from its menu, and a move that takes the row out of a filtered list. | `useReturnFocus` on GroupDialog, CrewDialog and TransitionDialog (fallback from `JobOrderTable`); Edit via `useAfterMenuCloses`. | Focus after each |
| D7 | UX-11, P2 | A refused board reorder (row moved to another day) leaves the stale board. | Refetch the day on error. | Refusal then read-back of the board |
| D8 | UX-11, P2 | Transition dialog: three `requestSubmit` calls send three POSTs; Cancel/Escape close it while saving; after a refusal focus leaves the modal. | `saving` ref, Cancel disabled and no dismissal while pending, focus the error Alert. Server already commits only one. | One POST; dialog stays; focus in the Alert |
| D9 | UX-11, P2 | Attachment Remove deletes at once. | Alert Dialog as KYC removal (4B B8). | Cancel keeps the file; confirm removes; read-back |
| D10 | 4B handover, P2 | New job order: failed KYC read still labels submit "1 KYC file missing". | Report unknown (`null`) until the KYC read succeeds; submit stays disabled. | KYC failure: no "missing" label |
| D11 | UX-09/11, P3 | Crews actions header empty (axe `empty-table-header`); hand-styled "For dispatch" count pill. | sr-only "Actions"; Badge. | axe; screenshots |

## Review Focus

- A Retry that succeeds must leave the dialog usable (selects populated, submit enabled) — asserted in D1/D4 tests.
- Reorder focus at a group edge (moved to the top: Move up disabled) — D5 test uses that case.
- Transition dialog opened from the sheet still returns focus to "Move or hold" — existing behavior asserted in D6 test.
- After a 409 on an outcome form the entered values stay and a retry is still refused — existing `dispatch.spec`.
- Crew Edit with a slow (pending) technicians read must not submit cleared values — covered by the same disabled rule as D1.

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/job-orders-dispatch.spec.ts`

- [x] Write one test per row D1–D10 (D11 via axe in exploration), using `resetAndSeedDispatch`/`resetAndSeed`, `signIn`, API read-back, and `page.route` 503 fulfilments with CORS headers as `dispatch.spec`.
- [x] Run against the `a1e537b` source with `CI=1 --retries=0`; expect every test to fail for the defect, record the log.

### Task 2: Crews (D1, D2, D6 crew, D11 header)

**Files:** `apps/web/src/components/crews-panel.tsx`

- [x] `CrewsPanel`: `LoadError` on `crews.isError`; rows/empty only on success; `useAfterMenuCloses` for Edit; sr-only "Actions" header.
- [x] `CrewDialog`: `useReturnFocus()` on the content; technicians error Alert with Retry; Save disabled unless `technicians.isSuccess`.
- [x] Run D1, D2, D6-crew tests: pass.

### Task 3: Board (D5, D6 group, D7)

**Files:** `apps/web/src/components/dispatch-board.tsx`

- [x] `move` returns early while `reorder.isPending`; buttons disabled only at group edges; remember `{ id, by }` and focus `Move <jo> up|down` (or the other direction if disabled) after the rows update.
- [x] `reorder.onError` also invalidates `["dispatches", day]`.
- [x] `GroupDialog` content gets `useReturnFocus()`.
- [x] Run D5–D7 tests and `dispatch.spec`: pass.

### Task 4: Transitions (D3, D4, D6 move-out, D8)

**Files:** `apps/web/src/components/job-order-queue.tsx`, `apps/web/src/components/transition-dialog.tsx`

- [x] `JobOrderActions`: on `transitions.isError` a disabled item with the message and a "Retry" item (`preventDefault` keeps the menu open).
- [x] `TransitionDialog({ …, fallbackFocus? })`: `useReturnFocus(fallbackFocus)`; `saving` ref; no `onOpenChange` close and Cancel disabled while pending; error Alert `tabIndex={-1}` focused on refusal; crews error Alert with Retry and submit disabled.
- [x] `JobOrderTable` passes the same fallback it gives the sheet.
- [x] Run D3, D4, D6, D8 tests plus `pipeline`, `dispatch`: pass.

### Task 5: Attachments and New job order (D9, D10)

**Files:** `apps/web/src/components/job-order-records.tsx`, `apps/web/src/components/new-job-order.tsx`

- [x] Attachment Remove opens an Alert Dialog (pattern of `kyc-files.tsx`); focus back to Remove on cancel, Upload after removal.
- [x] `InstantInstallFields` reports `null` while the KYC read has not succeeded for a plan with required kinds; `kycMissing: number | null`, submit disabled unless `0`.
- [x] Run D9, D10, `job-order-records`, `new-job-order`: pass.

### Task 6: Header badge, docs, verification

- [x] "For dispatch" count as Badge.
- [x] Lint, typecheck, unit, API E2E, build, related specs, full browser suite (local run incomplete: memory pressure; hosted); after-capture with `explore.mjs`; independent review; reports, coverage, progress, DESIGN-SYSTEM/WEB-UI notes.
