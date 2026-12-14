# UI/UX Phase 04E: warehouse and inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the warehouse defects reproduced on `3bca288` (UX-04, UX-07, UX-11, with UX-09/10 checked) without changing stock semantics, payloads, permissions or API contracts.

**Architecture:** Web-only changes in the existing warehouse pages and components. Reuse `useReturnFocus` (`src/lib/focus.ts`), `LoadError` (`components/warehouse/list-parts.tsx`), the synchronous `saving`-ref guard from 4C D8 and 4D F1, and the official Alert, Alert Dialog, Button and Tabs. One new Playwright spec holds the regressions.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:**
- [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md)
- [Slice 4E](../../plan/nexus-uiux-package/prompts/04-module-slices.md)
- [Approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence): UX-04, UX-09–11 and gap G12
- [Design system §6 and §11](../../design/DESIGN-SYSTEM.md)

**Baseline** `3bca288`. **Branch** `feat/uiux-phase-04e-warehouse`.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change. Cursor paging, URL filters and the scanner Enter guard are unchanged.
- `useRefs` keeps its current fields and only gains new ones. Business Center recoveries and the JO materials share it, `RecordRecoveryDialog` and `UndoUsageDialog`.
- A submit guard is a `useRef(false)` set before `mutate` and cleared on settle. A refused save, such as the 409 recheck on New delivery, must allow a corrected resubmit.
- A failed read never presents an empty choice as real. Show the error with Retry and keep submit disabled (DESIGN-SYSTEM §6 Read failure).

## Baseline defects (reproduced on `3bca288`: `explore.mjs` plus Playwright MCP)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/warehouse-ux.spec.ts`) |
| --- | --- | --- | --- | --- |
| W1 | UX-11, P1 (data) | Three submits of the Adjust stock confirmation sent 3 POSTs, and the balance went from 480 to 483 instead of 481. | Ref guard on the confirm step | One POST, balance +1 |
| W2 | UX-11, P1 (data) | Three submits of New delivery (bulk 2) created 3 deliveries (+6). | Ref guard, cleared on settle | One POST, one new delivery |
| W3 | UX-11, P1 (data) | Three submits of New transfer (bulk 1) made 3 transfers. | Ref guard | One POST |
| W4 | UX-04, P1 | At 320 the document is 356 px wide. The Setup tab strip pushes Tools off-screen even when it is selected. | Put the Setup TabsList in a horizontally scrolling region (`overflow-x-auto`) | `scrollWidth <= innerWidth` at 320. Tools is selected by arrow keys and is inside the viewport. |
| W5 | UX-07, P1 | A failed reference read (`/materials`, `/stock-locations`, `/units`, `/categories`) leaves pickers with only the placeholder: New delivery, New transfer, Adjust, the Setup form and Record recovery (warehouse). List names show "—". There is no message or Retry. | `useRefs` adds `error` and `refetch`. `RefsError` (Alert + Retry) appears once in the warehouse layout and inside the Adjust, Setup and Record recovery dialogs. Their submit is disabled while it shows. | New delivery and the Adjust dialog: Alert, Retry lists the choices, and submit is disabled until then |
| W6 | UX-07, P1 | The Stock panel says "Could not load balances/movements." with no Retry. A failed Tool declarations technicians read leaves "All technicians" only. | Retry beside each message. Retry beside the technician filter. | Panel and technician failures recover |
| W7 | UX-11, P2 | Closing the Stock, Usage or Tool declarations panel (390 sheet, 1440 aside), or the Delivery sheet, leaves focus on `BODY`. | As Customers: on desktop, focus the panel heading on open and the opener on close. `useRowOpener(fallback)` returns focus to the row, or to the search or filter when the row has left the list. The Delivery sheet falls back to the row it opened (also from a `?open=` link). | Focus returns to the row button at 390 and 1440 |
| W8 | UX-11, P2 | Delivery document removal is an inline confirm. Three clicks sent 3 DELETEs. | Alert Dialog (DESIGN-SYSTEM §6), guarded, with focus back to the documents list | Cancel keeps the file. Confirm removes it, with read-back. |
| W9 | UX-11, P3 | Three submits sent 3 POSTs each for Setup create (the server refused two, 409), Undo usage and Record recovery (the server kept one). | Ref guards | One request each (Setup, Undo) |

