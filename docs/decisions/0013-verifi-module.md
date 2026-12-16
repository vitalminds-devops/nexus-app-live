# 0013: VeriFi module

**Status:** ACCEPTED (2026-12-14). Open: Q0013-4

## Context

VeriFi, the standalone installation photo verification app, is retired. It is rebuilt inside Nexus as a `VerifiModule` (API) and a `/verifi` area (web), following `docs/verifi/verifi-rebuild.md`. That guide assumes a CRM that syncs job orders from Inventory and writes back to it. Nexus is different. Milestone M0 surveyed it:

- Nexus is the system of record (0001). There is no Inventory sync and no write-back.
- Technicians are `User` rows with role `TECHNICIAN`. Crews and per-dispatch members are `Crew`, `JobOrderDispatch` and `JobOrderDispatchMember` (0011).
- `JobOrder` has no latitude/longitude and Nexus has no PMS/NAP data.
- Nexus already has a SAR: `ServiceAcceptanceReport` with revisions, `SarService`, the pdfkit PDF, the signature pad and the materials editor.
- Nexus has no notifications, no queue and no realtime channel. Background work is a DB-polled worker (`ReportsWorker`).

## Decision

1. **Scope.** VeriFi is in scope. It is built one milestone at a time from the guide, adjusted by this record.
2. **Site distance.** No coordinates are added. The site check stays and skips job orders without coordinates. GPS is still recorded and shown on each photo.
3. **NAP.** No PMS validation and no `NapPort`. The technician types the NAP code and port. `napPortId` is optional. Revisit when Nexus has NAP data.
4. **SAR.** Reuse the Nexus SAR (form, revisions, PDF, signature pad). VeriFi only needs "SAR completed and signed" as a submit condition, and a link from the job to the Nexus SAR. This replaces the SAR rebuild in M9 and M14. Completion is online only for now (see Q0013-1 below).
5. **Dispatch status.** Superseded by §15 (2026-12-15): Dispatch keeps setting outcomes in Nexus, and VeriFi only shows them.
6. **Background work and updates.**
   - Verification runs on a polling worker like `ReportsWorker`: concurrency 3, picks up `PENDING` photos, so a restart recovers by itself. No `QueuePort`.
   - Live updates are client polling: the job page refreshes every 10–15 s while photos are pending, and lists refresh on focus. No event-stream endpoint and no `LivePort`.
   - No notifications and no `NotificationsPort`.
