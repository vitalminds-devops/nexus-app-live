# Nexus progress report

**Status as of 29 December 2026**

## Executive summary

Nexus is launching as a new system. The first tenant starts with a clean database and creates its operational records in Nexus. Phase 7 is the last numbered development phase. [Phase 7 pull request](https://github.com/vitalminds-devops/nexus-app-live/pull/7)

| Milestone | Status | What it means |
| --- | --- | --- |
| Phase 7 development | 🟢 **Merged** | Dashboards, Excel reports and activation targets are on `main`. [Phase 7 pull request](https://github.com/vitalminds-devops/nexus-app-live/pull/7) |
| Automated checks | 🟢 **Passed** | GitHub Actions passed lint, type checks, automated tests, API end-to-end tests and browser tests for the Phase 7 milestone. [CI run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48718636761) |
| Staging launch rehearsal | 🔵 **Next** | Set up a clean tenant and use test records to exercise the workflows staff will use on day one. |
| First production launch | 🟡 **Pending** | Configure the production tenant, verify access and agree which modules staff will use on day one. |

## VeriFi module

**14 December 2026 · Brought into scope, M0 complete.** VeriFi installation photo verification is rebuilt inside Nexus, one milestone at a time, following the [rebuild guide](../verifi/verifi-rebuild.md) as adjusted by [decision 0013](../decisions/0013-verifi-module.md). M0 surveyed Nexus against the guide and added the empty API module, the import-boundary lint rules and a placeholder `/verifi` page. Lint, type checking and 69 unit tests passed locally; API end-to-end and browser tests were not run because M0 adds no behaviour. The owner chose online-only SAR completion for now: VeriFi reuses the Nexus SAR, and a new milestone after M12 adds offline drafts, a cached open and a queued save to the Nexus SAR for every technician. Staying signed in without signal is a recorded blocker for VeriFi offline, to be decided before M12. M1 added the `@nexus/verifi-shared` rules package (with Zod 4.6.7, owner-approved), the validated `VERIFI_*` settings and the old app's guideline images, icons and English/Filipino text; lint, type checking, 94 unit tests and the production build passed locally. M2 added six `verifi_` tables (jobs, requirement snapshots, photos, verification runs, send-back decisions, AI usage) and reuses Nexus users, job orders, files, audit log and the SAR. No existing table changed. The migration applied to an empty PostgreSQL database, rolled back with its down script and applied again, matching the expected schema exactly at each step. The 237 API end-to-end tests passed with it. M3 added VeriFi to the role permission table (admins: Super Administrator, Administrator, Dispatch; technicians see only job orders they lead or are a member of) and tenant-scoped job access. Another tenant's job, photo or SAR id answers "not found". 244 API end-to-end tests passed, including 7 new access tests. For staying signed in without signal, the owner chose to remember the technician's profile on the phone without storing a token; it is built in M12. M4 added the VeriFi dispatch list and opening a job, with the old Inventory dispatch statuses mapped onto Nexus job-order types and statuses (decision 0013 § 10). 254 API end-to-end tests passed, including 10 new dispatch and opening tests. M5 added the jobs API: the Validation list, the job page, starting a job, site conditions and Activation installation details (schema-checked only, decision 0013 § 3). Changes that need a photo re-checked set it back to pending for the M7 worker. 265 API end-to-end tests passed, including 11 new jobs tests. M6 added photo upload, private photo and thumbnail downloads and the guideline images, stored as Nexus files (two new file kinds and one owner type, with a guarded rollback script) and checked with the owner-approved `sharp` library. M7 added photo verification: the old app's verdict rules, image checks and Claude prompts copied verbatim (prompt version `evidence-v35`, pinned by a test), a polling worker checking up to three photos at once, and a re-check request. With AI off, photos stay pending. Plans gained an optional download speed (Settings → Reference data), which speed tests are checked against. The Claude SDK (`@anthropic-ai/sdk` 1.14.0) was added with owner approval. No real Claude call was made in testing. Follow-ups to M7: photos are claimed in the database so several API instances never check the same one, and photos are re-checked when their job order's serial, NAP code or port changes. M8: the owner kept dispatch outcomes with Dispatch in Nexus (decision 0013 § 15), so VeriFi shows the job order's status read-only, with the technician's saved installation details for Dispatch. M9 linked VeriFi to the Nexus SAR without a second copy: the job page shows whether the SAR is missing, completed and signed by both parties, or missing a signature, with links to Nexus's own form and PDF, and submission (M10) will require a completed, signed Nexus SAR. M10 added submission, which approves a job only with every required photo checked and a completed, signed Nexus SAR, each refusal with its own message. It also added the admin retake request: Super Administrators, Administrators and Dispatch send a photo back with a reason, which reopens the job and shows the reason to the technician. Both are audited in Nexus's audit log. M11 was merged into M12: live updates are client polling, and the job and list responses now carry the revision and update times a polling screen needs. The backend milestones (M0–M10) are complete and await the owner's PR review. A first real AI check on a dev database reached Claude but was refused for lack of account credit; it is to be repeated once credit is added. M12 added the VeriFi area at `/verifi`: its own phone layout and colours, a sidebar link for VeriFi users, a gate that sends anyone else back to Nexus, and offline start. After one visit the area opens without signal from a profile saved on the phone (no token stored); only the server refusing the session signs out. Unsent photos stay on the phone under their owner, hidden from anyone else who signs in, and signing out offers to sync them first; deleting them is a separate, explicit choice. A service worker scoped to the VeriFi pages keeps them for offline use and never stores API answers or photos. The owner approved the `idb` and Vitest additions. M12A made the Nexus SAR work without signal for every technician on the Today page: after one visit Today opens offline with the job orders and SARs it saved, drafts survive closing and reloading, a SAR signed without signal is sent when signal returns, and a SAR refused for being after the dispatch day keeps its draft and tells the technician to contact Dispatch. Signing out never loses a signed SAR silently. M13 added the technician's VeriFi screens: today's and any day's dispatches, the job page (read-only dispatch status, Activation installation details, site conditions, photo steps with each verdict, fix tip and admin reason, and submit), and the capture screen (live camera, required location, sharpness hint, stamped and hashed photos saved on the phone before upload). Jobs opened once reopen without signal, and photos taken offline are sent when signal returns; browser tests cover the flow at phone size. Serial scanning was deferred to M15 by the owner. M14 added the Nexus SAR inside VeriFi with a dispatch-day notice before the form, the Validation and History lists, and the profile's photo queue (sync, retry, discard) and language choice; a job with every required photo checked and a signed SAR is approved on submit. Testing found that VeriFi didn't send SARs saved offline; it now does, and its sign-out protects them like photos. M15 added the VeriFi admin screens and API: an overview of job progress, the last 14 days of photos and AI use; a Review of the last 7 days of photos, where an admin sends one back with a reason the technician then sees; and Reports of each technician's work over 7 or 30 days, downloadable as CSV. The owner deferred the retention job (awaiting a company-approved retention period), the team map (Nexus has no coordinates) and the Vira assistant (optional, costs Claude usage). Serial scanning was added at the end of M15: a Scan button next to the modem and bundle box serials uses the phone's own barcode reader where it has one, and otherwise a reader Nexus serves and keeps for offline use; typed serials still work and are normalised the same way. On 16 December 2026, four review findings were fixed on their milestone branches and merged forward, each with a test that fails without the fix: an outdated AI verdict after installation details changed (M7), approval on SAR signatures changed during submit (M10), one offline area's worker deleting the other's cache (M12A), and reports dropping send-backs of photos taken before the period (M15). All VeriFi milestones are built; the remaining work is the owner's review and merge of the VeriFi branches, a native-speaker review of the new Tagalog strings, a real AI check once the Anthropic account has credit, and the deferred retention job, team map and Vira.

## UI/UX modernization, Phase 0

**13 December 2026 · Partially verified, owner decisions recorded.** The audit exercised current main with disposable PostgreSQL, synthetic tenants and nine role types. Independent review reproduced the drawer, Warehouse reflow and sidebar contrast findings. Lint, typecheck, build, 69 unit, 237 PostgreSQL API and 126 Chromium tests passed.

The approved plan prioritizes keyboard access and focus, permission and error recovery, responsive reflow, contrast, SAR signing and Radix Nova consistency. The owner confirmed the authorized merge of PR #23 as final Phase 0 approval. All eight hosted jobs passed on the final PR revision. The outstanding audit coverage carries forward by phase. [Audit and remediation plan](nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md) · [Decisions](nexus-uiux-package/phase-0/OWNER-DECISIONS.md) · [Handover](nexus-uiux-package/phase-0/PHASE-1-HANDOVER.md)

## UI/UX modernization, Phase 01

**13 December 2026 · Design foundation verified and submitted for owner review.** Auth and the staff shell offer Light, Dark and System. The browser preference persists through sign-in, sign-out and tenant selection. The dark sidebar and white-label assets remain, and the theme foundation uses Radix Nova. Interactive Chromium verified the sampled alert and sidebar contrast fixes. Independent review checked theme resolution without hydration bundles, registry provenance and branded contrast. The corrected implementation passed 131 Chromium tests, 237 API E2E tests, 69 unit tests and all seven hosted Compose rehearsals. See the report and live PR checks for the tested revision and remaining coverage. [Verification report](nexus-uiux-package/phase-1/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-1/COVERAGE.md) · [PR #24](https://github.com/vitalminds-devops/nexus-app-live/pull/24)

## UI/UX modernization, Phase 02

**14 December 2026 · Shared component compliance.** Customers rows support keyboard activation, detail dismissal restores focus, and failed reads can recover through Retry. Official Radix Nova controls cover password visibility, asynchronous customer search, form fields, status and consequential confirmations. Local verification covered 140 Chromium cases, 237 PostgreSQL API tests, 69 unit tests and 11 provenance checks. Independent review verified all eight generated sources and the final focus, error and form layout fixes. Final hosted status and owner handoff are tracked on the [Phase 02 pull request](https://github.com/vitalminds-devops/nexus-app-live/pulls?q=is%3Apr+head%3Afeat%2Fuiux-phase-02-components). The [verification report](nexus-uiux-package/phase-2/VERIFICATION-REPORT.md), [acceptance checklist](nexus-uiux-package/phase-2/ACCEPTANCE-CHECKLIST.md) and [coverage ledger](nexus-uiux-package/phase-2/COVERAGE.md) record verification and remaining coverage.

## UI/UX modernization, Phase 03

**14 December 2026 · Shell and navigation, merged.** The owner merged [PR #26](https://github.com/vitalminds-devops/nexus-app-live/pull/26) as `6d861bb` after the standard check and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49142902435)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49144281323)). Staff navigation uses a keyboard-operable drawer below 1024 CSS px and a collapsible Sidebar from 1024 CSS px. Escape and Close return focus to the menu button. Settings and Dispatch check read access before loading, so denied users get a recovery page instead of an empty screen. Super Administrators see the selected tenant or "Platform scope" when the picker is hidden. Technician phone screens are unchanged. Local verification covered 151 Chromium browser tests, 237 PostgreSQL API tests, 69 unit tests and 12 provenance checks. Two fresh-context reviews found no blocking issues. Screen-reader and real-device testing remain open. Phase 04 awaits owner direction. [Verification report](nexus-uiux-package/phase-3/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-3/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-3/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04A

**14 December 2026 · Authentication and account flows, merged.** The owner merged [PR #28](https://github.com/vitalminds-devops/nexus-app-live/pull/28) as `d304df7` after the standard check and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49153129303)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49155041720)).
- **Field errors.** Login and change password report empty fields and a mismatched confirmation next to the field. These checks no longer send a request or show raw validation text.
- **Server refusals.** API messages are shown as is. Keyboard focus returns to the form after a refusal instead of being lost.
- **Restore status.** Change password and the root entry show a status while the session restores.
- **Unchanged.** Auth semantics, the API and the session are unchanged.

Local verification on the disposable database:
- Nine new browser regressions, failing on the baseline first.
- 160 Chromium tests, 237 PostgreSQL API tests and 69 unit tests.
- Axe found zero violations on the error states in both themes.

An independent reviewer's findings were fixed, and its follow-up run passed. Screen-reader and real-device testing remain for Phase 5. [Verification report](nexus-uiux-package/phase-4a/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4a/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4a/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04B

**14 December 2026 · Customers and sales/pipeline, merged.** The owner merged [PR #30](https://github.com/vitalminds-devops/nexus-app-live/pull/30) as `a1e537b` after the standard check and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49173540030)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49179998382)). Pipeline is now usable by keyboard and recovers from failed reads:
- **Opening job orders.** Queue rows open their job order by keyboard.
- **Focus.** The job order sheet and the lead dialogs return focus to whatever opened them.
- **Failed reads.** Leads, queues, a customer's job orders and KYC documents show the error with Retry instead of an empty list.
- **Close deal.**
  - It no longer reports KYC files missing when the KYC read failed.
  - It allows one submission at a time.
  - It shows address errors at their fields.
  - After a refusal it refreshes the lists, including the case where a lost response hid a committed close.
- **KYC removal.** Removing a KYC file asks for confirmation.
- **Unchanged.** API contracts, permissions and lead attribution are unchanged.

Local verification on the disposable database:
- 12 new browser regressions. 11 failed on baseline source; the menu-focus case is timing-dependent there and was observed interactively. A mutation run confirmed the duplicate-submit guard.
- The full browser suite, 237 PostgreSQL API tests and 69 unit tests (see the report for the final revision).

An independent reviewer found three regressions in shared components. All were fixed, and its follow-up run passed. Slice 4C awaits owner direction. [Verification report](nexus-uiux-package/phase-4b/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4b/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4b/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04C

**14 December 2026 · Job orders and dispatch, merged.** The owner merged [PR #32](https://github.com/vitalminds-devops/nexus-app-live/pull/32) as `3a72501` after the standard check and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49201387830)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49203585700)). Dispatch and job orders recover from failed reads and keep keyboard focus:
- **Crews.** A failed read of the crews or the technicians shows the error with Retry. Edit crew can no longer save while the technicians are unloaded, which previously cleared the crew's leader and driver.
- **Moves.** A failed read of a row's moves shows the error with Retry. The dispatch dialog waits for the crews. A move sends one request, cannot be dismissed while saving and shows a refusal inside the dialog.
- **Board.** Moving a row by keyboard keeps focus on it, and a refused reorder reloads the day.
- **Focus.** Move, group and crew dialogs return focus to what opened them, or to a nearby row when the row left the list.
- **Files.** Removing a job order attachment asks for confirmation.
- **New job order.** It no longer reports KYC files missing when the KYC read failed.
- **Unchanged.** Transitions, API contracts and permissions are unchanged.

Local verification on the disposable database:
- 15 new browser regressions, RED on baseline source.
- Targeted runs of the related and shared-consumer specs, 237 PostgreSQL API tests and 69 unit tests.
- The full local browser suite stopped after 110 passing tests because the host ran low on memory; the hosted check runs it in full.

An independent reviewer's findings were all fixed, including three minors first deferred. Its follow-up found nothing remaining. The hosted full browser suite passed on both submitted heads (187, then 191 tests). Slice 4D awaits owner direction. [Verification report](nexus-uiux-package/phase-4c/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4c/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4c/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04D

**14 December 2026 · Technician field interfaces and SAR, merged (partially verified).** The owner merged [PR #34](https://github.com/vitalminds-devops/nexus-app-live/pull/34) as `2f56675` after the standard check (203 browser tests) and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49224971698)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49227136224)). Field screens send each submission once, recover from failed reads and meet the 44 px field target:
- **Tools.**
  - Three quick submits of Declare tools used to create three declarations. Now one request is sent.
  - A failed tools read shows the error with Retry instead of "Every tool is on the list".
  - Withdrawing a declaration is confirmed.
  - Focus returns to Declare tools.
- **SAR.**
  - A failed SAR or material catalog read offers Retry, and a submit sends one request.
  - The form starts at its heading.
  - Choices use Native Select and the material search uses Combobox.
  - The job sheet is the full width of a phone.
- **Touch targets.** Show files (20 px) and the other field controls are 44 px tall.
- **Signatures.** The canvas is still handwritten only (owner decision 01). It takes keyboard focus and says it needs a finger, stylus or mouse. Keyboard signing stays **blocked** pending a business decision.
- **Unchanged.** Signature output, payloads, permissions and API contracts are unchanged.

Local verification on the disposable database:
- 12 new browser regressions, RED on baseline source. A mutation run confirmed both duplicate-submit guards.
- 73 targeted and shared-consumer browser tests, 237 PostgreSQL API tests and 69 unit tests.
- Axe found zero violations on 11 field states in both themes.

The independent review was stopped before it reported and is outstanding. Keyboard signing remains blocked pending a business decision. Slice 4E awaits owner direction. [Verification report](nexus-uiux-package/phase-4d/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4d/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4d/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04E

**14 December 2026 · Warehouse and inventory, merged.** The owner merged [PR #36](https://github.com/vitalminds-devops/nexus-app-live/pull/36) as `281bf98` after the standard check (220 browser tests) and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49241937271)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49244091417)); one 4C browser test was flaky there and passed on retry.
- **One request per save.** Three quick submits of Adjust stock, New delivery or New transfer used to record three times. One adjustment added 3 to stock instead of 1. Now each sends one request, as do Setup, Undo usage, Record recovery and document removal. A refused save can be corrected and saved again.
- **Failed reads.** A failed read of materials, locations, units or categories used to leave the pickers silently empty. It now shows the error with Retry, and the dialogs that depend on it cannot save. The Stock panel and the technician filter also offer Retry.
- **Phones.** Setup no longer widens the page at 320 px. Its tabs scroll inside their own strip.
- **Focus.** Closing a Stock, Usage, Tool declarations or delivery detail returns focus to its row, or to the search or filter if the row has gone. Retry keeps focus on the page.
- **Documents.** Removing a delivery document is confirmed in a dialog.
- **Unchanged.** Stock rules, payloads, permissions and API contracts are unchanged.

Local verification on the disposable database:
- 17 new browser regressions, RED before their fixes. A mutation run confirmed the three stock guards.
- 94 related and shared-consumer browser tests, 237 PostgreSQL API tests and 69 unit tests.
- Axe found no new violations. Two pre-existing table and shell candidates are recorded for Phase 5.

An independent reviewer's findings, mainly focus fallbacks, were fixed, and its follow-up rated the slice ready to merge. Slice 4F awaits owner direction. [Verification report](nexus-uiux-package/phase-4e/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4e/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4e/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04F

**15 December 2026 · Business center and outages, merged.** The owner merged [PR #38](https://github.com/vitalminds-devops/nexus-app-live/pull/38) as `e03aaf1` after the standard check (228 browser tests) and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49446654960)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49457017788)).
- **One request per save.** Three quick submits of a communication log that opens a job order used to create three logs and three job orders. Outbound calls, CX logs, inquiries and outages also saved three times. Every Business Center and Outages form now sends one request, and a refused save can be corrected and saved again.
- **Failed reads.** When the channel, concern, action or CX category lists failed to load, the dialog showed only the error. It now offers Retry. A list Retry keeps focus in the list.
- **Focus.** Closing any of these forms, or Record recovery, returns focus to the button that opened it. When a save moves its row out of a filtered list, such as a resolved outage, focus goes to the filter.
- **Phones.** The job-order section and the nine survey ratings no longer scroll sideways in a 320 px dialog.
- **Shared.** Collections payments, IBAS, Reporting targets and Warehouse recoveries use the same components and gain the same behavior.
- **Unchanged.** Business rules, payloads, permissions and API contracts are unchanged.

Local verification on the disposable database:
- 8 new browser regressions, each RED before its fix. A mutation run confirmed the submit guard.
- 60 related and shared-consumer browser tests, 237 PostgreSQL API tests and 69 unit tests.
- Axe found no new violations. The pre-existing table and shell candidates remain open for an owner decision or Phase 5.

An independent reviewer found no blocking issues, and its minor findings were fixed. Slice 4G awaits owner direction. [Verification report](nexus-uiux-package/phase-4f/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4f/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4f/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04G

**15 December 2026 · Collections, dashboard and reporting, merged.** The owner merged [PR #40](https://github.com/vitalminds-devops/nexus-app-live/pull/40) as `6dbf2a1` after the standard check (236 browser tests) and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49477248312)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49481184745)).
- **One request per action.** Three quick presses of Attach evidence stored three files. An IBAS import created three import records, and Generate Excel queued three reports. Verify, Approve and Reopen sent three requests and then showed a false error. Each now sends one request.
- **Confirmations.** Approving a collection day locks it, so it now asks first, as the design system requires. Removing evidence uses the same confirmation. If another user approves the day first, the confirmation closes and the page says the day is already approved.
- **Failed reads.** A failed payment option read now offers Retry. Retry on a collection day, a dashboard, the report lists or the targets list keeps focus on the page.
- **Focus.** Focus stays on the page after Verify, Approve, Reopen, Save reconciliation, Attach evidence and Remove evidence, including when the server refuses the request.
- **Accessibility.** Report download buttons now include their visible "Excel" label in their name (WCAG 2.5.3).
- **Unchanged.** Amounts, decimal formatting, server totals, approval rules, report definitions and exports, tenant days, permissions and API contracts are unchanged.

Local verification on the disposable database:
- 8 new browser regressions, each RED before its fix. A mutation run confirmed the submit guard.
- 60 related and shared-consumer browser tests, 237 PostgreSQL API tests and 69 unit tests.
- Axe found one fewer violation and no new ones. The pre-existing table and shell candidates remain open.

An independent reviewer found no critical issues. Its two important findings were fixed with new regressions: a refused approval left its confirmation open, and focus was lost after saving or attaching. Its follow-up rated the slice ready to merge. [Verification report](nexus-uiux-package/phase-4g/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4g/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4g/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 04H

**16 December 2026 · Settings and tenant administration, merged.** The owner merged [PR #42](https://github.com/vitalminds-devops/nexus-app-live/pull/42) as `d68639a` after the standard check (248 browser tests) and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49711764482)). The post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49721794710)).
- **Confirmations.** Resetting a user's password and deactivating a user both sign the user out at once, and a reset password cannot be restored. Removing the tenant logo shows the Nexus logo to everyone in the tenant. All three now ask first, like tenant deactivation. Reactivating stays one click.
- **One request per action.** Three quick presses of Create user, Create tenant or a reference list's Create sent three requests. The server refused the duplicates, but each now sends one. Removing the logo sent three requests; it now sends one.
- **Failed reads.** The users list showed an empty table when its read failed, and the tenants list a blank one. Tenant and Role access showed a message with no way to retry, and the province list showed nothing. Each now shows the error with Retry. A failed background refresh no longer discards unsaved Tenant settings.
- **Focus and field errors.** Focus returns to the control that opened a dialog, including after the temporary password. The colour error and the "username or email" error belong to their fields.
- **Unchanged.** Permissions, tenant scope, colour contrast rules, the temporary password shown once, logos and API contracts are unchanged.

Local verification on the disposable database:
- 12 new browser regressions, each RED before its fix. A mutation run confirmed the submit guard.
- 48 related browser tests on the final code, 237 PostgreSQL API tests and 69 unit tests.
- Axe found three fewer violations and no new ones. Two synthetic tenants showed no cross-tenant data while switching, and the branded tenant kept its colour in both themes.

An independent reviewer found no critical issues. Its important finding, that a failed background refresh discarded unsaved Tenant settings, and five minor findings were fixed with new regressions. Its follow-up rated the slice ready to merge. [Verification report](nexus-uiux-package/phase-4h/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-4h/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-4h/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 05

**18 December 2026 · Cross-module hardening, partially verified.** Keyboard users can reach and scroll named wide tables in Warehouse, Business center, Collections and Dashboard, and fitting tables do not add a tab stop. The desktop sidebar has a named landmark. Branded primary-button hover contrast on a valid near-threshold color improved from 3.15:1 to 5.57:1 in Light. The phone drawer respects reduced motion and returns focus after dismissal. Generated shadcn components, permission rules and API contracts stay intact.

The interactive Chromium comparison covered nine role landings, eight denied routes and ten viewport and breakpoint sizes. A fresh reviewer independently checked Serials keyboard scrolling and pagination, and drawer motion and focus in Chromium, Firefox and WebKit. A follow-up verified representative announcements with NVDA, measured the 23 previously inconclusive contrast samples, and confirmed authenticated WebKit navigation and reload over HTTPS. The independent Phase 04D review found two regressions, now fixed in the follow-up candidate. The owner confirmed touchscreen SAR signing and accepted keyboard-only signing as a known limitation for this phase. Physical devices, native Safari and the account-menu findings remain open. Owner `nodexmon` merged [PR #62](https://github.com/vitalminds-devops/nexus-app-live/pull/62) as `c0b449f` with the same tree as tested head `ab8616a`. The [PR CI run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50216916482) passed the standard check, including 283 browser tests, and all seven Compose rehearsals. The standard check on the merge passed 283 browser tests and 317 API E2E tests. [Main push run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50221619988) [Verification report](nexus-uiux-package/phase-5/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-5/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-5/ACCEPTANCE-CHECKLIST.md)

## UI/UX modernization, Phase 06

**18 December 2026 · Governance and CI, merged, partially verified.** The owner merged [PR #65](https://github.com/vitalminds-devops/nexus-app-live/pull/65) as `0bc75d3`. The PR check and all seven Compose rehearsals passed on the final head ([PR checks](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50242173898)), and the post-merge check on `main` passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50244710711)). The UI rules are now permanent and enforced. `pnpm test:governance` runs offline in CI and fails on an unregistered or altered shadcn primitive, an unapproved dependency or competing UI kit, a duplicate primitive, a native select, textarea or text input, and a hard-coded colour. It passes the real tree with seven file-scoped exceptions, which the owner approved, and it failed a deliberate violation locally and in CI. The provenance manifest now covers all 28 primitives, regenerated with the pinned shadcn CLI.

CI runs lint, types, unit tests and the build separately from API E2E and Browser E2E, behind an aggregate job still named `check`. Nothing was removed and Playwright stays serial. Fast checks now report in about 100 seconds. Total time is not shown to improve: three runs took 778 to 916 seconds against 881 to 924 before. The hosted check and seven Compose rehearsals passed on the tested head. A fresh reviewer's findings were fixed or documented, and it did not re-review the fixes. Open: a fresh review of the review fixes, and branch protection and CODEOWNERS, which are owner actions (the API showed no protection on `main`). Decision 0014 is accepted. [Verification report](nexus-uiux-package/phase-6/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-6/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-6/ACCEPTANCE-CHECKLIST.md) · [PR #65](https://github.com/vitalminds-devops/nexus-app-live/pull/65)

## UI/UX modernization, Phase 07

**18 December 2026 · Independent final audit, partially verified.** Audited `32171b3` from the owner-merged Phase 06 closeout. The exact main push check passed with 317 PostgreSQL API E2E tests and 284 Chromium tests. The closeout PR passed all seven Compose rehearsals. Fresh checks matched all 28 Radix Nova registry entries and pinned generated previews. The audit changed documentation only. [Main CI](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50248442309) · [Prerequisite Compose rehearsals](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50246574653)

Local PostgreSQL API E2E passed all 317 cases. The local serial Chromium suite had 283 first-attempt passes and one Collections fixture timeout that passed on retry. The interactive replay covered all nine role landings, direct denied routes, staff layout at 320 and 1440 px, Customer sheet focus, a controlled read failure and tenant brand persistence. The reference editor's dependent-read handling, the desktop account-menu accessibility finding, keyboard-only SAR signing and governance scanner gaps remain open. Wider accessibility and field-device verification, required-check settings and CODEOWNERS remain pending. Business acceptance of workflows, Finance and Reporting sign-off and production launch still have separate gates. [Verification report](nexus-uiux-package/phase-7/VERIFICATION-REPORT.md) · [Coverage](nexus-uiux-package/phase-7/COVERAGE.md) · [Acceptance checklist](nexus-uiux-package/phase-7/ACCEPTANCE-CHECKLIST.md)

**21 December 2026 · Re-verification, still partially verified.** A separate session reproduced the Settings reference-editor finding, the account-menu axe result and the three governance-scanner gaps. With the read failing, an untouched Edit kept the stored sales team, so the edit problem is a misleading display, not data loss. Focus stayed inside the open menu. It confirmed the hosted counts (317 API, 284 Chromium) and all 11 jobs on `0361e7f`. [Addendum](nexus-uiux-package/phase-7/VERIFICATION-REPORT.md#8-re-verification-addendum)

## UI/UX Phase 07 remediation: F07-01 and F07-04

**21 December 2026 · Reference form picker lists, owner-requested fix.** In Settings → Reference data, a form whose picker list (sales teams, log options, remark classifications) failed to load showed only "None" with Create enabled. On Edit it showed "None" for a stored choice. The picker and Save now wait until the list loads, and a failed read shows an Alert with Retry beside the field. A new browser test in `settings-ux.spec.ts` covers this: it saw the defect before the fix (no alert), and passes after it. It checks Edit and Create under a failed read, Retry, the saved team read back from the API, and the stored team shown after recovery. Locally, `settings-ux` and `reference-data` passed 17 of 17, and web lint, typecheck and governance passed. Light, Dark and 390 px screenshots were inspected. Keyboard Tab reaches Retry. A fresh-context review found nothing above low severity, and its two actionable items were fixed. Open: a brief "None" in the disabled picker while the list loads, and two alerts on Concern, which uses the same list for two fields. The full browser and API suites run in hosted CI on this PR. Phase 07 audit: [PR #67](https://github.com/vitalminds-devops/nexus-app-live/pull/67).

**21 December 2026 · Merged at the owner's instruction.** [PR #68](https://github.com/vitalminds-devops/nexus-app-live/pull/68) (F07-01) merged as `120de3b` after all 11 checks passed on `b888537` ([run 50723637577](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50723637577)). [PR #69](https://github.com/vitalminds-devops/nexus-app-live/pull/69) (F07-04, governance scanner) merged as `be37f30` after all 11 checks passed on `5a33725` ([run 50724359847](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50724359847)). A fresh-context review of #69 found one medium issue, which was fixed before merge. The agent performed the merges because the owner explicitly instructed it, an exception to the rule that agents do not merge their own PRs. The audit [PR #67](https://github.com/vitalminds-devops/nexus-app-live/pull/67) merged as `3342c3e`. Post-merge `main` runs passed for all three merges ([run 50726147025](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50726147025), [run 50726242452](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50726242452), [run 50727960034](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50727960034)). The Phase 07 audit stays partially verified; see the [closeout](nexus-uiux-package/phase-7/VERIFICATION-REPORT.md#9-post-merge-closeout).

## UI/UX Phase 07 remediation: F07-02 (open menus)

**21 December 2026 · Menus no longer hide the page, partly.** [PR #71](https://github.com/vitalminds-devops/nexus-app-live/pull/71) made the account, theme and Users, Crews, Sales and Job orders row menus non-modal, so an open menu no longer sets `aria-hidden` on `main` (axe `aria-hidden-focus`). The tenant switcher and the Tenants row menu stayed modal: as non-modal, switching tenant on Reports hung the page and the cause was not found. All 11 checks passed on `9bc8a60` ([run 50839364105](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50839364105)), and the agent merged it as `8320702` at the owner's explicit instruction.

**22 December 2026 · Post-merge `main` failed; theme menu made modal again.** Browser E2E on `8320702` failed ([run 50841818204](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50841818204)): the `theme.spec.ts` test "a branded tenant keeps readable primary colors and can switch themes on mobile" timed out on both attempts. The trace shows the non-modal theme menu reopening and closing about 3 ms later, so the Light item was never there to click. The test had not failed in any of the 40 earlier failed runs checked. At the owner's choice the theme menu is modal again, and the open-menu accessibility test no longer covers it. F07-02 stays partial: five menus are non-modal, while the tenant switcher, the Tenants row menu and the theme menu still hide `main` while open. The root cause of the dismissal is not found.

**22 December 2026 · `main` green again; flaky Retry test fixed.** [PR #72](https://github.com/vitalminds-devops/nexus-app-live/pull/72) merged as `8ecefa2` after all 11 checks passed on `4f23424`, and the post-merge `main` run passed ([run 50917895124](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50917895124)). The re-run of run 50841818204 had also failed `job-orders-dispatch.spec.ts` "Retry in a row menu keeps keyboard focus in the menu" on both attempts. The failure snapshot shows the Dispatched item focused inside the menu: the menu moves focus one animation frame after the refetch renders, and the test read focus once, before that frame. The test now polls for focus; the app is unchanged.

## UI/UX enhancement: shadcn date and time pickers

**22 December 2026 · Dispatch screens audited and fixed; every native date, date-time, month and time input is now shadcn. Local verification only, no pull request or hosted CI yet.** An audit of the Dispatch role's screens in a real browser found a raw `<button>` as the row opener, a native date input, and a stray vertical scrollbar on four underline tab strips (Dashboard, Sales, Settings, Dispatch) and on the job-order sheet's tabs. The fixes use official shadcn Calendar and Popover (recorded in `components.provenance.json`; `react-day-picker` and `date-fns` added to `approvedDependencies`, approved by the owner on 22 December 2026) and compositions in `apps/web/src/components/date-picker.tsx`: `DatePicker` (11 plain date inputs), `DateTimePicker` (12 `datetime-local` inputs) and `TimePicker` (2 `time` inputs, tenant lead window), all submitting through a hidden input in forms. The activation-target month is a shadcn Select. The birthday picker's month and year choosers are shadcn Selects, not the Calendar's native ones. Because a picker has no native `required`, the transition dialog now names an empty required date before it submits.

Verified locally: root lint, typecheck and unit tests (9 + 13 + 39 + 138) passed, `pnpm test:governance` passed 68 of 68 with 0 violations, and the full browser suite of 286 tests gave 284 passes and 2 failures: `settings-ux` "removing the logo ... sends one request" (two delete requests) and `verifi-sar-validation` "the profile lists unsent photos" (the photo list was not shown after a reload). Both files then passed 19 of 19 when run alone, so the failures are treated as flaky and the cause was not found; neither area was changed. There was no single clean 286 of 286 pass. Earlier runs also failed on test-helper bugs (a calendar paged the wrong way) and on a real defect, since fixed: clicking the already-selected day left the popover open. Checked in the browser in Light and Dark, with the keyboard, in a dialog, and at 375 px: the dispatch day, the birthday dropdowns, the outage date-time fields, the tenant lead window and the activation-target month. No native date or time input remains on those screens except the tenant colour input, which has an approved exception.

Open: the tab strip shows the stock shadcn keyboard-focus border on a tab right after a mouse click, because Radix focuses it programmatically; it is in `ui/tabs.tsx`, predates this work and was left alone. Hosted CI, an independent review and a check of the other roles' screens have not happened; only the Dispatch role was audited.

**22 December 2026 · Dispatch board redesigned as cards with drag-and-drop ordering. Local verification only, no pull request or hosted CI yet.** Each dispatch is now a card: run position, customer and status, address, crew and time, and a "Set group" chip. The whole card opens the job order. Cards are reordered by dragging a handle within their municipality group (a card cannot be dropped into another group), or by keyboard: Space to pick up, arrow keys to move, Space to drop, Escape to cancel, with spoken announcements. The up and down buttons are gone. This adds `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/utilities` to `approvedDependencies`, added at the owner's request for drag-and-drop; formal confirmation of the three packages is still open. The new order is applied in the same render that ends the drag, which removed a one-frame lag before the card landed in its slot. A defect found while testing real mouse input was fixed: the card's click area collapsed to its title because the button's press effect moved the click overlay.

Verified locally: root lint, typecheck and unit tests passed, `pnpm test:governance` passed 68 of 68, and 29 of 29 browser specs passed for Dispatch, job orders, technician and roles; three specs now drive the keyboard drag. A real mouse drag saved with status 200, kept focus on the dragged card's handle, and the order held after a reload. The full browser suite was not re-run for this change. Touch dragging was not tested on a device. Open: a drop onto another group does nothing, because the server keeps each group's order separately.

**22 December 2026 · Dispatch Crews tab redesigned as cards, with today's load and stock. Local verification only, no pull request or hosted CI yet.** Each crew is a card: the leader and driver with role labels and initials, members as chips with a count, a warning when the crew cannot take today's dispatches (no leader or no members), and a "Carrying" list of the stock held at the crew's stock location with a link to Warehouse. A badge shows today's load as "N out · M done" and opens the Board filtered to that crew; the filter hides cards only, so positions still follow the whole day and dragging is off while it is on. `GET /crews` now returns `dispatchesToday` and `dispatchesOpenToday`, counted for the crew's tenant business day, with a PostgreSQL test written first. "Carrying" reads the existing `GET /stock/balances` and so needs no API change, and the section is hidden for roles that cannot read the warehouse. The clicked-tab focus box on the Dispatch tabs is now a soft inset ring.

Verified locally: root lint, typecheck and unit tests passed, `pnpm test:governance` passed 68 of 68, the dispatch and VeriFi-dispatch API specs passed 37 of 37, and 32 of 32 browser specs passed for Dispatch, job orders, technician and roles, including three new Crews specs. Open: the full browser and API suites were not re-run for this change, dark and phone layouts of the new Crews sections were not inspected, the New and Edit crew dialogs were not re-checked, and "View stock" opens Warehouse without a location filter. The Sales and Settings tabs keep the old focus box.

**22 December 2026 · Merged: Dispatch screens ([PR #75](https://github.com/vitalminds-devops/nexus-app-live/pull/75)) and the legacy parity checklist ([PR #74](https://github.com/vitalminds-devops/nexus-app-live/pull/74)).** The agent performed both merges because the owner explicitly instructed it to merge once CI passed, an exception to the rule that agents do not merge their own PRs. #75 merged as `f3a0945` after all 11 checks passed on `c565dbc` ([run 50987298063](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50987298063)). #74 merged as `69cc81f` after all 11 checks passed on `82030a8` ([run 50985462153](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50985462153)). The post-merge `main` runs passed for both: API E2E, Browser E2E and static checks on `f3a0945` ([run 50989958536](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50989958536)), and `69cc81f` ([run 50987691705](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50987691705)). Merging #75 was the owner's approval of the five new packages: `react-day-picker`, `date-fns`, `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/utilities`.

A fresh-context review of #75 found no merge blockers. Two findings were fixed before merge: the keyboard-drag test helper now waits on dnd-kit's announcements instead of fixed sleeps, and the filtered-Board crew chip takes the name from the dispatch rows. Left open: the converted date pickers have no native `required`, which is safe for today's callers but not for a future required field without a default; `GET /crews` has no test for a platform administrator seeing two timezones; and the crews test seeds dispatches at "now plus a minute", which could cross Manila midnight in about one run in 1,400. The earlier "no pull request or hosted CI yet" notes above are now out of date: hosted CI ran the full API and browser suites on the PR and on `main`, and they passed. The [legacy parity checklist](LEGACY-PARITY.md) is on `main`.

## Progress by phase

| Phase | Delivered | Remaining before operational use |
| --- | --- | --- |
| **1. Foundation** | Login and account administration, tenant settings, role-based access, customer records, and the core job-order workflow and history. | Create the first tenant and staff accounts. Set the timezone and service area, and verify sign-in and permissions for each launch role. [Web UI plan](WEB-UI.md#ui-1-shell-and-auth-phase-1) |
| **2. Sales** | Customer screens, leads, close deals, identity-document uploads, verification and approval queues, sales teams, and the plan catalogue. | Configure plans, sales sources, teams and document requirements. Run a test lead through close deal and the relevant approval queues. [Web UI plan](WEB-UI.md#ui-2-sales-phase-2) |
| **3. Dispatch and field** | Dispatch board, crew assignment, monitoring, technician work list, field attachments, signed service reports and modem pull-outs. | Set up crews. Verify that dispatch can assign a job and the assigned technician can see it, submit evidence and sign the service report. [Web UI plan](WEB-UI.md#ui-3-dispatch-and-field-phase-3--cutover-a) |
| **4. Warehouse** | Stock views, deliveries, transfers, job-order material usage and reversals, adjustments, equipment recoveries and tool declarations. | Set up materials and stock locations. Use test deliveries to check balances, serial and reel tracking, and job-order usage and reversal. |
| **5. Business Center and Outages** | Inbound communication logs, outbound call-outs, surveys, customer experience logs, inquiries, outage tracking, and equipment recovery by Business Center officers. Inbound logs can open a Dispatch job order. | Configure launch log options, confirm survey prompts and scale, and rehearse linked Dispatch creation, outage recording and resolution, and equipment recovery with the intended roles and receiving locations. [Web UI plan](WEB-UI.md#ui-5-business-center-phase-5) |
| **6. Collections** | Payment logging, IBAS audit-trail uploads (CSV or XLSX) with duplicate detection, and daily reconciliation with separate verification and approval. | Confirm Finance settings and test payments and daily approval with sample records. Validate a representative file if Finance plans to use IBAS uploads at launch. [Web UI plan](WEB-UI.md#ui-6-collections-phase-6) |
| **7. Dashboards, reports and targets** | Sales, Dispatch and Business Center dashboards, 18 Excel report types generated in the background, and activation targets by month, plan family and source. Sales dashboards use the plan points already managed in Settings. | Confirm empty-state behavior and access by role, then verify dashboard totals and workbook downloads using staging activity. Enter current activation targets when the business provides them. [Web UI plan](WEB-UI.md#ui-8-dashboards-reports-and-targets-phase-7) |

### Phase 1 follow-up

Phase 1 adds browser regressions for sign-in, staff account management, tenant configuration, and recovery from access and page errors. It also tests job-order transitions independently against ADR 0002. Phase 1 sign-off still requires the clean-tenant staging rehearsal with Compose and private S3-compatible storage. [Phase 1 Foundation plan](../superpowers/plans/2026-12-12-phase-1-foundation.md)

**Session integrity and recovery update, 12 December 2026.** PostgreSQL now serializes refresh rotation and revocation on the user row, including account lifecycle changes. The web shell offers a retry when logout cannot be confirmed and completes confirmed logout while a refresh response is pending. Known denied routes link to the user's start page. Users with no available modules can reach the no-access page and sign out there. [Remediation plan](../superpowers/plans/2026-12-12-phase-1-session-integrity.md) · [Authentication ADR](../decisions/0005-auth.md)

Local verification passed build, lint, typecheck, 77 unit tests, 199 API end-to-end tests against PostgreSQL, and 121 Chromium tests. Lint reported existing warnings. The regressions reproduced the concurrency, logout and denied-screen failures before the corresponding fixes.

The Foundation Compose script now checks cookie attributes, refresh rotation, logout and Business Center role access. The workflow retains all seven Compose rehearsals. Docker was unavailable for this local run. The hosted Compose run and clean-tenant staging sign-off remain pending. [CI workflow](../../.github/workflows/ci.yml)

**F-01 correction, 13 December 2026.** Competing administrative writes now classify role changes and deactivation from the locked account state. Token version, refresh revocation and attributed audit entries commit with the account edit. PostgreSQL tests cover overlapping role and activity edits, rotation, reactivation and profile edits that preserve sessions. Foundation rehearsal checks that both an old access token and a rotated refresh token stay unusable after reactivation. [Implementation plan and evidence](../superpowers/plans/2026-12-13-final-implementation-corrections.md)

### Phase 2 follow-up

Sales staff can assign an external agent on the lead and choose an alternate service address at close. The browser regression follows one job order through KYC, Verification, OMD validation, CX confirmation, and activation, then reloads the customer to verify the account number and saved terms. Pull requests run a Phase 2 Sales Compose rehearsal with a clean synthetic tenant and private MinIO storage. The implementation plan also tracks staff acceptance with the launch configuration. [Phase 2 Sales plan](../superpowers/plans/2026-12-12-phase-2-sales.md)

Lead edits and closes share a PostgreSQL row lock. An edit that commits first supplies the internal and external agent attribution for the activation order. A close that commits first links one order and rejects a waiting edit with HTTP 409. The Sales rehearsal checks the saved lead link, both agent IDs and the customer's order count before continuing to activation.

Sales quick-add saves the prospect and lead in one transaction. A failed lead save rolls back the prospect. The open form reuses a submission ID scoped to the creator and tenant, so a retry after a lost response returns the saved lead. After leaving the form, staff can look up the committed lead in Pipeline or its prospect in Customers. The standalone customer and existing-customer lead paths retain their own endpoints. [Phase 2 integrity plan](../superpowers/plans/2026-12-12-phase-2-sales-integrity.md)

**S-01 correction, 13 December 2026.** A submission ID binds the creator and tenant to a fingerprint of the original prospect and lead intent. A changed replay returns 409. The form offers recovery of the committed lead and an explicit distinct submission using the current inputs. Older keyed records stay recoverable through the scoped GET. The additive migration must run before the API rollout. [Rollout checklist](MIGRATION-PLAN.md#foundation-sales-and-dispatch-remediation-rollout)

### Phase 3 follow-up

Dispatch can change the crew on an open attempt, and the board offers a retry when its read fails. Browser coverage follows the crew handoff through Today, checks the saved board grouping and order, and records a field outcome through the job-order dialog. Pull requests run a Phase 3 Dispatch and Field Compose rehearsal with a clean synthetic tenant and private MinIO storage. [Phase 3 Dispatch and Field plan](../superpowers/plans/2026-12-12-phase-3-dispatch-and-field.md)

**Dispatch concurrency update, 12 December 2026.** Crew changes and rescheduling read the effective board day under the job-order lock and validate the roster before saving. An incomplete handoff is rejected if a concurrent edit moves the attempt to today. A field result conflicts if the dispatch timestamp changes after validation, and a stale reorder rolls back if any row moves off the selected day. The standard API E2E job covers these overlaps, attempt replacement, technician visibility, and unchanged history after rejection. The Dispatch Compose rehearsal now moves an attempt to a future date, rejects an incomplete roster for today, then restores a complete roster and checks the board and Today before exercising evidence and SAR. [Remediation plan](../superpowers/plans/2026-12-12-phase-3-dispatch-concurrency.md) · [Independent re-audit](../../PHASE-RE-AUDIT.md) · [CI workflow](../../.github/workflows/ci.yml)

Local verification reproduced the audited handoff and the related reorder and field-outcome races before their fixes. The production build, lint, type checking, 77 unit tests, 206 API end-to-end tests, and 121 Chromium tests passed. The Dispatch smoke script passed against disposable PostgreSQL and a private S3-compatible emulator. Docker was unavailable locally, so the containerized rehearsal remains pending.

**Launch acceptance is pending.** On staging, use the launch timezone, service area, role restrictions, crew configuration, and private storage. Dispatch and technician staff should rehearse assignment and handoff, board order and grouping after reload, evidence upload, signed SAR and authorized PDF download, and resolution with persisted history. Record the date, revision, tenant configuration, test job number, staff sign-off, and any blockers.

**D-01 correction, 13 December 2026.** A field outcome from Dispatched carries the immutable attempt ID captured by the open form. The API rereads the job and attempt under the job-order lock. Replaced attempts conflict even when dispatch timestamps match. Closure, job status and attributed history commit together. Local regression coverage exercises both operation orderings, stale browser forms and replacement roster visibility. [Job order lifecycle](../decisions/0002-job-order-lifecycle.md)

**Final corrections verification.** The dedicated branch passed the production build, lint, type checking, 69 distinct unit tests, 237 PostgreSQL API tests and 126 Chromium tests. All 20 migrations deployed on a clean disposable database without schema drift. All eight smoke scripts passed syntax checks. Docker was unavailable locally. Hosted CI, the seven Compose rehearsals and focused independent acceptance of the candidate remain pending. [Verification record](../superpowers/plans/2026-12-13-final-implementation-corrections.md#verification-record)

### Phase 4 follow-up

**Warehouse integrity update · 12 December 2026.** New modem swaps capture the previous customer and job order, so staff can undo the swap and then undo the original installation. A conflicting swap or recovery cannot commit a second transition on the same installation. Technician declarations publish with all required evidence, and rollback cleanup checks for committed file metadata before deleting bytes. [Implementation plan](../superpowers/plans/2026-12-12-phase-4-warehouse-integrity.md)

The pull-request Warehouse Compose rehearsal covers serial, reel and bulk receipts, private delivery documents, crew transfers, overdraft refusal, both reversals in sequence, and authenticated retrieval of mandatory declaration evidence. [CI workflow](../../.github/workflows/ci.yml)

Local verification passed the production build, lint, type checking, 77 unit tests, 197 API integration tests, and 117 Chromium tests. The Warehouse smoke script passed against disposable PostgreSQL and an S3 emulator configured to require signed requests. Docker was unavailable locally, so the containerized Warehouse rehearsal on the release revision remains pending.

Warehouse launch acceptance and reconciliation of older swaps and incomplete declarations are pending. Apply the additive migration before enabling writes on the release revision and capture sign-off in staging. [Warehouse cutover checks](WAREHOUSE-CUTOVER.md)

### Phase 5 follow-up

BC officers can record an installed unit in **Business center → Recoveries**. Inventory Staff can see the same serial as **Terminated** at its receiving location. The browser regression also checks that a refused recovery leaves records and stock unchanged. Pull requests run a clean-tenant Phase 5 Compose rehearsal for recovery, linked Dispatch creation, and outage recording and resolution. [Phase 5 plan](../superpowers/plans/2026-12-12-phase-5-business-center-and-outages.md)

**Callback integrity update, 13 December 2026.** Conversion and ordinary edits now serialize on the callback row. A linked log keeps `FOR_JO`, rejects a duplicate conversion and accepts valid remarks changes. PostgreSQL regressions exercise both request orderings and check that a waiting conversion validates against the current concern and action. Chromium covers a stale edit form, and the Phase 5 smoke script checks refusals and exactly one persisted Dispatch order alongside recovery and outage readback. [Implementation plan](../superpowers/plans/2026-12-13-phase-5-callback-integrity.md) · [CI workflow](../../.github/workflows/ci.yml)

Local verification reproduced two persisted-state failures before the fix. Build, lint, type checking, 77 unit tests, 221 PostgreSQL API E2E tests and 124 Chromium tests passed. The final Business Center and recovery browser rerun passed all 10 tests. All seven smoke scripts passed against local production builds, disposable PostgreSQL databases and private S3-compatible emulation. Collections listed the emulator's stored objects and Reporting ran the workbook reader locally. Docker was unavailable, so the containerized CI rehearsals remain pending.

**Open business decision.** Recovery validates the receiving location and customer before writing. Staff can read historical recoveries after a location is deactivated. Business Center and Warehouse owners need to decide how an in-progress recovery should respond to a simultaneous customer soft deletion or location deactivation. [Cutover rules](BUSINESS-CENTER-CUTOVER.md#callback-and-recovery-integrity)

**Launch acceptance is pending.** In staging, use the launch timezone, service area, log options, concern and action matrix, role restrictions, and receiving locations. Have Business Center staff confirm all nine survey prompts and the meaning and direction of the 1–5 scale. With synthetic records, have BC officers and Inventory Staff rehearse recovery and verify the saved serial and location. Have Business Center and Dispatch staff verify the linked job order and confirm that an outage can be recorded and resolved. Record the date, revision, tenant configuration, synthetic record IDs, staff sign-off, and any blockers. [Business Center cutover](BUSINESS-CENTER-CUTOVER.md#go-live-gates)

### Phase 6 follow-up

Collections serializes payments, IBAS imports, evidence edits, summary creation and sign-off by tenant business day. Payment edits and deletions lock and reload the payment, including moves between days. Upload compensation waits for the transaction outcome before deleting unpublished bytes. The PostgreSQL regression cases reproduced six failures at the independent audit baseline and passed after remediation. Review also reproduced approval through a nonexistent date, which the API now rejects. [Remediation plan](../superpowers/plans/2027-04-05-phase-6-collections-integrity.md)

The Phase 6 Compose rehearsal now also checks approved-day payment creation, edits, date moves and deletion. It compares persisted records and the private MinIO inventory after refusals. Docker was unavailable locally, and the hosted rehearsal for this revision is pending. An unresolved upload outcome or a cleanup failure can leave private orphan bytes. [Collections cutover](COLLECTIONS-CUTOVER.md#collections-integrity-remediation)

**Finance launch acceptance is pending.** Confirm the launch configuration and whether IBAS import is in scope. Have the intended staff rehearse a payment and daily sign-off in staging. Record Finance acceptance and the evidence-retention decision in the cutover checklist. [Collections cutover](COLLECTIONS-CUTOVER.md#finance-launch-acceptance)

### Phase 7 reporting follow-up

The API tests read all 18 generated XLSX workbooks and check file cleanup after a worker failure. Chromium checks the persisted failed state and target editing roles. The Phase 7 Compose rehearsal exercises representative private exports and dashboard totals from a clean synthetic tenant. Launch acceptance remains open for the selected reports and dashboards, role restrictions, target values, and staging workbook comparisons. [Phase 7 plan](../superpowers/plans/2026-12-12-phase-7-reporting.md) · [Reporting launch acceptance](REPORTING-CUTOVER.md#launch-acceptance-record)

**Post-remediation verification, 13 December 2026.** Reporting remains **Complete** for the documented clean-tenant scope at `ef08893110a3eb00b3d2d1891c121f6694baae79`. The PostgreSQL suite now exercises recovery of an abandoned report claim while leaving a fresh claim active. Standard CI includes the full production build and Reporting smoke syntax check. All seven hosted Compose rehearsals passed on a checkout with the same Git tree as audited main. Docker was unavailable locally. [Verification commands and results](REPORTING-CUTOVER.md#post-remediation-regression-verification) · [Hosted Compose run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/48997167982)

## Warehouse corrections, transfers history and Overview (PR 1)

**28 December 2026 · Merged as [PR #77](https://github.com/vitalminds-devops/nexus-app-live/pull/77) (`86e3264`) after the hosted checks passed on its final head. **The post-merge check on `main` failed** ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/52211527656)): one browser test, `transfers.spec.ts` "New transfer starts empty after a save", timed out twice on the hosted runner (329 passed, 1 failed); everything else passed. It passed on the PR's own head, so it is a timing race in the test, not a product fault; the follow-up ([PR #78](https://github.com/vitalminds-devops/nexus-app-live/pull/78), `8adf59b`) changed the test to use the Transfers page's own New transfer link, and the post-merge check on `main` at that commit passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/52216682736)). The first hosted run on the PR had also failed that test and the Overview date-range test. The local `verifi-sar-validation` failure below did not occur on the hosted runner. Built on branch `feat/parity-pr1-warehouse-corrections`, final fixes applied after the whole-branch review. Warehouse staff can list and open past transfers, correct serialized and reel stock (write off a serial, add a found serial, set a reel's remaining meters), fix a serial's number or MAC, reverse a wrongly entered delivery, and see a Warehouse Overview. Nothing is edited or deleted: a mistake is corrected by another document, stock cannot go negative and a reversal that cannot be fully undone is refused with the blocking lines named ([decision 0015](../decisions/0015-stock-corrections.md)). Three additive migrations, each with a `down.sql`, ship with it. The Overview (low and zero stock against an optional reorder level in Setup, stock by location, usage, open exceptions) is tables and counts only, with no charts and no team points, deliberately, so the legacy warehouse dashboard is **partial** in [`LEGACY-PARITY.md`](LEGACY-PARITY.md). Nobody has exercised any of it by hand in staging.

Local verification on the branch, against the isolated `nexus_test` database:
- Lint, type check, 140 API unit tests and 39 web unit tests passed after the review fixes.
- API end-to-end on `nexus_test`: 357 tests, 356 passed first time. The one failure was a 5-second timeout in a VeriFi test (`verifi-submit`); that file passes alone, 8 of 8.
- Browser tests, one worker: 312 passed, 4 failed, 14 did not run (they follow failures inside the same files; re-running those four files gave 18 passed and 3 failed). `overview.spec.ts`, `tool-declarations.spec.ts` and `verifi-shell.spec.ts` passed when re-run alone. `verifi-sar-validation.spec.ts` ("the profile lists unsent photos") failed on three separate runs, including alone; this branch changes no VeriFi file, but I could not confirm it also fails on `main`.
- The two stale MAC-column tests (`usage.spec.ts`, `recoveries.spec.ts`) now pass.

**Remaining:**
- The `verifi-sar-validation` failure above happened only on this machine; the hosted runner passed it.
- Lock conflicts now answer 409 (PR 5, below).
- A unit written off as LOST that later turns up can now be restored (PR 5, below).
- Hosted checks, the owner's merge and the post-merge check go into a docs-only follow-up.

## Duplicate-customer warning (PR 3)

**28 December 2026 · Merged into `main` as [PR #80](https://github.com/vitalminds-devops/nexus-app-live/pull/80) (`f42f569`) after the hosted checks passed on its final head and an independent review found no must-fix items. Built on branch `feat/parity-pr3-duplicate-customer-warning`.** Creating a customer, or a lead with a new prospect, first asks the API whether the same person is already on record in the tenant. A match has the same normalized name, birthday and mobile number ([decision 0007](../decisions/0007-customer-identity.md)). The warning lists up to five matches with the name, account number, status and last four digits of the mobile, and offers "Use this customer", "Save as new anyway" or going back to the form. It never blocks: a failed check, or one slower than five seconds, lets the save through. No schema change and no new dependency. Nobody has exercised it by hand in staging.

Local verification on the branch, against the isolated `nexus_test` database:
- Lint, type check and UI governance (68 tests) passed. Unit tests: 140 API, 39 web, 15 shared, 13 VeriFi shared.
- API end-to-end, six files (customer duplicates, sales, locations, business center, job orders, tenancy): 114 passed, 12 of them new. They cover roles, tenant isolation, soft-deleted customers and the limited fields.
- Browser: the new `duplicate-customer.spec.ts` passed 16 of 16, in light and dark, with keyboard and focus checked and the screenshots inspected. `sales.spec.ts` and `pipeline.spec.ts` passed (18 tests). A later run of the new spec showed an intermittent focus race when the matched customer's detail was already open; it was fixed, and that test then passed five times in each theme.

**Remaining:**
- The full API end-to-end and browser suites were not run locally; the hosted check runs them. An independent review is still to be done.
- A Sales Agent sees a match created by someone else but cannot open it. The dialog says so and lets them save a new customer.
- The rule ignores the middle name. The owner still has to confirm that.
- Once a lead with a new prospect was sent, saving that form again does not repeat the check, also after a refusal or "Start distinct submission".
- Editing a customer does not check for duplicates.

## Reports and IBAS XLSX (PR 2)

**28 December 2026 · Merged as [PR #81](https://github.com/vitalminds-devops/nexus-app-live/pull/81) (`c2d4332`) after the hosted checks passed on its final head and two independent reviews.** Built on branch `feat/parity-pr2-reports-and-ibas-xlsx`. Three Excel reports are new, 18 in total: an inventory summary with the same figures as the screen, a tool declaration log, and a declaration summary with one row per tool. IBAS imports accept XLSX as well as CSV, with the same rules: 20 MB, 50,000 rows, and one bad amount refuses the whole file. No schema change and no new dependency. Nobody has exercised it by hand in staging.

**Three legacy reports are not built:** sales-agent attendance, liquidation and the combined workbook. The audits give no columns for them, so they wait for the owner's answers. [Column specification and questions](LEGACY-REPORT-SPECS.md)

Local verification on the branch, against the isolated `nexus_test` database:
- Lint, type check and UI governance (68 tests) passed. Unit tests: 191 API, 39 web, 15 shared, 13 VeriFi shared.
- API end-to-end, full suite: 385 of 385 passed on `89ba7ad`. After the last reader fix, only the collections file was run again: 34 of 34. New cases read each new workbook back for two tenants, compare the inventory summary with `GET /stock/summary`, and check roles, restrictions and soft-deleted records. Refused workbooks leave no import, row or file.
- An independent review found that a small crafted XLSX could exhaust the server's memory or block it, that inline rich text could import a wrong amount, and that an oversized amount gave a server error. All are fixed, each with a test that failed first. The new limits are in [Collections cutover](COLLECTIONS-CUTOVER.md#historical-data-rehearsal).
- Browser, before that last reader fix: `collections.spec.ts`, `collections-reporting-ux.spec.ts` and `reporting.spec.ts` passed, 15 of 15. The IBAS form and Reports were checked in light and dark, by keyboard, with the screenshots inspected. Keyboard focus was lost after an IBAS upload; it now returns to the file field.

**Remaining:**
- The full browser suite was not run locally; the hosted check runs it. The review fixes still need a second look.
- A CSV and an XLSX of the same export can write a number differently (`100.50` and `100.5`), so importing both can count the same payments twice. Finance should confirm whether anyone does that. [Collections cutover](COLLECTIONS-CUTOVER.md#historical-data-rehearsal)
- No real IBAS workbook was available. Test a redacted one before launch.
- The owner still has to confirm one declaration summary row per tool.
- The XLSX reader uses the XML tokenizer inside `exceljs` 4.4.0. Its tests must pass before that package is upgraded.
- A file at every limit at once (50,000 rows by 100 columns) took 16 seconds to read on this machine and blocked other requests for up to 2.2 seconds. With 20 columns it took 3.4 seconds, blocking for up to 0.6. Background processing stays deferred.

## Importer designs and rehearsal harness (PR 4)

**28 December 2026 · Merged as [PR #82](https://github.com/vitalminds-devops/nexus-app-live/pull/82) (`f868b9d`) after the hosted checks passed on its final head and an independent review (its three should-fix items were fixed first); the post-merge check on `main` also passed ([main check](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/52250942803)).** Built on branch `feat/parity-pr4-importer-designs-and-harness`. This adds designs and a checking tool. It adds no feature for staff, and **no legacy data was loaded or seen**.

- **Three designs:** [stock opening balances](STOCK-OPENING-IMPORTER.md), [customer merge](CUSTOMER-MERGE-IMPORTER.md) and the [NAP registry](NAP-REGISTRY.md).
- **A rehearsal harness:** `rehearse-legacy-import` reads CSV exports, applies the stock and customer rules and prints a reconciliation report. It has no database client and writes no file; a test follows its imports to check that.
- **No** importer, NAP screen, map, migration or new dependency.

Local verification on the branch:
- Lint, type check and UI governance (68 tests) passed. Unit tests: 262 API, 39 web, 15 shared, 13 VeriFi shared. 71 of the API tests are new.
- The built command ran on **synthetic** rows with planted mistakes, and reported them. From its output:

```text
This is a synthetic rules rehearsal, not real data. Nothing was imported.
serials: input 6 = accepted 5 + rejected 0 + review 1
reels: input 4 = accepted 2 + rejected 1 + review 1
SERIAL_COUNT: 2 checked, 1 failed
  FAILED ser-01 @ main: expected 3, actual 2
INVENTORY:subscribers:2: NAME_ONLY_CANDIDATE; compare with CRM:subscribers:2
Failed controls: 1
```

- An independent review found nothing blocking and three things to fix. All three are fixed, each with a test: a stray quote in a CSV could hide rows without an error, so such a file is now refused; other spellings of `main` were counted as the main warehouse, and now need review; and the test that the harness cannot write now allows only `readFile` and catches every import style and `fetch`.
- API end-to-end and browser tests were not run: no endpoint, screen or schema changed. The CSV parser of the IBAS import moved to its own file unchanged, and its unit tests passed.

**Questions for the owner** (details in each design):
- **Snapshot:** can we get a consistent export of both legacy databases, with a schema dump of Inventory? Most questions below wait for it.
- **Stock:** load it at all, or start clean (Q-stock-6)? A new `OPENING` movement type (Q-stock-3)? What do the material types and statuses (Q-stock-1) and the `sn_status` values (Q-stock-2) mean? Are tools in scope (Q-stock-4)? What are `installed` reels (Q-stock-5)? Refuse fractions (Q-stock-7)? Is cable counted in meters or reels (Q-stock-8)? Whose stock is in these tables (Q-stock-9)?
- **Customers:** what do the codes `APL`, `CNL`, `DEA` and null become (Q0007-1)? Can one client have several accounts (Q0007-2)? Name-only matches go to review (Q-new-1)? Split names on the last space (Q-new-2)? Who clears `needs_review`, and where (Q-new-3)? What status does an Inventory-only customer get (Q-new-4)? How are other partners' customers told apart (Q-new-5)?
- **NAP:** a link to an outside map, or approve a map dependency (Q-nap-1)? Link NAPs to job orders and outages (Q-nap-2)? Who may edit (Q-nap-3)? PSGC codes or text (Q-nap-4)? Needed at launch (Q-nap-5)? Which legacy field is the NAP code (Q-nap-6)?

**Remaining:**
- A run on a real snapshot, then the importers themselves if the owner wants them, and the NAP registry.
- The stock importer needs small changes to `move()` and to the Overview's zero-stock rule, listed in its design.
- Nothing in Nexus can clear `needs_review` or merge two customers yet.

## Legacy-parity remainder (PR 5 and PR 6)

**29 December 2026 · Merged as [PR #84](https://github.com/vitalminds-devops/nexus-app-live/pull/84) (`4eec1f8`) and [PR #85](https://github.com/vitalminds-devops/nexus-app-live/pull/85) (`308ef39`), each after green hosted checks on its final head and an independent fresh-context review with no must-fix item (its should-fix items were fixed first).** Post-merge check on `main` for PR 5: passed ([run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/52425511558)). Post-merge check for PR 6: passed ([run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/52430159237)). No staff-visible feature outside these items was added, and nobody has exercised any of it by hand in staging. [Plan](../superpowers/plans/2026-12-29-parity-remaining.md) · [Staging checklist](PARITY-STAGING-REHEARSAL.md)

- **Restore a written-off serial (PR 5).** A `DEFECTIVE` serial whose latest correction is a write-off can be restored to `GOOD` where it sits: a new stock-adjustment document (`SERIAL_RESTORE`) with a required reason, one `+1` movement through `move()`, nothing deleted, the write-off stays in history. Row action "Restore to stock" on Serials & reels. Two additive migrations with `down.sql` (the second refuses to roll back while a restore exists). A swapped-out customer unit is also `DEFECTIVE` but is refused. [Decision 0015](../decisions/0015-stock-corrections.md)
- **Lock conflicts answer 409 (PR 5).** A global filter turns a PostgreSQL deadlock or serialization failure into 409 "retry", never 500, for every endpoint. Tests force a real deadlock for a transfer and for a reel correction and assert 409 and a clean rollback. Usage and delivery reversal use the same filter but have no deadlock test of their own.
- **Duplicate check (PR 6).** One 5-second timer now covers the token refresh as well; a browser test holds the refresh for 8 seconds and the customer saves after about 5. Name matching now ignores spacing (`MA. TERESA`, `MA TERESA`, `MATERESA` agree); the middle name stays out of the rule. [Decision 0007](../decisions/0007-customer-identity.md)
- **IBAS XLSX (PR 6).** `_xHHHH_` text escapes are decoded; `_x0000_` and a surrogate outside a valid pair stay as typed. The row hash reads the amount column the same in CSV and XLSX (`100.50` = `100.5` = `"1,234.50"` vs `1234.5`). **This changes the hash:** a CSV amount with trailing decimal zeros imported earlier would import again from the same file. [Collections cutover](COLLECTIONS-CUTOVER.md#historical-data-rehearsal)

Local verification: lint, type check, UI governance (68 tests) and unit tests passed (PR 6 head: 283 API, 41 web, 16 shared, 13 VeriFi shared). API end-to-end: `warehouse` and `tenancy` 101 of 101 and `warehouse` 87 of 87 on PR 5; `collections`, `customer-duplicates`, `sales`, `reports` 90 of 90 and `collections` 34 of 34 after the review fix on PR 6. Browser, one worker: `corrections.spec.ts` 18 of 18 in light and dark with screenshots inspected; `duplicate-customer.spec.ts` and `collections.spec.ts` 18 of 18. Two new tests were written after their code, so no failing run was recorded for them: the restore tests and the name-spacing tests. The full API and browser suites ran on the hosted runner only.

**Not built, and why (open for the owner):**
- **Legacy snapshot work.** The stock and customer importers, and everything in the [PR 4 questions](STOCK-OPENING-IMPORTER.md), wait for a consistent export of both legacy databases.
- **NAP registry and map.** Needs a decision on an outside map link or a new map dependency (Q-nap-1). [Design](NAP-REGISTRY.md)
- **Three legacy reports** (sales-agent attendance, liquidation, combined workbook): the audits give no columns. [Questions](LEGACY-REPORT-SPECS.md)
- **Editing a customer does not check for duplicates** (decision 0007 says never on edit); a lead sent once is not checked again on re-save. Left as is: owner call.
- **A Sales Agent sees a match they cannot open.** By design, the dialog says so.
- **Owner confirmations:** one declaration-summary row per tool; whether any real IBAS file was already imported (the hash change above); the middle-name and spacing rules above.
- **Staging rehearsal** of PR 1 to PR 6 is a checklist for a person to run: [PARITY-STAGING-REHEARSAL.md](PARITY-STAGING-REHEARSAL.md).

## What happens next

| Order | Work | What to verify before moving on |
| --- | --- | --- |
| 🔵 **1. Set up staging** | Deploy Nexus with a clean database and private file storage. Configure a tenant, users and roles, plans, crews, materials and Warehouse locations. [Nexus setup](../../README.md) | Verify that staff can sign in, see their assigned modules and access the right tenant data. |
| 🟡 **2. Rehearse day-one workflows** | Use representative test records to run a sale through dispatch, field completion and material usage. Exercise Business Center, Collections and Reporting for any modules selected for launch. | Have staff confirm that records, permissions, stock changes and report totals match the test scenario. Resolve launch-blocking issues and repeat affected checks. |
| 🟡 **3. Launch production** | Confirm the day-one module scope and set up the production tenant and staff accounts. | Verify sign-in, role access and basic application health, then have staff start recording real activity in Nexus. |

## Deferred scope

| Area | Status | Scope |
| --- | --- | --- |
| Network and field | ⚪ **Deferred** | Network access point (NAP) registry, map and related reports, plus detailed outside-plant task fields. [NAP design](NAP-REGISTRY.md) · [Migration plan](MIGRATION-PLAN.md) |
| Legacy data | ⚪ **Deferred** | Importers for stock and customers, designed only. [Stock](STOCK-OPENING-IMPORTER.md) · [Customers](CUSTOMER-MERGE-IMPORTER.md) |
| Collections | ⚪ **Deferred** | Background processing for IBAS uploads. CSV and XLSX upload is available, and Phase 7 provides the **Daily collections** Excel report. [Collections cutover checks](COLLECTIONS-CUTOVER.md) · [Report definitions](../../apps/api/src/reports/definitions.ts) |
| Reporting | ⚪ **Deferred** | Combined legacy workbook, liquidation and sales-agent attendance, which wait for the owner's [column specification](LEGACY-REPORT-SPECS.md), and tenant-specific forecasts. [Reporting cutover checks](REPORTING-CUTOVER.md) |
