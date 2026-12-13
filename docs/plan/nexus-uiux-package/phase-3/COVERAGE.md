# Phase 03 coverage ledger

This ledger covers the approved findings UX-02, UX-03, UX-06 and UX-12. Baseline and fixture identity are in the [verification report](VERIFICATION-REPORT.md). Phase 0 gaps G07, G09 and G10 govern this slice. E05/E08 and C03 are the earlier shell evidence.

All results are Chromium only: an automated spec (Spec), an interactive replay (Replay) and screenshots inspected by the agent (Visual).

| Case | Scope | Evidence and result |
| --- | --- | --- |
| S01 | Admin Dashboard drawer at 320/360/390/768/1023, Light and Dark: Enter, Space, Escape from Close and from a nav link, Close, Tab and Shift+Tab, route selection | **Baseline:** no Close, and Escape and focus return failed. **Final:** Spec passed at all five widths, and Replay and Visual confirmed the named Close and focus return. |
| S02 | 1023↔1024 live resize, 1024/1025 rail, 24 px default font at 1023/1024 | **Baseline:** desktop sidebar at 768/1023. **Final:** Spec covered resize focus handoff in both directions and the rail's expanded state. Replay confirmed the drawer at 1023 and the Sidebar at 1024 under a 24 px font. |
| S03 | Dashboard at 1280/1440/1920 and 1440 collapsed Dark | Replay and Visual showed document width equal to the viewport. Rail links have names and `aria-current`. On a short viewport the collapsed rail scrolls, and Spec clicks a rail link with the pointer. |
| S04 | Viewer Settings and Sales Agent Dispatch: direct URL, no premature reads, recovery link | **Baseline:** empty Settings tabs, and the Dispatch read returned 403. **Final:** Spec showed Access denied, no `/dispatches` or `/crews` request, and recovery to the landing page. All nine roles were checked against the matrix. |
| S05 | Nine role landings plus a denied or unknown route | Replay recorded the expected landing and recovery for every role. The role suites (`roles`, `role-restrictions`) passed in the full browser run. |
| S06 | Platform tenant selection in the drawer, long name, pending and failed tenant reads, brand and theme | Spec selected a long synthetic tenant from the drawer and checked the visible **Selected tenant:** prefix, the switcher description, Nexus branding and no overflow at 390. Visual and measurement at 320/360/390 showed the prefix on its own line, with the name using the full label width. Theme and foundation-tenants suites passed. Visual showed "Platform scope" in the compact header. |
| S07 | Tenant organization logo, Light and Dark, authenticated reads and fallback | The `tenant-logo` suite passed in the full run, and Visual showed the logo in the compact header. Branded drawers were not scanned with axe. |
| S08 | Account and recovery: logout and failures, password change from the drawer, anonymous, missing and denied routes | Spec opened Change password from the drawer's account menu. The `foundation-auth` and `foundation-recovery` suites passed in the full run. |
| S09 | Technician phone: Today, job detail, Call control | Matched baseline and final captures at 390×900 have identical content. The Call control is 44 px with no overflow. The `technician`, `phone` and `dispatch` suites passed. Technician screens at 768–1023 px were not inspected visually. SAR coverage remains in 4D. |
| S10 | Accessibility, console and network | Axe found zero violations in three states, with `aria-hidden-focus` incomplete on the drawers. Keyboard focus was checked manually by Replay and Spec. Only the expected 401s and cancelled navigations appeared. **Not covered:** screen readers, real devices, and axe on the open menus or branded drawers. |
