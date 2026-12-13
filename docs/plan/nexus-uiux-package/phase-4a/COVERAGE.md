# Phase 04A coverage ledger

This ledger covers UX-09 and G16 on the auth screens, and re-verifies UX-03 and UX-08 there. All results are Chromium only:
- **Spec:** an automated Playwright spec.
- **Script:** a scripted Playwright exploration, with screenshots and measurements inspected by the agent.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic seed. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Evidence and result |
| --- | --- | --- |
| L01 | Anonymous login render at 320 (Light), 390 and 1440 (Light and Dark) | **Script, Visual.** Unchanged except Input Group alignment of the email field. No overflow. |
| L02 | Empty sign-in | **Baseline:** raw validator text and an API 400. **Final:** **Spec** and **Script** show per-field errors, `aria-invalid`, descriptions, focus on the first empty field and no request. **Axe:** zero violations in Light and Dark at 390. |
| L03 | Invalid credentials and network failure, keyboard Enter on Sign in | **Baseline:** focus on `BODY`. **Final:** **Spec** shows focus on Password, which is described by the API message, with the username kept. A network failure marks no field invalid. **Axe:** zero violations at 390 and 1440 in both themes. |
| L04 | Duplicate submit while pending | **Spec:** one `/auth/login` request across three Enter presses. |
| L05 | Lockout and other accounts | The existing `foundation-auth` spec passed in every run. |
| L06 | Password visibility by keyboard | The existing `component-compliance` spec passed. |
| C01 | Voluntary change: mismatch, empty fields, wrong current password, policy refusal, success | **Spec** and **Script.** The mismatch error is on Confirm. Empty-field errors appear per field. API refusals stay in the Alert with focus on Current password, which they describe. An earlier field error clears. **Axe:** zero violations on the mismatch in both themes. `foundation-auth` covers the policy message, success and the old password being refused. |
| C02 | Forced first-login change after an administrator reset | **Script** at 1440 in Light and Dark: a direct `/dashboard` visit returned to `/change-password`, and completion landed on Business Center. **Axe:** zero violations in Dark. `foundation-users` passed. |
| C03 | Change password from the drawer's account menu | The `shell-navigation` spec passed. |
| R01 | Session restore with a held `/auth/refresh` on `/change-password` and `/` | **Baseline:** blank. **Final:** **Spec** shows a "Checking your session…" status (in `main` on `/`), then the form or the login redirect. On `/login` the form deliberately stays usable during restore. |
| R02 | Sign-out, logout failure and retry, refresh race | The `foundation-auth` spec passed. |
| R03 | Role landing, denied routes, no-access, not-found, render error | `roles`, `foundation-recovery` and `shell-navigation` passed. Forced completion landed on the role page. |
| T01 | Themes (UX-08) and contrast (UX-03) | The `theme` spec passed. Axe found zero contrast violations on the auth error states in Light and Dark. |
| G01 | Full browser suite | 157 of 157 on `90aec19` and 160 of 160 on `ebf46d7`. |

**Not covered.**
- Screen readers, real devices, Firefox and Safari, browser zoom beyond 320 CSS px reflow, and tablet widths for the auth layout.
- The auth pages were not checked under a branded tenant. They always use Nexus branding, because the tenant is unknown before sign-in.
