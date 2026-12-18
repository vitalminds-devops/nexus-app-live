# Nexus UI/UX Phase 05 coverage ledger

The route inventory comes from the App Router source and the production build. R01–R36 refer to the Phase 0 ledger. A route visit verifies its recorded heading and width. Browser suite results cover additional interactions, listed separately. [Phase 0 ledger](../phase-0/COVERAGE.md) · [Permissions](../../../../packages/shared/src/permissions.ts) · [Navigation](../../../../apps/web/src/lib/nav.ts)

## Routes and states

| Inventory | Routes, panels and state | Direct observation | Additional interaction evidence |
| --- | --- | --- | --- |
| R01, R26 | Dashboard and Reports | Administrator read both routes at 320 Light and 1440 Dark. Dashboard Sales showed period metrics and empty tables. The Dashboard shell passed the ten-size reflow matrix. | The new regression scrolls Activation targets vs actual by keyboard. Reporting specs cover the three Dashboard panels, report status, failures and authenticated file download. |
| R02–R05 | Customers, Pipeline, Job orders and Dispatch | Administrator route renders at 320 Light and 1440 Dark. Sales Agent and Sales Support landed on Pipeline. Dispatch landed on Dispatch. Technician could open the own-scope Job orders page. | The existing Customers, Pipeline and Job orders/Dispatch suites exercise row actions, sheets, queue tabs, filters, paging, retries and saved transitions. |
| R06–R15 | Stock, Setup, Serials & reels, Deliveries, New delivery, New transfer, Movements, Usage, Recoveries and Tool declarations | Administrator visited all ten paths at 320 and 1440. At 390, Serials scrolled via Tab and Right Arrow in the final candidate. The seeded serial list paged after resizing to desktop. | The existing Warehouse suites cover individual Setup tabs, Reels, delivery and transfer, usage and file read-back. The new tests cover scroll and page width on Serials and Recoveries. |
| R16–R21, R25 | Communication logs, CX, ADS/PDS call-outs, Inquiries, Surveys, Business center Recoveries and Outages | Administrator visited the seven paths at 320 and 1440. Axe sampled five Business center routes at 390 Dark. | Existing Business center tests cover the conditional job-order form, recoveries, survey and refusal paths. The new test scrolls Call history with the keyboard. |
| R22–R24 | Payments, Daily reconciliation and IBAS imports | Administrator visited the three routes at 320 and 1440. The seeded IBAS day disclosed an empty result. | Existing Collections tests cover evidence, reconciliation role actions, duplicate import and refusal. The new test scrolls Imported rows at 320. |
| R27–R28 | Settings (Users, Tenant, Role access, Reference data and Activation targets), Tenants | Administrator visited Settings at 320 and 1440 and edited and reread the synthetic Tenant brand at 1440. Super Administrator opened Tenants at 1440. | Existing settings, tenant logo and role restriction specs cover the other panels, scoped tenant switching, cached reads, user lifecycle and valid/invalid brand controls. |
| R29–R31 | Root, Login and Change password | Nine synthetic roles signed in and reached their expected landing. Anonymous Light, Dark and System preferences and voluntary Change password route were sampled. | Foundation specs cover first login, password refusal, session restoration and sign-out. Theme specs cover explicit Light/Dark, System, tenant switch, sign-out and late reads. |
| R32–R33 | Today, field job details, SAR and Tools | Technician visited Today and Tools at 390 with touch emulation. The matched Today view showed the assigned visit, Call and done cards. | Existing field, SAR and offline tests cover the form and both handwritten signatures, queued save and signed PDF. Non-pointer signing remains blocked under Decision 01. |
| R34–R35 | No-access, catch-all and render error | Catch-all observed at 320 and 1440. Eight staff and field denied-route samples produced Access denied. | The no-access sign-out and injected render error are existing Foundation cases. |
| R36 | Responsive shell, tenant selector, account menu and overlays | Below 1024, Enter opened the drawer and Escape closed it and returned focus. 1024 and 1025 retained the desktop control. The normal-motion drawer and reduced-motion drawer were compared. | Existing shell and theme specs cover nested dismissal, collapse/expand, tenant switching, access and retained theme. |
| V01–V06 | VeriFi Home, Jobs, History, Validation, Profile and Administration including Review and Reports | Technician visited the five field paths at 390. Dispatch visited the three admin paths at 1440. | Existing VeriFi Playwright specs cover feature and role behavior. Decision 0013 governs this separately approved module. |
| V07–V09 | VeriFi job detail, Capture and SAR dynamic routes | The dynamic paths were confirmed in the build. | Existing technician, scan and SAR-validation tests cover synthetic jobs, simulated camera and GPS, draft recovery and signed submission. Dedicated cross-theme accessibility changes to the VeriFi shell require their own scope. |

## Direct role samples

| Synthetic user role | Observed landing | Direct route sampled |
| --- | --- | --- |
| Super Administrator | Dashboard | Tenants allowed |
| Administrator | Dashboard | Tenants denied |
| Viewer | Dashboard | Settings denied |
| Sales Agent | Pipeline | Dispatch denied |
| Sales Support | Pipeline | Collections denied |
| Dispatch | Dispatch | Tenants denied |
| BC Officer | Business center | Warehouse denied |
| Inventory Staff | Stock | Collections denied |
| Technician | Today | Settings denied. Own-scope Job orders allowed. |

## Browser and gap disposition

- Chromium 159.0.8154.6. Route comparison at 1440 Dark and 320 Light, plus affected tables at 390 Dark. Dashboard shell measured at 1920, 1440, 1280, 1023, 1024, 1025, 768, 390, 360 and 320 CSS px. Native browser zoom at 100%, 200% and 400% used a 1280 CSS px starting window.
- Firefox 159.0. Nine affected paths visited at 390 Light on each revision. Independent interactive verification also covered the populated Serials table and its desktop equivalent. WebKit 27.2 local full-document samples returned to Login, so they do not count as authenticated coverage. The reviewer independently used in-app navigation to reach Serials in WebKit, scroll at 390 px, and verify Next and Page 2 at 1440 px.
- The follow-up used NVDA with headed Chrome to check representative announcements in the mobile shell, Serials and field SAR. The 23 previously inconclusive contrast samples were measured. Account menus were scanned in four viewport and theme combinations. [Follow-up evidence](VERIFICATION-REPORT.md#11-follow-up-verification)
- The fixture supplies synthetic records, not a complete Cartesian matrix of roles, tenant data, browser engines, themes and workflow states. See the [verification report](VERIFICATION-REPORT.md) for artifacts, exact command results, approved restrictions and unverified cases.
