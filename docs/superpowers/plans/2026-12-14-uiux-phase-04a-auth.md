# UI/UX Phase 04A authentication and account flows implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the remaining auth parts of UX-09 and G16 on login and change password, without changing any auth semantics.

**Architecture:** This is a web-only change in `apps/web`. It composes the auth forms from the official Field, FieldLabel, FieldError and Input Group primitives. Client checks cover only what the server already rejects: an empty field (`MinLength(1)`) and the confirmation the server never sees. Server messages stay in the form-level Alert, shown as is. Focus moves to the first invalid field, or returns to the form after a server refusal.

**Tech stack:** Next.js App Router, React 19, shadcn Radix Nova, Playwright 1.65.1.

**Spec:** [Phase 4 prompt](../../plan/nexus-uiux-package/prompts/04-module-refinement.md), [slice 4A](../../plan/nexus-uiux-package/prompts/04-module-slices.md) and [Phase 0 audit, 4A row and G16](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md).

## Global constraints

- Don't change auth semantics: credentials, lockout and rate limits, the HttpOnly refresh, the in-memory token, first-login enforcement or role landing.
- Don't add SSO, remember me or self-service reset.
- Don't change the API or its contracts. Show the API's message as is, and don't string-match messages onto fields.
- Keep the inputs uncontrolled. `e2e/support.ts` sets `input.value` with no input event, so read values from FormData on submit. Keep `noValidate`, `required`, names, ids, labels and autocomplete.
- The password policy stays on the server. Keep "Password must be at least 12 characters" coming from the API.
- Use official shadcn primitives only. Don't edit generated `components/ui/*`.

## Baseline findings, confirmed on `e27c0ec`

The before evidence is in `%TEMP%/nexus-uiux-phase04a-e27c0ec/before/`.

- **A1. UX-09/G16 P1 (empty sign-in).** An empty sign-in posts to `/auth/login`. The 400 response shows raw DTO text in the Alert: "login must be longer than or equal to 1 characters, …". No field is marked invalid.
- **A2. G16 P1 (keyboard focus).** After Enter on a focused Sign in or Save password button and a rejection, focus falls to `BODY` because the button disables while pending.
- **A3. G16/UX-09 P1 (error association).** "The new passwords do not match" appears at the top of the form, away from the confirm field. No input carries `aria-invalid` or `aria-describedby`.
- **A4. UX-09 P1 compliance (Mail icon).** The login Mail icon is positioned by hand with `absolute` and `pl-10`, the pattern Phase 2 removed from PasswordInput. Labels use plain Label instead of Field composition.
- **A5. G16 P2 (blank restore).** `/change-password` and `/` render nothing while the session restores. Only the credit line shows. The login form deliberately stays usable during restore, because a hung refresh must not block sign-in.

UX-03 (contrast) and UX-08 (themes) on the auth screens were fixed in Phases 1 and 2. This slice re-verifies them with axe in Light and Dark and does not re-implement them.

**Execution record.** Done natively on `feat/uiux-phase-04a-auth` (`90aec19`, then review fixes `ebf46d7`). Task 1 ended with nine tests rather than five: a network failure case, plus three review additions and the root status. See the [Phase 04A verification report](../../plan/nexus-uiux-package/phase-4a/VERIFICATION-REPORT.md).

## Review focus

- A server refusal after a client check passes must show the API message and clear any earlier field error.
- Wrong current password, policy and same-password errors on change password stay form-level and announced, with focus back in the form.
- On a network failure during sign-in, "Cannot reach the server. Try again." must not mark the fields invalid.
- Repeated submits while pending send only one request, because the button stays disabled.
- After the first error, a forced change must still block other routes and land on the role page.

---

### Task 1: Failing regressions

**Files:** Create `apps/web/e2e/auth-forms.spec.ts`.

- [x] Write the tests:
  - `empty sign-in marks both fields without calling the API`:
    - Click Sign in with empty fields at 390 px.
    - Expect no `/auth/login` request.
    - The Email or username input has `aria-invalid="true"` and an accessible description "Enter your email or username".
    - The Password input has "Enter your password".
    - Focus is on the Email or username input.
  - `rejected credentials keep focus in the form`:
    - Focus Sign in and press Enter with viewer and a wrong password.
    - The alert shows "Invalid login or password".
    - Focus is on the Password input, and the username value is kept.
  - `a mismatched confirmation is reported on the confirm field`:
    - The confirm input has `aria-invalid="true"`, the description "The new passwords do not match.", and focus.
    - No `/auth/change-password` request is sent.
  - `a server refusal is announced and focus returns to the form`:
    - Use the wrong current password.
    - The alert shows "Current password is incorrect", and focus is on Current password.
  - `change password shows a status while the session restores`:
    - Hold `/auth/refresh` and visit `/change-password`.
    - A `role=status` element reads "Checking your session…".
    - Release the refresh, then the form appears.
- [x] Run against the unchanged build with `pnpm --filter @nexus/web exec playwright test e2e/auth-forms.spec.ts --retries=0`. All five must fail, and the output is kept as evidence.

### Task 2: Login composition and focus (A1, A2, A4)

**Files:** Modify `apps/web/src/app/(auth)/login/page.tsx`.

- [x] Wrap the fields in `FieldGroup`, each a `Field` with a `FieldLabel` and a `FieldError id="<input>-error"`.
- [x] Put the email field in `InputGroup` with `InputGroupInput` and an inline-start `InputGroupAddon` holding Mail, matching PasswordInput.
- [x] On submit, read FormData. If a field is empty (the API's `MinLength(1)`, not trimmed), set the field errors, mark `aria-invalid` and `aria-describedby`, focus the first empty input and don't call `login`.
- [x] After a server or network refusal, focus the Password input once `pending` is false. Use an effect keyed on the error, so the button is enabled before focus moves.
- [x] Run Task 1's login tests, the full `component-compliance` and `foundation-auth` specs, and `theme`. All must pass.

### Task 3: Change password composition, focus and restore status (A2, A3, A5)

**Files:**
- Modify `apps/web/src/app/(auth)/change-password/page.tsx` and `apps/web/src/app/page.tsx`.
- PasswordInput needs `aria-invalid` and `aria-describedby` to pass through, which it already does via `...props`.

- [x] Use the same Field composition, with required-empty errors on each field and the mismatch error on Confirm. Focus the first invalid field.
- [x] After a server refusal, the Alert shows the API message and focus goes to Current password.
- [x] While `session.status === "loading"`, render `<p role="status">Checking your session…</p>` instead of `null`. Do this on change password and on `/`.
- [x] Run Task 1, `foundation-auth`, `foundation-users`, `shell-navigation` and `roles`. All must pass.
- [x] Commit with the spec: `fix(web): accessible auth form validation and focus (Phase 04A)`.

### Task 4: Verification, review and evidence

- [x] Run lint and typecheck, the web build, then the full `pnpm test:browser --retries=0`, plus `pnpm test` and `pnpm test:e2e`.
- [x] Rerun `explore.mjs` into `after/`. Compare the before and after screenshots at 320, 390 and 1440 px in Light and Dark. Run axe on the error states.
- [x] Get a fresh-context independent review of the diff and evidence, then resolve its findings.
- [x] Write `docs/plan/nexus-uiux-package/phase-4a/{VERIFICATION-REPORT,ACCEPTANCE-CHECKLIST,COVERAGE}.md`. Update `PROGRESS-REPORT.md` and DESIGN-SYSTEM § Forms if needed.
- [x] Push the branch, open the PR, and verify the eight hosted jobs (PR #28, all eight passed; merged as `d304df7`).
