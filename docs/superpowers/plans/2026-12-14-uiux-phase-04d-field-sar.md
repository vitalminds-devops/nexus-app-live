# UI/UX Phase 04D: technician field interfaces and SAR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the field and SAR defects reproduced on `035184f` (UX-07, UX-09–11, the field 44 px rule) and record UX-05 as blocked, without changing signature semantics, payloads, permissions or API contracts.

**Architecture:** Web-only changes in the existing components. Reuse `useReturnFocus` (`src/lib/focus.ts`), `LoadError` (`components/warehouse/list-parts.tsx`), the `saving`-ref pattern from 4C D8, and the official Alert, Alert Dialog, Button, Combobox and Native Select. One new Playwright spec holds the regressions.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:** [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md), [slice 4D](../../plan/nexus-uiux-package/prompts/04-module-slices.md), [approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) (UX-05, UX-09–11; gap G17), [Decision 01](../../plan/nexus-uiux-package/phase-0/OWNER-DECISIONS.md), [design system §5.3](../../design/DESIGN-SYSTEM.md#53-technician-layout). **Baseline** `035184f`. **Branch** `feat/uiux-phase-04d-field-sar`.

**Owner choice (14 December 2026, this session):** UX-05 stays BLOCKED. Keep the canvas, the PNG and the PDF exactly as they are. Make the canvas reachable by keyboard and say that signing needs a finger, stylus or mouse. Signature semantics are unchanged, and the keyboard barrier stays open.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change.
- The signature canvas stays 600 × 200 with the same stroke and `toDataURL("image/png")` output. A field or material change still clears both signatures; a correction still needs both fresh.
- Field actions on Today, Tools and the SAR form are at least 44 px tall (DESIGN-SYSTEM §5.3). Use call-site `h-11` / `min-h-11`, as the Call button does.
- Native selects keep their label, `id`, empty option and values, so `getByLabel(...).selectOption` still works.
- Staff see the SAR read-only; their 1440 view must not change apart from the Retry state.

## Baseline defects (reproduced on `035184f`: `explore.mjs` plus Playwright MCP)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/field-sar.spec.ts`) |
| --- | --- | --- | --- | --- |
| F1 | UX-11, P1 (data) | Three `requestSubmit` calls on Declare tools sent three POSTs and created three declarations. Focus went to `BODY` after the save. | `saving` ref. Cancel is disabled and dismissal is ignored while saving. `useReturnFocus` returns focus to Declare tools. | One POST, one card, focus on Declare tools |
| F2 | UX-07, P1 | With the tools read failing, Add tool says "Every tool is on the list", with no error. | Alert with Retry. Add tool is disabled and says the tools are unavailable. | Failure: no "Every tool…", Retry lists Fiber cleaver |
| F3 | UX-07, P1 | A failed SAR read shows "The SAR could not be loaded." with no Retry. | Alert with Retry (same text). | Failure then Retry shows Create SAR |
| F4 | UX-07, P1 | Declaration files and the SAR material catalog fail without Retry. | Retry button beside each message. | Files and catalog failure, Retry recovers |
| F5 | WCAG 2.5.8 / §5.3, P1 | Show files is 20 px tall. Other field actions measured 28–36 px: Clear, Change, Withdraw, Close, Add or Remove material, SAR inputs and selects, Submit and Cancel, Declare tools, the dialog's Declare and Cancel, and the remove icons. | `h-11` / `min-h-11` at the call sites. Show files becomes an outline Button. | Every named control is at least 44 px at 390 |
| F6 | UX-11, P2 | Withdraw soft-deletes at once (no restore screen). Focus goes to `BODY`. | Alert Dialog. Focus goes to Declare tools after a withdrawal, or back to Withdraw on Cancel. The refusal is focused inside the dialog. | Cancel keeps it. Confirm removes it, with read-back. |
| F7 | UX-09, P2 | SAR choice fields and Equipment type are hand-styled `<select>`. The material picker is a list of native result buttons. | `NativeSelect`. Combobox following `CustomerPicker`. | Existing `sar.spec` (locators for the combobox) |
| F8 | UX-11, P2 | Create, Correct, Cancel and a successful submit leave focus on the sheet container. | Focus the form heading when the form opens, and the SAR action button after Cancel or a save. | Focus checks |
| F9 | UX-10, P2 | The job sheet is 3/4 of the phone width: the Sheet `data-[side=right]:w-3/4` overrides `w-full`. The canvas is 260 px at 390. | `w-full!`, as on Customers. The desktop width is unchanged. | Sheet width is 390 at 390 |
| F10 | UX-11, P3 | SAR triple submit sent three PUTs (200, 409, 409). The server kept one revision. | `saving` ref. | One PUT |
| F11 | UX-05, owner choice | The canvas is skipped by Tab and nothing says how to sign. | `tabIndex={0}`, `role="img"`, and a description: "Sign with a finger, stylus or mouse. Keyboard signing is not available." No keyboard drawing. | Tab reaches the canvas, and the description is announced |

**Verified, not defects:** Today → sheet → Escape returns focus to the card after the 200 ms close animation (MCP, focus log). Unsigned validation, signature clearing on change and the 503 retention are covered by `sar.spec`.

## Review Focus

- A Retry that succeeds leaves Add tool and the catalog usable (F2/F4 tests assert the options).
- A refused declaration (API 400) keeps the dialog open with its Alert, and the `saving` ref resets so a corrected submit works.
- Switching a native select or material via the Combobox still clears both signatures (assert in the F7 test).
- Withdraw on a declaration from another month is not offered (unchanged rule). The confirmation shows the API refusal if the month has turned.
- Today, Tools and the sheet at 320 px: no horizontal overflow after the 44 px changes (explore matrix).

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/field-sar.spec.ts`

- [x] One test per F1–F6, F8–F11 (F7 through `sar.spec`), using `resetAndSeed`, `signIn("tech", {width: 390, height: 844})`, 503 fulfilments with CORS headers as `sar.spec`, and API read-back where it mutates.
- [x] Run against the `035184f` source with `CI=1 --retries=0`. Expect each to fail at the defect assertion. Record `red-baseline.log`.

### Task 2: Tools (F1, F2, F4 files, F5 tools, F6)

**Files:** `apps/web/src/app/(app)/tools/page.tsx`, `apps/web/src/components/tool-declaration.tsx`

- [x] `DeclareForm`: `saving` ref, Cancel disabled while pending, `onOpenChange` ignored while pending, tools Alert with Retry, Add tool disabled on error.
- [x] `DialogContent {...useReturnFocus(() => declareButton)}`. Withdraw via Alert Dialog, with focus handling as F6.
- [x] `DeclarationFiles`: Retry. `h-11` on the named controls.
- [x] Run the F1, F2, F4 and F6 tests plus `technician` and `tool-declarations` (update the withdraw step to confirm): pass.

### Task 3: SAR (F3, F4 catalog, F5 SAR, F7, F8, F10, F11) and the sheet width (F9)

**Files:** `components/job-order-sar.tsx`, `components/sar-materials-editor.tsx`, `components/sar-signature-pad.tsx`, `components/job-order-sheet.tsx`, `e2e/sar.spec.ts` (Combobox locators only)

- [x] SAR read Alert with Retry. `saving` ref. Heading focus when the form opens, and action-button focus after it closes.
- [x] `NativeSelect` for the choice fields and Equipment type. Material Combobox with catalog Retry.
- [x] Canvas `tabIndex={0}`, `role="img"` and the description. `h-11` on Clear, Change, Add or Remove material, Submit, Cancel, inputs and selects.
- [x] Sheet `w-full!`.
- [x] Run the new spec and the consumers: `sar`, `technician`, `phone`, `tool-declarations`, `job-order-records`, `job-orders-dispatch`, `business-center`, `usage`.

### Task 4: Evidence, docs, review, PR

- [x] `explore.mjs` after-capture: matched states, 390 Light and Dark, 320 Light, staff 1440 Light and Dark. Axe on the SAR form, Tools and the dialogs in both themes.
- [x] Lint, typecheck, unit tests, API E2E and the CI-equivalent build.
- [x] Docs: DESIGN-SYSTEM §5.3 and §6 (the signature pad row), WEB-UI UI-3, the phase-4d report, checklist and coverage, and the progress report.
- [ ] Independent review, then fixes and a follow-up. It was stopped by the user before reporting and remains outstanding.
- [x] Push, open the PR, and watch the eight hosted jobs: PR #34, all eight passed, merged as `2f56675`.
