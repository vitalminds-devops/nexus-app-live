# Phase 0 coverage ledger

Route discovery used the App Router tree and production route manifest. Permissions and role landings were checked against `packages/shared/src/permissions.ts` and `apps/web/src/lib/nav.ts`. The two route groups are `(auth)` and `(app)`. The latter supplies AppShell and the route error/404 components. Warehouse, Business Center and Collections have nested permission-aware layouts. Detail panels, the SAR, transfers history and the settings screens use sheets, tabs or list states on existing routes. The only dynamic path segment in the web tree is the signed-in catch-all.

## Staff page and tab inventory

Each row had a Playwright visit at 1440 × 900 with the real API and default Demo MSP data. The first 27 rows were repeated at 320 × 800. “Rendered” means the heading and settled shell were observed. It does not certify the page's individual controls or every data state. Tab interactions and completed visual inspection are stated explicitly.

| ID | Route → observed heading | Principal and interactive state | Additional evidence or gap |
| --- | --- | --- | --- |
| R01 | `/dashboard` → Dashboard | Admin. Sales tab rendered empty-period tables. The follow-up waited past loading and recorded seeded Dispatch and empty-period Business Center panels (E18). | All eight reference viewport widths, OS-dark emulation, sidebar axe. No page-wide overflow at those sizes. [E05/E06](VERIFICATION-REPORT.md#browser-artifacts) |
| R02 | `/customers` → Customers | Admin. Search matched one synthetic record. Pointer-opened desktop aside and phone sheet; Overview, Job orders and KYC tabs selected. Failing read and reload verified with controlled interception. | Keyboard and sheet issues in UX-01/10. Keyset page transitions and KYC variants not manually exercised. E12/E13/E15 |
| R03 | `/sales` → Pipeline | Admin. Leads and selection of Verification, Validation and Confirmation with their URL and panel verified. Sales Agent and Sales Support landed here. | Empty queues in exploratory seed. Mutations and persisted outcomes depend on existing Sales cases in the test run. |
| R04 | `/job-orders` → Job orders | Admin. Selected Dispatched native filter and verified `?status=DISPATCHED` after reload. Assigned technician’s direct own-scope list rendered. | No comprehensive manual table/status or outcome verification. E03 |
| R05 | `/dispatch` → Dispatch | Admin opened Board and Crews and verified Crews URL and panel; Dispatch landed here. Sales Agent’s direct request showed the shell and the board read returned 403. | E14. Role and stale-attempt mutations are suite cases. |
| R06 | `/warehouse` → Stock | Admin render and 320 px reflow; Inventory Staff landing. | Stock table resize/scroll and drawer have dedicated existing phone tests. |
| R07 | `/warehouse/setup` → Setup | Admin selected Materials, Units, Categories, Locations and Tools. | 356 px document at 320 viewport, reproduced independently. E07 |
| R08 | `/warehouse/serials` → Serials & reels | Admin selected Serials and Reels. | Status/search and serial movement available in existing specs. |
| R09 | `/warehouse/deliveries` → Deliveries | Admin render on seed including delivery. | Distinct detail and upload/delete states in suite. |
| R10 | `/warehouse/deliveries/new` → New delivery | Admin initial form render. | Existing suite covers committed synthetic reception and attachments. |
| R11 | `/warehouse/transfers/new` → New transfer | Admin initial form render. | Transfer history appears in Movements. Suite covers selected serials, quantities and rejections. |
| R12 | `/warehouse/movements` → Movements | Admin seeded list render. | Compound cursor/filter interactions rely on suite. |
| R13 | `/warehouse/usage` → Usage | Admin seeded list render. | Details, reversal and audit trail are suite cases. |
| R14 | `/warehouse/recoveries` → Recoveries | Admin empty list render. | Equipped customer recovery and warehouse/BC distinction in suite. |
| R15 | `/warehouse/tool-declarations` → Tool declarations | Admin empty staff list render. | Population, staff filters and detail roles were outside exploratory fixture at this point. |
| R16 | `/business-center` → Communication logs | Admin render; BC Officer landing; Warehouse denial from this role returned to start. | Callback conversion and stale edit are suite cases. |
| R17 | `/business-center/cx` → CX logs | Admin route render. | Populated customer-dependent form and entity interactions are not manually verified. |
| R18 | `/business-center/outbound` → ADS/PDS call-outs | Admin route render with native selector. | ADS/PDS call status and branched validation states not exhaustively exercised. |
| R19 | `/business-center/inquiries` → Inquiries | Admin route render. | Inquiry create/edit states not manually checked. |
| R20 | `/business-center/surveys` → Surveys | Admin route render. | Nine-rating and staff launch prompts still need targeted checks. |
| R21 | `/business-center/recoveries` → Recoveries | Admin route render. | Role-specific positive/negative write and inventory read-back are suite cases. |
| R22 | `/collections` → Payments | Admin route render. Sales Support and Inventory Staff denied. | Existing suite covers amount, bank/evidence and day integrity cases. |
| R23 | `/collections/reconciliation` → Daily reconciliation | Admin route render. | Verification/approval separation and approved-day refusals are suite cases. |
| R24 | `/collections/ibas` → IBAS imports | Admin route render. | CSV selection/import and duplicate read-back are suite cases. |
| R25 | `/outages` → Outages | Admin route render with native status filter. | No exploratory mutation. The local Business Center browser spec covers outage creation and resolution. |
| R26 | `/reports` → Reports | Admin route render with workbook selector. | Report failure and private export read-back are existing suite/API cases. |
| R27 | `/settings` → Settings | Admin selected Users, Tenant, Role access, Reference data and Activation targets. Tenant settings form independently rendered under platform tenant switch. Viewer direct visit rendered empty tab shell. | Per-list reference-data forms, restrictions and dedicated role variants as covered by suite. E02 |
| R28 | `/tenants` → Tenants | Super Admin created synthetic Audit Blue MSP, saved `#163b54`, and checked brand input after switching to that tenant and back to Demo MSP. Admin and Dispatch denied and recovered. | 1440 desktop. Platform acting-tenant shell color is an owner decision. E02 |

## Entry, field and recovery

| ID | Route / state | Role / viewport | Observed browser result or remaining gap |
| --- | --- | --- | --- |
| R29 | `/` entry and post-login role landing | All nine roles; 1440 desktop for staff, 390 phone for technician | Direct root showed login while anonymous and Dashboard when authenticated as Admin. Post-login flows reached the configured landings. Inventory Staff → Stock, Dispatch → Dispatch, BC Officer → Communication logs, Sales Agent/Support → Pipeline, Super Admin/Admin/Viewer → Dashboard, Technician → Today. Anonymous direct Customers redirected to login. |
| R30 | `/login` | Anonymous at 360 phone, all roles as above | Tab sequence and Show/Hide via Space, invalid login alert with contrast issue, and successful sign-in. Contact administrator is displayed as recovery guidance. The source and ADR 0005 have no self-service reset route. E01 |
| R31 | `/change-password` | First-login and voluntary changes | Voluntary form rendered all three labeled fields at 390 px (E17). Foundation browser tests cover first-login and account lifecycle. Reader announcement remains unverified. |
| R32 | `/today` and job sheets | Assigned technician and unassigned alternate crew, touch-enabled Chromium at 390 | Seeded job open from To do by tap, Files and SAR selected, unsigned validation and canvas focus checked. Alternate crew had zero To do items. Appearance of selected job and unsigned canvases visually checked. Signed/corrected SAR with read-back is the existing test flow. E09/E10 |
| R33 | `/tools` | Technician, touch-enabled Chromium at 360 | Opened Declare tools, verified disabled save and invalid count, chose category and tool, attached synthetic PDF, declared, reloaded, viewed file link, withdrew and returned to empty list. E11 |
| R34 | `/no-access` | Admin desktop and restricted role via existing suite | Direct URL for eligible admin redirected to Dashboard. Existing Foundation recovery case disables all technician modules and exercises sign-out from the actual no-access page. |
| R35 | `/[...slug]`, `not-found.tsx`, `error.tsx` | Admin desktop, signed-in missing Customers child | Page not found and recovery link observed. Initial streamed response was HTTP 200. Render fallback is an existing controlled Foundation case and has no separate exploratory screenshot. |
| R36 | Mobile shell and focus | Admin, 320 | Keyboard opened global drawer. Escape failure independently reproduced. Date/table details beyond the viewport were measured where inspected. See UX-02 and E08. |

## Role and tenant outcomes

| Role | Positive scenario | Denied/restricted scenario and result |
| --- | --- | --- |
| Super Admin | Dashboard, Tenants and Settings, selected second tenant | Platform scope is intentional. Cross-brand validation in both themes and under tenant-user accounts remains open. |
| Admin | All 27 primary staff routes, customer and field-support settings | Tenants direct URL returned Access denied and start-page link. |
| Sales Support | Pipeline and role landing | Collections direct URL returned Access denied and start-page link. |
| Sales Agent | Pipeline | Dispatch navigation is absent, direct Dispatch rendered a shell with a 403 on the board read. |
| Dispatch | Dispatch | Tenants direct URL returned Access denied and start-page link. |
| BC Officer | Communication logs | Warehouse direct URL returned Access denied and start-page link. |
| Technician | Today, Tools, assigned job SAR, own-scope direct Job orders | Alternate crew verified Today empty; role-matrix and tenant restriction cases are supplemented by suite evidence. Direct own-scope job orders is permitted by the shared matrix. |
| Inventory Staff | Warehouse | Collections direct URL returned Access denied and start-page link. |
| Viewer | Dashboard | Settings direct URL rendered a heading and no authorized tabs. |

Demo MSP had the default color and fixture records. Audit Blue MSP was created during exploration. Platform Administration switched between them and re-read each Settings form. Tenant logo and role-restriction mutation evidence comes from existing tests. Exhaustive tenant boundary testing, brand token inheritance across Radix portals and overlays, and authorization-by-action were outside exploratory coverage. The common shell was grouped by effective authorization and viewport for the launch check, while each of the nine role types signed in separately.

## Remaining matrix

- Eight sizes were exercised on Dashboard. The 27 staff pages had 1440 px route inspection and a 320 px reflow pass, while positive and negative interactions used the recorded sizes. Only the specified routes and states were visually reviewed. Browser zoom beyond CSS reflow, real mobile hardware, Safari/Firefox, manual screen reader announcements, and systematic reduced-motion and focus treatments remain open.
- Chromium axe ran on a few selected rendered states. A full WCAG pass, high/low tenant-brand sample set, touch targets outside sampled field actions, keyboard operation across all forms, and contrast on all disabled/invalid/pressed states remain open. Dark/System/explicit persistence cannot be verified against the current light-only experience.
- Tests and seed fixtures supply populated, failure and mutation states across domains, but route renders do not exercise every sort, filter, cursor, busy/disabled state or relevant role. The suite result in the [verification report](VERIFICATION-REPORT.md) governs which automated cases ran. User-visible data read-back in untested fixture combinations remains open.
- No private production data, actual customer data, operational smoke run or staff launch sign-off was involved.
