# UI/UX Phase 04H: settings and tenant administration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the Settings (Users, Tenant, Role access, Reference data) and Tenants defects reproduced on `280bb12` (UX-07, UX-11, DESIGN-SYSTEM §11 field errors, two axe rules, with UX-03, UX-06, UX-08 and UX-09 checked) without changing payloads, permissions, tenant scope, branding rules or API contracts.

**Architecture:** Web-only. Reuse the synchronous `saving`-ref guard (4B–4G), the Alert Dialog confirmation of `kyc-files.tsx` and the tenant Deactivate dialog, `LoadError({ focusAfter })` and `InlineError` (4F/4G), and `useReturnFocus` / `useAfterMenuCloses` (`src/lib/focus.ts`). One new Playwright spec holds the regressions; `foundation-users` and `tenant-logo` confirm in the new dialogs.

**Tech Stack:** Next.js App Router, React 19, TanStack Query, shadcn Radix Nova, Playwright.

**Spec:**
- [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md) and [slice 4H](../../plan/nexus-uiux-package/prompts/04-module-slices.md)
- [Approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence): UX-03, UX-06, UX-08–11, gaps G07, G10, G15; [Decision 03](../../plan/nexus-uiux-package/phase-0/OWNER-DECISIONS.md)
- [Design system](../../design/DESIGN-SYSTEM.md) §6 (Form submit, Read failure, Confirm dialog, Detail panel) and §11

**Baseline** `280bb12`. **Branch** `feat/uiux-phase-04h-settings-tenants`.

## Global Constraints

- No API, payload, query-key, permission, dependency, lockfile or `components/ui` change. `contrastWithWhite`, `MIN_BRAND_CONTRAST`, the `HEX` check, the slug pattern, `TENANT_ROLES`, `UNRESTRICTABLE_ROLES` and the Settings tab gates stay as they are.
- Keep the labels `Name`, `Slug`, `Timezone`, `Brand colour hex`, `Logo file`, the province checkbox names and the `Actions for {name}` buttons: `foundation-tenants`, `foundation-users`, `tenant-logo`, `sales` and `shell-navigation` use them.
- `useTenantLogo` and `TenantBrand` are not touched (sidebar and phone header).
- A submit guard is a `useRef(false)` set before `mutate` and cleared in `onSettled`.
- Temporary passwords are never logged, traced or screenshotted: the new spec turns tracing and screenshots off and masks the `<code>` as `foundation-users` does.
- Reactivate (user and tenant) stays a one-click action, as today.

## Baseline defects (reproduced on `280bb12`: `explore.spec.ts before`)

| ID | Finding, priority | Defect | Fix | Regression (`e2e/settings-ux.spec.ts`) |
| --- | --- | --- | --- | --- |
| H1 | UX-11, P1 | Three submits send 3 POSTs on New user, New tenant and a reference row (one stored, two 409s); Remove logo ×3 sends 3 DELETEs | Ref guard in `UserDialog`, `TenantDialog`, `TenantSettingsForm`, `ReferenceForm` and the logo upload/remove | One request each (API read-back of the stored row) |
| H2 | UX-11, P1 (§6 Confirm dialog) | Reset password (old password gone, sessions ended), Deactivate user (sessions ended) and Remove logo run from one click with no confirmation | Alert Dialogs, worded like the tenant Deactivate one. Focus returns to the row's Actions button, or Upload logo after a removal | `alertdialog`; Cancel sends nothing; confirm sends one request |
| H3 | UX-07, P1 | Failed reads: Users list renders an empty table with no message; Tenants list a blank table; Tenant and Role access a message with no Retry; the province list an empty grid | `LoadError` with `focusAfter` (Role filter, Search tenants, the tab panel) and `InlineError` with Retry in Service area | Alert with Retry; Retry recovers; focus is not `BODY` |
| H4 | UX-11, P2 (§6 Detail panel, Form submit) | Focus goes to `BODY` after: Edit user and Edit tenant (opened from a menu) close; the temporary-password Done; a refused New user; Reference Edit close; Reference Retry; a reference row deactivated out of the list | `useAfterMenuCloses` + `useReturnFocus`; Done → the opener (Actions button or New user); refused save → the field or form; Reference → the Edit button, else Show inactive; `LoadError focusAfter` | Focus assertions for each |
| H5 | §11, P1 | Brand colour hex error is not tied to the input (no `aria-invalid` or `aria-describedby`); "Enter a username or an email" sits in the top Alert | `aria-invalid` + `aria-describedby` on the hex input; Username field error via `Field error` | Attribute assertions; the error is the Username field's description |
| H6 | Axe, P2 | `empty-table-header` on the Users and Tenants action column; `heading-order` on Reference data (group `h3` before the list `h2`) | `sr-only` "Actions" header; group labels `h2` | Axe rerun on the after build |
| H7 | UX-09 and tokens, P3 | "Use default" and "Clear" are restyled raw buttons; the logo preview chip uses `bg-white` instead of `bg-logo-surface` | Button `variant="link"`; `bg-logo-surface` | Screenshots |