7. **Permissions.** A `VERIFI` module is added to the shared role × module matrix (`packages/shared/src/permissions.ts`), following its convention, and so is narrowable per tenant through `RoleModuleRestriction`.
   - VeriFi admin: `SUPER_ADMIN`, `ADMIN`, `DISPATCH`.
   - VeriFi technician: `TECHNICIAN`, with `own` scope (job orders they lead or are a member of; a driver alone doesn't count). `technicianId` is the user's id.
   - Matrix cell: `SUPER_ADMIN`, `ADMIN`, `DISPATCH` = `RA` (read, and approve = send a photo back); `TECHNICIAN` = `R:own C:own U:own`.
   - VeriFi handlers use Nexus's `@Permission('VERIFI', …)` instead of the guide's `@VerifiRoles`, so the per-tenant restriction applies too. `VerifiAuthGuard` then resolves the `VerifiUser`.
8. **Tenancy (added 2026-12-14).** The guide assumed one tenant; Nexus has many.
   - `VerifiUser` carries `tenantId` (null only for a Super Administrator, who works across tenants).
   - Every VeriFi query is scoped through `verifi_jobs.tenant_id`. Child tables without a tenant column (requirements, verification runs) are never looked up by id alone. Photos, decisions and SAR ids are resolved to their job inside the caller's tenant.
   - `VerifiJobAccessService` answers 404 "Job not found." to another tenant's job, photo or SAR id, the same as an unknown id or another team's job, so ids don't leak.
   - Tests cover cross-tenant access on job, photo and SAR ids (`apps/api/test/verifi-access.e2e-spec.ts`).
9. **File enums for photos (approved 2026-12-14, built in M6).** VeriFi values are added to the existing `FileKind` and `FileOwnerType` enums. PostgreSQL can add an enum value but can't drop one, so M6's `down.sql` handles them explicitly. It first refuses (raises an error) if any `files` row still uses a VeriFi value. Otherwise it rebuilds each type: it renames the type, creates it again without the VeriFi values, moves the `files` columns to the new type with a text cast, and drops the renamed type.

10. **Old dispatch statuses on Nexus (M4).** Inventory kept a status on every dispatch row and a description on the job order. Nexus keeps the job order's `status` and `type`, and each dispatch attempt's outcome in `job_order_dispatches.status_at_end`, which is null while the attempt is open.

    | Old (Inventory) | Nexus |
    |---|---|
    | `jo_description` `Activation` / `Repair` | `type` `ACTIVATION` / `REPAIR`. VeriFi still verifies only these two. 0002 maps `For Activation` to `ACTIVATION` too. |
    | Dispatch `Dispatched` | An open attempt (`status_at_end` null) of a `DISPATCHED` job order |
    | Dispatch `FOC Installed`, `Activated`, `Resolved` | `status_at_end` `FOC_INSTALLED`, `ACTIVATED`, `RESOLVED` |
    | `Cancelled`, `Full Nap`, `Overspan`, `Rescheduled`, `Pending` | `CANCELLED`, `FULL_NAP`, `OVERSPAN`, `RESCHEDULED`, `PENDING` |
    | `sarReadyStatuses` | `FOC_INSTALLED`, `ACTIVATED`, `RESOLVED` |
    | `completedStatus` | `ACTIVATION` → `FOC_INSTALLED`, otherwise `RESOLVED` |
    | `dispatchStatusOptions` | `ACTIVATION`: `CANCELLED`, `FULL_NAP`, `OVERSPAN`, `RESCHEDULED`, `PENDING`, `FOC_INSTALLED`. `REPAIR`: `CANCELLED`, `RESCHEDULED`, `PENDING`, `RESOLVED`. These are VeriFi's choices; Nexus's own transitions (M8) still decide what is allowed. |
    | VeriFi job `installation_type` (was `jo_description`) | The job order's `type` when opened (`ACTIVATION` / `REPAIR`) |

    - **Dropped as unreachable:** the old list left out "an Activated dispatch of a For Activation job with a FOC Installed dispatch on another date". The same query only took `jo_description` exactly `Activation` or `Repair`, so that rule never matched. In Nexus, activating after FOC Installed (`FOC_INSTALLED` → `ACTIVATED`) creates no new dispatch row, so there is nothing to leave out either.
    - **Order:** the old list ordered by Inventory's board sequence (`sequence_dispatchedJO`, `sequence_forTomorrowJO`), then dispatch date and id. Nexus has one board order per dispatch day: municipality group, then sequence (both nulls last), then dispatch time. VeriFi uses that, then id. Nexus has no separate "for tomorrow" sequence: tomorrow's dispatches have tomorrow's date and their own board order.
    - **Day:** "today" is the tenant's business day in its timezone (Nexus's `businessDay`), not fixed Asia/Manila. A Super Administrator has no tenant, so their default day is UTC; they can pass `?date`.
    - **Opening:** an assigned technician opening a job order of another type (e.g. `VISIT`) gets 404 "Job not found.", as for an unknown job.
    - **Audit:** Nexus namespaces actions, so `INVENTORY_JOB_LINKED` is written as `verifi.INVENTORY_JOB_LINKED` (entity `verifi_job`).

11. **Jobs API (M5).** Where the guide is silent, M5 does this:
    - **Revision:** writes to a job (`PUT …/scenarios`, `PUT …/activation`) carry the `revision` the client last read. A mismatch is 409 "Job changed. Reload and retry." Site-condition changes run in a serializable transaction, and a serialization failure is 409 "The job changed during this action. Reload and retry."
    - **Start** (`POST …/start`) moves `ASSIGNED` to `IN_PROGRESS`. A job already started or approved is returned unchanged.
    - **Validation list** (`GET verifi/jobs`) shows started jobs (not `ASSIGNED`), 15 per page, newest change first. Filters: `status` (`IN_PROGRESS`, which includes `RETAKE_REQUIRED`, or `APPROVED`), `serviceType` (`ACTIVATION` / `REPAIR`) and `q` (JO number, customer name or address). The guide's `view` parameter is covered by `status`.
    - **Re-verification:** a changed "stencil unreadable" condition, or changed installation details, sets the affected active photos (not the ones an admin sent back) back to `PENDING`. The M7 polling worker checks them; until then they stay pending.
    - **New messages** (the guide has none for these): "Start the job before changing it." (409) and "Only Activation job orders have installation details." (400).
    - **Required download speed** needs the plan's speed. Nexus plans have no speed field, so it comes with M7 (§12).
12. **Plan download speed (decided 2026-12-14, built in M7).** Instead of the old app's name-to-speed table (Appendix A9), Nexus plans get a nullable download-speed field (`plans.download_mbps`, Mbps). It is editable where plans are managed (Settings → Reference data), and VeriFi reads it through `JobOrdersPort`. A plan without a speed keeps the old "plan speed not recorded" result for the speed test. The plans screen is shared with other modules, so M7 asks the owner before changing it.