**Checked, not defects:**
- Arrow keys reach and select every Setup tab (MCP). The scripted "not selected" was a probe error.
- No page except Setup overflows at 320, 360 or 390.
- Native selects, StatusBadge and CursorPager are already the Phase 2 compositions (UX-09).

**Candidates, not in this slice:**
- Axe `scrollable-region-focusable` on the Serials and Recoveries tables at 390. The scrolling container is inside the generated Table primitive, so fixing it needs an owner decision or Phase 5.
- Axe `region` on shell elements at 1440 Dark (shell, pre-existing).
- Setup and Adjust number errors are not referenced by `aria-describedby` (P3).

## Review Focus

- A refused delivery (409 duplicate serial) clears the guard, so a corrected Save sends exactly one more POST: add to the W2 test.
- A Retry that succeeds re-enables the dialogs' submit (asserted in W5).
- A sheet closed after its row left the list (filter change) falls back to no crash and no stale focus target (`isConnected` check in `useReturnFocus`).
- At 320 the Setup tab region scrolls rather than the page, and the selected tab is visible (W4 asserts the bounding box).
- The Business Center Record recovery still records, and its own errors are unchanged (`business-center-recoveries` spec).

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/warehouse-ux.spec.ts`

- [x] One test per W1–W8 and the W9 Setup/Undo guards. Use `resetAndSeed`, `signIn("admin")`, 503 fulfilments with CORS headers as `field-sar.spec`, triple `requestSubmit`, and API read-back of balances, deliveries and files.
- [x] Run against the `3bca288` source with `CI=1 --retries=0`. Each should fail at its defect assertion. Record `red-baseline.log`.

### Task 2: Submit guards (W1–W3, W9)

**Files:** `components/warehouse/adjust-dialog.tsx`, `app/(app)/warehouse/deliveries/new/page.tsx`, `app/(app)/warehouse/transfers/new/page.tsx`, `app/(app)/warehouse/setup/page.tsx`, `components/warehouse/undo-usage.tsx`, `components/recoveries/record-recovery-dialog.tsx`

- [x] `saving` ref set in the submit handler, cleared in `onSettled`.
- [x] Run the W1–W3 and W9 tests, plus `stock`, `deliveries`, `transfers`, `setup`, `usage`, `recoveries` and `business-center-recoveries`: all pass.

### Task 3: Read failures (W5, W6)

**Files:** `lib/warehouse.ts` (`useRefs` adds `error`, `refetch: () => void`), `components/warehouse/list-parts.tsx` (`RefsError({ refs })`), `app/(app)/warehouse/layout.tsx`, the Adjust dialog, the Setup form, `record-recovery-dialog.tsx` (warehouse source only), the Stock panel, the Tool declarations filter

- [x] Run the W5 and W6 tests and the consumer specs: all pass.

### Task 4: Setup reflow (W4), focus (W7), document removal (W8)

**Files:** `app/(app)/warehouse/setup/page.tsx`, `app/(app)/warehouse/page.tsx`, `usage/page.tsx`, `tool-declarations/page.tsx`, `components/warehouse/delivery-sheet.tsx`, `deliveries/page.tsx`

- [x] Run the W4, W7 and W8 tests, plus `phone`, `deliveries`, `usage` and `tool-declarations`: all pass.

### Task 5: Evidence, docs, review, PR

- [x] `explore.mjs after` on a fresh seed: the same matrix as before (reflow, focus, submits, failures, screenshots and axe at 1440 Light and Dark and 390 Light). MCP replay of W4 and W7.
- [x] Lint, typecheck, unit tests, API E2E, the CI-equivalent build, and the related and shared-consumer browser specs.
- [x] Docs: DESIGN-SYSTEM §6 (as needed), WEB-UI UI-4, the phase-4e report, checklist and coverage, and the progress report.
- [x] Independent review by a fresh agent. Fix its findings, then get a follow-up.
- [x] Push, open the PR, and watch the eight hosted jobs: PR #36, all eight passed, merged as `281bf98`.