**Checked, not defects:** UX-06 gates (Viewer → Settings and Admin → Tenants denied with recovery; Sales Support sees Reference data and Activation targets); Super Admin without a tenant gets "Pick a tenant" on every tab; no cross-tenant leak while switching with delayed tenant-A reads (P6); reflow 0 on every tab, Tenants and the New user dialog at 320/360/390; branded admin primary `#163b54` in Light and Dark; Super Admin in the branded tenant keeps Nexus logo and platform primary (Decision 03); the API refuses a low-contrast colour (400); tenant Deactivate already confirmed.

**Candidates, not in this slice:** a Super Admin acting in a tenant sees Users → Last login in the browser timezone (`me.tenant?.timezone` is the pattern in every module: cross-module, Phase 5 or owner); the role and reference nav lists are restyled raw buttons (P3); a failed reference picker source read inside the form was not reproduced (cached list); the tenant swatch uses `#111827` for the default.

## Review Focus

- A refused confirmation (Reset password on a user deleted elsewhere: 404) keeps the dialog open with the server message and clears the guard.
- Removing the logo: the Remove button disappears, so focus goes to Upload logo.
- A Super Administrator with a selected tenant keeps `tenantId` on New user and reference saves (unchanged bodies; `reference-data` spec).
- A refused New user keeps the typed values and focus inside the dialog.
- `foundation-users` and `tenant-logo` confirm in the new dialogs rather than being weakened.

---

### Task 1: Regression spec (RED)

**Files:** Create `apps/web/e2e/settings-ux.spec.ts`; modify `e2e/foundation-users.spec.ts` (confirm Reset password and Deactivate), `e2e/tenant-logo.spec.ts` (confirm Remove)

- [x] Tests H1–H5 with `resetAndSeed`, 503 fulfilments with CORS headers unrouted after the retried read, triple `requestSubmit`/`click` inside `evaluate`, API read-back, `trace`/`screenshot` off.
- [x] Run against the `280bb12` source with `CI=1 --retries=0`: each test fails at its defect assertion. Record `red-baseline.log`.

### Task 2: Fixes H1–H7

**Files:** `components/users-panel.tsx`, `app/(app)/tenants/page.tsx`, `components/tenant-settings-panel.tsx`, `components/tenant-form.tsx`, `components/role-restrictions-panel.tsx`, `components/reference-data-panel.tsx`

- [x] Implement the table above.
- [x] Run the new spec plus `foundation-users`, `foundation-tenants`, `role-restrictions`, `reference-data`, `tenant-logo`, `sales`, `shell-navigation`, `theme`, `roles`, `collections-reporting-ux`: all pass.
- [x] Mutation run with the `UserDialog` guard removed: H1 fails. Restore.
- [x] Commit.

### Task 3: Evidence, docs, review, PR

- [x] `explore.spec.ts` with `PHASE=after`; MCP replay of the confirmations and focus at 390 and 1440.
- [x] Lint, typecheck, unit, API E2E (on `nexus_test_phase04h_api`) and the CI-equivalent build.
- [x] DESIGN-SYSTEM §6 Confirm dialog list, WEB-UI UI-7, phase-4h report, checklist, coverage, progress report.
- [x] Independent review by a fresh agent; fix findings; follow-up.
- [x] Push, open the PR, watch the eight hosted jobs: PR #42, all eight passed on the final head, merged as `d68639a`.