13. **Photos and files (M6).**
    - **Storage:** photos and thumbnails are Nexus `files` rows (kinds `VERIFI_PHOTO`, `VERIFI_PHOTO_THUMBNAIL`, owner `VERIFI_JOB` = the VeriFi job), written through `FilesService.storeBytes` inside the upload's serializable transaction. A failed transaction deletes the stored bytes (`discardUnpublished`). Downloads go through `FilesService.download`: no storage key or URL leaves the API.
    - **Image checks** use `sharp` 0.35.6 (owner-approved): the real format must match the declared type (JPEG, PNG, WebP), a single frame, 40 MP at most. The thumbnail is 640 px WebP q80, upright, without metadata. The 320×240 minimum applies in either orientation, so portrait photos pass.
    - **SHA-256** is compared before anything is stored, so a changed photo (422) leaves nothing behind.
    - **Upload size:** multer's cap is the 30 MB ceiling of `VERIFI_MAX_UPLOAD_MB`; the service enforces the configured value.
    - **Guideline images** are served by exact file name from `apps/api/resources/verifi/guidelines` to signed-in VeriFi users only. The API Docker image copies `resources/` next to `dist/`.
    - **New messages:** "The photo must be at least 320×240 pixels.", "The photo is larger than N MB.", "Replace an active photo of this category.", "This photo was removed after the retention period." (410) and "Guideline image not found.". A wrong type reuses the old app's "Choose a JPG, PNG or WebP image."
    - **Rollback:** `20261214160000_verifi_file_kinds/down.sql` refuses while any file uses a VeriFi value, then rebuilds `FileKind` (including `plans.required_kyc_kinds`) and `FileOwnerType` without them (§9).

14. **Verification (M7).**
    - **Copied code:** Appendix A3–A6 (`domain/`) and A11–A15 (`integrations/`) are copied verbatim; only import paths changed. A test checks the prompt files against the guide, and the prompt hash is pinned for `evidence-v35`.
    - **What the imports point to:** `env` reads the `VERIFI_*` settings through `verifi.config.ts`; `log` is Nest's logger; `recordAiUsage` writes `verifi_ai_usage` for the tenant whose photo is being checked; A9's `requiredDownloadMbps` is the plan's own download speed (§12).
    - **Claude:** `@anthropic-ai/sdk` 1.14.0 (owner-approved; the newest release at least two weeks old). Model `VERIFI_ANTHROPIC_MODEL` (default `claude-haiku-5-5`), effort `medium`, 8000 max tokens, structured output, 90 s timeout, 1 retry, as in A11/A12.
    - **Worker:** polls every 2 s and checks up to 3 photos at once per API instance. With AI off it never polls.
    - **Several API instances (owner, 2026-12-15: production runs N instances):** photos are claimed in the database, so each is checked once.
      - A claim takes due `PENDING` photos with `FOR UPDATE SKIP LOCKED` and holds each for a 15-minute lease (`verifi_photos.next_check_at`, migration `20261215090000_verifi_photo_claims` with `down.sql`).
      - A verdict clears the lease. A failed check leaves the photo `PENDING`, counts the attempt (`check_attempts`) and makes it due again after 30 s, doubling up to 30 min.
      - A photo held by an instance that stopped is claimed again when its lease ends, so a restart needs no recovery step.
      - Setting a photo back to `PENDING` (site conditions, installation details, re-check, changed job order) clears its lease.
    - **Job orders changed after a check (Q0013-5, owner, 2026-12-15).** Each worker cycle compares the job order's current values (read through `JobOrdersPort`, no change to the job-orders module) with the `expected` values of each active photo's latest run. The modem serial is compared for `MODEM_SERIAL`, the NAP code and port for `NAP_STENCIL`. On any difference the photo goes back to `PENDING` and is checked again. Photos an admin sent back, jobs not `IN_PROGRESS` / `RETAKE_REQUIRED`, and jobs with saved installation details (which win, and re-check on their own) are left out.
    - **Saving a verdict** is serializable, as in A10, and retries up to 5 times on a serialization failure: three checks finishing together can abort each other.
    - **Fixed in M7:** Prisma 7's pg adapter reports a conflict found at COMMIT as a bare `TransactionWriteConflict` error, not `P2034`. The serializable helper now recognizes both. Before the fix, an M5 site-condition change or an M6 upload losing such a conflict answered 500 instead of the intended 409.
    - **Re-check** (`POST verifi/photos/:id/verify`, technicians and admins) sets the photo back to `PENDING` and audits `PHOTO_VERIFICATION_REQUESTED`. Refused for a photo an admin sent back (guide message), a replaced photo ("This photo was replaced by a newer one.") and a job not in progress ("Start the job before changing it.").
    - **Not carried over:** saving failed photos as eval cases (`EVAL_CAPTURE_ENABLED`), as the guide says.
    - **Plan speed** (§12) is built: `plans.download_mbps` with a rollback script, editable in Settings → Reference data. The form gained two per-field options (`min`, `clearable`), set only on that field (owner-approved).

