# 0013: VeriFi module

**Status:** ACCEPTED (2026-12-14). Open: Q0013-2, Q0013-3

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
- **Q0013-3: staying signed in without signal.** Options proposed in M3, decided before M12.

## Q0013-1 as asked (kept for the record)

- **Q0013-1: the Nexus SAR is not usable offline.** It works on a phone: it opens from Today in a full-width sheet, fields stack in one column below 640 px, and the signature pad takes touch input (`touch-none`, pointer capture). The existing browser test signs a SAR at 375×800. Offline it fails:
  - The form state lives only in React state. Closing the sheet or reloading loses it. There are no drafts.
  - Opening the SAR needs a network `GET`. Nothing is cached on the device.
  - Saving offline fails with an error and nothing is queued for later.
  - Any field change clears both signatures.
  - The access token lives in memory, so a reload without signal signs the technician out until the refresh cookie can reach the API.
  - There is no service worker, so `/today` itself doesn't load without signal.

  Options were: (a) accept online-only SAR completion; (b) add offline drafts and a queued submit to the Nexus SAR, which also serves non-VeriFi technicians; (c) keep the guide's VeriFi SAR. Answer: (a) now, (b) later as M12A.
