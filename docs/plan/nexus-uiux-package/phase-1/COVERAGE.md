# Phase 01 verification coverage

The approved foundation covers UX-03, UX-08 and the registry and Sonner work in UX-09. See the [Phase 0 findings and remediation order](../phase-0/AUDIT-AND-REMEDIATION.md) and [verification report](VERIFICATION-REPORT.md).

| Case | Route, role and state | Evidence | Result or remaining work |
| --- | --- | --- | --- |
| F01 / UX-03 | Invalid sign-in, anonymous, 360×900, Light and Dark | Interactive Chromium and axe, matched Light images 01 and after-only Dark image 07 | Baseline 4.30:1 alert text. No axe contrast violations after the change in either theme. |
| F02 / UX-03 | Dashboard, default tenant Admin, 1440×900, Light | Images 02 and axe results | Seven baseline sidebar findings at 3.93:1. No axe contrast violations after the change in the sampled Dashboard state. |
| F03 / UX-03, UX-08 | Settings, Admin, default to custom primary, uploaded logo, 1440×900 | Images 03 and 06, settings read-back and authenticated blob decode | White refused. Saved synthetic `#163b54` measured 11.7:1 with white text. Logo rendered in Light and Dark; anonymous logo read returned 401. |
| F04 / UX-03, UX-08 | Platform Admin, tenant selector before and after selection | Images 04, 05 and 08 and computed portal colors | Nexus brand and default palette retained. Active scope shown by the selector. Dark menu inherited the dark popover surface. |
| F05 / UX-08 | Auth and shell theme choice, OS change, explicit overrides, reload, sign-in and sign-out | Playwright theme spec and interactive replay | Initial two regressions failed on baseline and passed on the first implementation run. Expanded full-suite verification is tracked in the report. |
| F06 / UX-08 | Initial login theme without client hydration bundles | Independent Chromium check against built login output | System Dark and stored Dark on Light OS resolved dark before external JS. Stored Light on Dark OS resolved light. |
| F07 / UX-03, UX-08 | Desktop keyboard dismissal and focus return in Dark, Light sidebar focus contrast, and mobile Dark at 390×844 | Interactive replay and image 09, compiled Light focus styles independently checked | Escape restored focus to the desktop trigger. Mobile page matched viewport width. See the report for measured Light focus contrast. |
| F08 / UX-03 | Active module underline, branded Dark | Interactive Business Center sample plus review of Collections and Warehouse compositions | Foreground-colored indicator and text both computed to 243,244,246 in Business Center. Equivalent indicator token used by the other two modules. |
| F09 / UX-08 | Two selected tenants and controlled pending/failed read in Settings, platform Admin | Playwright theme spec | Expanded full-suite verification is tracked in the report. Existing scope and query ownership remain in the session and Settings providers. |
| F10 / UX-09 | Locked and candidate CLI previews and official Radix Nova Sonner restore | Pinned CLI fixture, canonical generated hash and reviewed lockfile | Identical previews. Runtime and deployment checks are recorded in the report. |

The shared Sidebar and Switch source deltas remain with their consumer phases. Later slices must verify legacy hardcoded surfaces and text, full status and chart consumers, threshold brand hover, toolbar density, loading/error states beyond the cases above, full WCAG and device coverage, and scope indicators in shell layouts. The approved tablet drawer breakpoint and technician interaction changes belong to Phase 3 and the field slices. This phase leaves business workflow and API contracts in place.