15. **Dispatch status: Dispatch keeps outcomes (owner, 2026-12-15; M8).**
    - **Why:** in Nexus only Dispatch (and Administrators) may move a `DISPATCHED` job order to an outcome (0002). FOC Installed also needs the plan and a quality evaluation, and Resolved needs the account number, which are dispatcher judgements. The old app let technicians set the status; Nexus doesn't, and the owner chose not to change 0002.
    - **What VeriFi does:** VeriFi never sets a dispatch status. Technicians finish the evidence and the SAR in VeriFi; Dispatch records FOC Installed / Resolved (and every other outcome) in Nexus as today.
    - **Read-only status:** `GET verifi/job-orders/:id/status` (technicians on their own dispatches, admins in their tenant) shows:
      - the job order's Nexus status, completion time and remarks, and its latest dispatch;
      - the expected outcome (`FOC_INSTALLED` for an Activation, `RESOLVED` otherwise), whether the job order is completed, and whether its SAR can be filled;
      - the VeriFi job with the installation details the technician saved, for Dispatch to apply.
    - **Dropped from the guide:** `POST verifi/job-orders/:id/status`, the write-back, VeriFi's own status checks (remarks, team times, "refused before the job is started"), and FOC Installed writing the NAP, port and serials. Nexus requires those values when Dispatch moves the job order to Activated. The shared `dispatchStatusOptions` stays in `@nexus/verifi-shared` unused.

16. **SAR integration (M9, online only).**
    - **Reading the Nexus SAR:** `SarRecordsPort` reads the job order's latest submitted revision. In Nexus a SAR exists only once a technician submits it, and every submit passes Nexus's completion rules and needs both signatures. So VeriFi's states are `MISSING` (none submitted), `COMPLETED` (latest revision with both signature files on record) and `UNSIGNED` (a signature file was later removed).
    - **Job page:** `GET verifi/jobs/:id` returns `sar`: its state, id, number, revision, submit time, who signed, and the Nexus paths for the form (`/job-orders/:id/sar`) and the PDF (`/job-orders/:id/sar/pdf`). The PDF path is set only once a SAR exists. VeriFi never renders a PDF.
    - **Submit:** M10's submit uses `SarService.submitBlocker`, which needs a `COMPLETED` Nexus SAR ("Complete and sign the digital SAR before submission."). It replaces the guide's `sarCompletedAt` check.
    - **No VeriFi SAR:** no tables (M2 created none; a test checks), no schema, no endpoints and no PDF code. The guide's A2 schema was never copied (M1).
    - **Nexus rule to know for M12A and M14:** a technician can open and submit the Nexus SAR only on the dispatch day, in the tenant's timezone. Dispatch and admins can read it any time.

17. **Submit and admin retake request (M10).**
    - **Submit** (`POST verifi/jobs/:id/submit`, technicians) runs in a serializable transaction. The pure rule is `domain/submit.ts`; each blocker has its own message:
      - the job must be `IN_PROGRESS` / `RETAKE_REQUIRED`;
      - the Nexus SAR must be `COMPLETED`;
      - every required step needs enough active photos, none `PENDING` and none sent back by an admin.
      A photo that failed its AI check does not block. On success the job is `APPROVED` with `approvedAt`, the revision is bumped (a mismatch is 409 "Evidence changed. Refresh and submit again."), and `verifi.JOB_SUBMITTED` is audited with the SAR revision it relied on.
    - **SAR messages:** a missing SAR gives the guide's "Complete and sign the digital SAR before submission."; a SAR that lost a signature gives "The SAR is missing a signature. Correct the SAR and have both parties sign it again before submission." (new, owner-requested).
    - **Retake request** (`POST verifi/photos/:id/request-retake`, VeriFi admins: `SUPER_ADMIN`, `ADMIN`, `DISPATCH` via `@Permission('VERIFI', 'A')`), body `{ reason }` (5–500 characters), serializable:
      - the photo goes to `RETAKE_REQUIRED` with a review decision;
      - the job goes to `RETAKE_REQUIRED`, no longer approved, revision bumped;
      - `verifi.PHOTO_RETAKE_REQUESTED` is audited with the category, previous status and reason.
      The AI never overwrites the photo (M7), and its retake isn't counted against the limit (M6).
    - **New refusal messages:** "This photo was replaced by a newer one.", "This photo was already sent back.", "This job has no evidence to review yet.".
    - **No notifications (§6):** the technician sees the reason on the job page (the photo's latest decision and the job's decisions). Nothing runs after commit, because there are no notifications and clients poll.

18. **Live updates: M11 merged into M12 (owner, 2026-12-15).** Client polling through the data library's refetch interval: the job page every 10–15 s while photos are pending, lists on focus. The backend only had to expose change markers:
    - the job page: `revision` and `updatedAt` on the job, and `updatedAt` on each photo (a verdict changes the photo, not the job revision, per A10);
    - the Validation list: `revision` and `updatedAt`;
    - the dispatch list: `revision` and `updatedAt` on each row's VeriFi job.
