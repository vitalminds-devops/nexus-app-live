# 0013: VeriFi module

**Status:** ACCEPTED (2026-12-14). Open: Q0013-2, Q0013-3 (proposal below)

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
5. **Dispatch status.** Set through Nexus's own job-order status rules (`job-orders/transitions.ts`). VeriFi's checks (remarks required except FOC Installed / Resolved, time rules, refused before the job is started) apply only where Nexus doesn't already enforce them. FOC Installed writes the NAP code, port and serials to the job order's fields.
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

- **Q0013-2: editing a SAR field clears both signatures.** `JobOrderSar` resets the engineer and customer signatures on every field change. This stays as it is (it is not changed by M12A) until you decide whether a signature must be redrawn after any edit.
- **Q0013-3: staying signed in without signal.** Decided before M12. Nothing is implemented until then.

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