19. **Area shell and shared client code (M12, 2026-12-15).** The owner chose these:
    - **Libraries:** `idb` for IndexedDB instead of Dexie, Vitest and `fake-indexeddb` in `apps/web` for the phone-code unit tests, and a hand-written service worker instead of a PWA library.
    - **Nexus changes:** a VeriFi sidebar entry (module `VERIFI`, under Operations and for technicians under Field); `api()` takes an optional `{ signal, onResponse }`; a sign-out writes its time to `localStorage` (`nexus-signed-out-at`).
    - **Browser tests:** `playwright.config.ts` reads `apps/api/.env` only when `TEST_DATABASE_URL` and `JWT_SECRET` aren't already set.

    How it works:
    - **Gate** (client side, because the session lives in the browser):
      - VeriFi admins (`VERIFI` A) and technicians (`VERIFI` R, own scope) get in; anyone else goes to `/`, Nexus's landing page.
      - A password change pending goes to `/change-password`.
      - The admin area's own gate comes with M15.
    - **Offline sign-in (Q0013-3, option A):**
      - `refreshSessionOutcome()` tells `refused` (401/403) apart from `unavailable` (no signal, timeout, 5xx). The session's signed-out state carries `offline`, and `restore()` retries the refresh cookie.
      - The area saves the profile (user id, name, VeriFi role, tenant, cookie expiry = last online start + 14 days) under `userId:tenantId`. No token is stored.
      - Offline, the area opens with that profile when it hasn't expired and was saved after the browser's last sign-out. It retries the refresh when signal returns.
      - **Unsent photos are kept, never lost silently (owner, 2026-12-15).** Each queued photo is stored under its owner's `userId:tenantId`. Only that user sees, sends or deletes it.
      - A refusal, a sign-out or another user signing in forgets the saved profile and cached jobs, never photos. Another user's photos stay hidden and unsent until their owner signs in again; the new user gets no prompt.
      - VeriFi's sign-out needs a connection. With unsent photos it shows their count and offers "Sync now" (the default) and Cancel. "Delete N unsent photos and sign out" is a separate destructive button.
      - A sign-out from a Nexus page can't reach VeriFi's storage (Nexus may not import VeriFi). The photos simply stay under their owner.
    - **Service worker:** `/verifi-sw.js` with scope `/verifi`, not the guide's `/verifi/verifi-sw.js` with scope `/verifi/`. The start page `/verifi` is outside a `/verifi/` scope, and a worker can't claim a scope above its own folder. No Nexus route starts with `/verifi`, so it still controls VeriFi pages only.
      - It caches `/verifi` pages network-first, and `/_next/static` cache-first.
      - It never stores API responses or photos: they are on the API's origin, or aren't page loads or build files.
      - Pages hand it the files they loaded before it took over.
      - It is registered only in production builds.
    - **Manifest:** `/verifi/manifest.webmanifest`, scope `/verifi`.
    - **Shared client code:**
      - `api-client`: base `/verifi`, timeouts 20 s / 180 s, no answer = status 0, server clock from the Date header.
      - `offline/`: profile, photo queue that keeps photos on 401 and network errors, sync on start, reconnect and every minute.
      - `live/`: polling intervals (§ 18).
      - `device/`: A18–A20 copied, with frame quality's pixel maths split out for tests.
      - i18n: the old app's `en`/`tl` strings plus a `shell` group; the Tagalog of the new strings needs a native speaker's review.
    - **Not yet:**
      - The API doesn't expose `Date` to the web's origin (CORS), so the clock offset works only same-origin until it does. This is a Nexus API change to ask for before M13's capture.
      - `/login` ignores a return address, so after signing in a technician opens VeriFi from the sidebar.
      - The Team map (optional) and Admin tabs come with M15.
20. **Offline Nexus SAR (M12A, 2026-12-15).** Q0013-1 option (b), for every technician on the Today page. The owner chose:
    - **A second worker for `/today`.** One script, `/offline-sw.js`, registered with scope `/verifi` (M12) and `/today`; it derives its page and cache (`shell-verifi-v1`, `shell-today-v1`) from its scope. No other Nexus page is controlled.
    - **The code lives in Nexus:** `src/lib/offline/` (store `nexus-offline`). VeriFi uses it (the allowed direction) and keeps its photo store.
    - **Option A extended to Nexus's shell, technicians on `/today` only.** Same conditions as Q0013-3 (id, names, role, tenant with its timezone, cookie expiry; no token; 14 days; only 401/403 signs out). The session gains an `offline` state carrying that profile. Offline, only `/today` renders; any other page goes to `/login`.

    How it works:
    - **What the phone keeps (technicians only):** today's list, each job order opened and its SAR (`offlineRead`: online it reads and saves; without an answer it uses the saved copy; a real API error is never hidden).
    - **Drafts:** saved 500 ms after each change and at once when the form closes, so closing the sheet or reloading loses nothing. Cancel deletes the draft. A draft for an older revision is ignored. Editing still clears both signatures (Q0013-2, unchanged).
    - **Submitting without signal:** the signed SAR is queued with its draft. It is sent on start, when signal returns and every minute. A sent SAR leaves the phone with its draft.
    - **Refusals keep the draft and say what to do (nothing lost silently):**
      - 404, which Nexus answers a technician after the dispatch day or once reassigned (the same-day rule is unchanged): "can no longer be sent from your account … Contact Dispatch.";
      - 409 (changed meanwhile): open the draft, check it and sign again;
      - other 4xx: the server's reason.
      A refused SAR isn't retried; the technician can delete it.
    - **Sign-out (Nexus's own):** with signed SARs waiting, it shows their count and offers "Sync now" (the default) and Cancel; "Delete N unsent SARs and sign out" is a separate destructive button. Sign-out forgets the profile, saved reads and plain drafts. A waiting or refused SAR and its draft stay for their owner, hidden from anyone else who signs in.
    - **TanStack Query:** the offline reads use `networkMode: "offlineFirst"` and the save `"always"`, so they run when the browser reports no network.
    - **Tests:** unit (`lib/offline`, 11) and browser (`offline-sar.spec.ts`, 5). The dispatch-day refusal is simulated with a routed 404, because a browser test can't move the server's clock. The existing SAR browser tests now clear the phone's drafts first, since a form left open keeps its draft.
21. **Technician screens (M13, 2026-12-16).**
    - **Home** lists today's dispatches. **Jobs** lists any day's. Each card opens its VeriFi job, creating it on first open (that needs signal).
    - **The job page** (`/verifi/jobs/[id]`) has:
      - the dispatch status, read-only (§ 15);
      - Activation installation details (format-checked with the shared schema);
      - site conditions;
      - the photo steps, required first and optional last, each photo showing its verdict, problems, "How to fix" tip and any admin reason, with Retake and Check again;
      - the SAR state (its screen is M14);
      - Submit, with the server's blocking message.
      It polls every 12 s while a photo is pending (§ 18).
    - **Capture** (`/verifi/jobs/[id]/capture/[category]`) is guide 9.4:
      - live camera only, with Flip;
      - location required: refused means the shutter stays off; a fix older than 2 min is refreshed; with no fix in 10 s the photo is taken without one;
      - a live sharpness, dark and washed-out hint (A19);
      - the stamp, frame marker, server time and SHA-256;
      - saved on the phone before upload, then sent.
      It goes back in history afterwards, so it works offline.
    - **Offline:** dispatch lists, jobs and dispatch status are kept on the phone (VeriFi's `jobs` store, forgotten with the user). The worker also keeps VeriFi pages' server-component payloads by path; they hold no user data. So a job opened once reopens without signal.
    - **Deferred (owner):** serial scanning (barcode library) goes to M15; technicians type the serial.
    - **Other changes:**
      - Upload checks no longer run in parallel inside their transaction: pg warned, and pg 9 refuses.
      - The browser-test API runs with `VERIFI_AI_ENABLED=false`; verdicts in tests are written to the test database.
22. **SAR, Validation, Profile (M14, 2026-12-16).**
    - **SAR** (`/verifi/jobs/[id]/sar`): Nexus's own `JobOrderSar` with M12A's drafts and queued saves. A notice above the form says the SAR must be submitted on the dispatch day, and after that only Dispatch can help. The job page links to it and shows its state.
    - **Fix found in testing:** VeriFi now also sends Nexus's queued SAR saves (`useSarSync` in the VeriFi shell). VeriFi's sign-out counts photos and signed SARs together, syncs both with "Sync now", and deletes both only on the explicit delete.
    - **Validation** (`/verifi/validation`) and **History** (`/verifi/history`, approved): started jobs with search, status and service-type filters, and paging, kept on the phone per filter.
    - **Profile** (`/verifi/profile`): the phone's photo queue (Sync pending photos, Retry now for one photo, Discard after confirming) and the app language (English / Tagalog). Account settings stay Nexus's.
23. **Admin screens and the management API (M15, 2026-12-16).**
    - **API** (`ManagementController`, section 7):
      - `GET verifi/requirements` and `GET verifi/dashboard`: both roles. The dashboard counts today's dispatches, SARs not yet completed, and photos to retake (the technician's own; an admin's is tenant-wide).
      - Admins only (`VERIFI` A):
        - `GET verifi/review?status=PASSED|PENDING|RETAKE&page`: active photos from the last 7 days, newest first.
        - `GET verifi/reports?days=7|30`: per technician, jobs submitted, photos, first-try pass rate, own retakes (admin-requested ones excluded) and admin send-backs, plus the steps retaken most. The counting is the pure `domain/reports.ts`.
        - `GET verifi/admin/overview`: job progress (not started, taking photos, SAR signed, with retakes, completed), photos per day for 14 days in the tenant's timezone, all-time totals, and the AI's state, pass rate and token use this month.
      - All read-only and tenant-scoped.
    - **Screens:** `/verifi/admin` (Overview), `/verifi/admin/review` and `/verifi/admin/reports`, with an Admin tab for VeriFi admins only.
      - Review sends a photo back with a 5–500 character reason (section 6.7); the technician sees it on the job page.
      - Reports downloads its table as CSV (RFC 4180 quoting).
      - Users, settings and the audit log stay Nexus's own screens.
    - **Deferred by the owner (not built):**
      - **The retention job** waits for a company-approved retention period.
      - **The Team map** needs coordinates Nexus doesn't have (§ 2).
      - **Vira** is optional and costs Claude usage.
    - **Serial scan** (owner): a separate commit after the admin screens pass their gates (§ 24).
    - **Follow-ups before merge (owner, 2026-12-16):**
      - `GET verifi/jobs` also returns `counts { all, inProgress, approved }` for the same search and filters, ignoring only the status tab; Validation shows them on its tabs.
      - Home shows "Today at a glance" (today's jobs, SARs to sign, retakes, photos to upload) in one four-column card.
      - The M13–M15 screen text is in the `en`/`tl` files (group `screens`).
      - The overview and dashboard read all open jobs' SARs in one query (`SarRecordsPort.findMany`) instead of one per job.
    - **Review fixes (2026-12-16), each merged forward from its milestone with a test that fails without it:**
      - M7: a verdict is saved only if the photo's `updatedAt` is unchanged since its check began. Edited installation details, a re-check, drift, a replacement or a send-back all move it, so an outdated verdict is dropped and the photo stays PENDING.
      - M10: submit reads the Nexus SAR inside its serializable transaction (`SarRecordsPort.findLocked`). It share-locks the job order row, which Nexus's SAR save locks FOR UPDATE, and the latest revision's signature files. A change since the transaction began is a 409; a later one waits.
      - M12A: each area's offline worker deletes only its own older caches, not the other area's.
      - M15: Reports count a send-back in the window even when the photo was taken before it.
24. **Serial scan (M15, owner 2026-12-16).** A Scan button next to the modem and bundle box serials on the installation details.
    - **Reader:** the browser's own `BarcodeDetector` where it reads these formats (Chrome on Android). Otherwise the `barcode-detector` ponyfill over `zxing-wasm` (iPhones, desktops).
    - **The WASM** (`/verifi/zxing/zxing_reader.wasm`, about 1 MB):
      - Nexus serves it from `public/`, never from a CDN.
      - It loads only when a scanner opens.
      - The `/verifi` offline worker precaches it and refreshes it network-first.
      - A unit test checks the committed file against the installed library's SHA-256, so it is updated with the library.
    - **Typing stays available.** Scanned and typed serials are normalised the same way (uppercase letters and digits only) before saving.
    - **New web dependencies (owner-approved):** `barcode-detector` 3.2.6, `zxing-wasm` 3.1.9.
    - **Browser test:** the scanner opens and loads its reader from Nexus, and typed serials save normalised. The fake test camera can't show a barcode, so decoding itself isn't exercised in browser tests.

## Consequences

- Ports kept: `CurrentUserPort`, `JobOrdersPort`, `SarRecordsPort` (narrowed in M9 to the SAR link and "completed and signed"), `FilesPort`, `AuditPort`, `VisionPort`.
- M5 has no NAP search. M11 becomes client polling. M10 has no notifications.
- Every VeriFi query is tenant-scoped like the rest of Nexus.

## SAR offline (Q0013-1, answered 2026-12-14)

Online-only SAR completion now, offline later:

- **M9 / M14.** VeriFi reuses the Nexus SAR component (`JobOrderSar`), not the Today page, inside `/verifi/jobs/[id]/sar`. "SAR completed and signed" is the submit condition. There is no separate VeriFi SAR.
- **Offline Nexus SAR** is a new milestone after M12 (tracked as M12A): device drafts, a cached open and a queued save, reusing M12's IndexedDB and service-worker pieces. It serves technicians who don't use VeriFi too.
- **Sign-in token offline is a blocker** for VeriFi offline (guide section 4.3): reloading without signal must not sign the technician out. Today the access token lives only in memory. M3 proposes options (Q0013-3) and the decision is recorded here before M12.

## Questions for you

- **Q0013-2: editing a SAR field clears both signatures. Answered 2026-12-15: keep Nexus's rule.** A signature must be redrawn after any edit. The Nexus SAR is not changed, by M12A or otherwise.
- **Q0013-5: re-verify photos when the job order changes elsewhere in Nexus. Answered 2026-12-15: yes, automatically, without changing the job-orders module (§14).**
- **Q0013-4: which job types need photo verification, and with which steps.** Nexus has job types the old app never verified (`RELOCATION`, `SITE_TRANSFER`, `REWIRING`, `VISIT`, `IPTV`, `MODEM_PULL_OUT`, `OSP`). VeriFi verifies only `ACTIVATION` and `REPAIR`, as the old app did (owner, 2026-12-14). Adding another type needs an operations decision on its steps first.
- **Q0013-3: staying signed in without signal. Answered 2026-12-14: option A, built in M12.** Conditions:
  - The phone stores only the user's id, name, VeriFi role, tenant and the refresh cookie's expiry, keyed by user + tenant. No token is stored.
  - The cached profile stops working at that expiry (14 days). After that the technician signs in again.
  - Only a real 401 or 403 from the server signs out. No signal or a network error keeps the profile.
  - Signing out or switching user clears the cached profile, cached jobs and SAR drafts, after warning about unsent photos.
  - The server still checks every request. The cached profile never grants access.

  The options as proposed are kept below for the record.

  **Today (0005).** The access token lasts 15 minutes and lives only in memory. The refresh cookie (`nx_rt`) lasts 14 days. It is httpOnly and SameSite=strict, its path is `/auth`, it rotates on every use, and reusing an old one revokes the whole family. On page load the web app calls `/auth/refresh`, and any failure, including no signal, sets the session to anonymous and sends the user to `/login`. So a reload in the field signs the technician out, even though the cookie is still valid.

  Offline, no API call can succeed anyway, so the technician needs an identity on the phone, not a token. The token only matters again when signal returns, and the cookie covers that.

  **Option A: a cached profile, no stored token (recommended).** At sign-in the VeriFi area saves the user's profile (id, name, VeriFi role, tenant) in IndexedDB, next to the job snapshots and queued photos (M12). If a refresh fails because of the network, the area opens with that profile in an "offline" state. A 401 or 403 from the server still signs out. On reconnect it calls `/auth/refresh` with the cookie, then syncs. Only Nexus's existing `refreshSession` and session state need to tell "no network" apart from "refused".
  - Security: no bearer credential is ever stored at rest, and the server stays the only authority (every upload is checked online). An XSS bug can't steal a long-lived token from storage.
  - Trade-off: a deactivated technician can still view the jobs already cached on that phone until it reconnects; they can't send anything. Anyone holding the unlocked phone sees the cached jobs, as with any offline app. Sign-out must clear the cache, after warning about unsent photos (guide 9.6).
  - Limit: a technician offline for more than 14 days must sign in again.

  **Option B: store the access token on the device.** Keep the token in IndexedDB or localStorage, possibly with a longer lifetime, so a reload can call the API directly once signal returns.
  - Security: a bearer token at rest can be stolen by any XSS bug or by anyone who copies the browser profile, and it stays valid until it expires (revocation only bites on refresh). A longer lifetime widens that window. This goes against 0005's in-memory design.
  - Benefit over A: none for offline use. The refresh cookie already re-authenticates on reconnect.

  **Option C: a longer or device-bound grant for field users.** For example, a 30-day refresh lifetime for `TECHNICIAN`, or a separate device credential scoped to VeriFi uploads.
  - Security: a lost or stolen phone stays usable for longer. A device credential needs new issuance, listing and revocation, so it means a change to 0005 and new server code.
  - Benefit: covers technicians who are offline for more than 14 days. It can be added on top of A later if that turns out to happen.

## Q0013-1 as asked (kept for the record)

- **Q0013-1: the Nexus SAR is not usable offline.** It works on a phone: it opens from Today in a full-width sheet, fields stack in one column below 640 px, and the signature pad takes touch input (`touch-none`, pointer capture). The existing browser test signs a SAR at 375×800. Offline it fails:
  - The form state lives only in React state. Closing the sheet or reloading loses it. There are no drafts.
  - Opening the SAR needs a network `GET`. Nothing is cached on the device.
  - Saving offline fails with an error and nothing is queued for later.
  - Any field change clears both signatures.
  - The access token lives in memory, so a reload without signal signs the technician out until the refresh cookie can reach the API.
  - There is no service worker, so `/today` itself doesn't load without signal.

  Options were: (a) accept online-only SAR completion; (b) add offline drafts and a queued submit to the Nexus SAR, which also serves non-VeriFi technicians; (c) keep the guide's VeriFi SAR. Answer: (a) now, (b) later as M12A.
