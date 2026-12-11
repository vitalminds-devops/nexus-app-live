# Cutover A service acceptance report

Approved in conversation on 2027-02-09.

## Intent and source

An assigned technician can finish the Service Acceptance Report (SAR) from the job order in Today, collect both signatures while the customer is present, and give authorized staff a stable PDF. Dispatch remains responsible for job-order status changes under [ADR 0002](../../decisions/0002-job-order-lifecycle.md).

Use the neighboring VeriFi workspace at revision `9b001a8`. Its `docs/inventory-reference.md` records the Inventory schema, form options, conditional requirements, material rows, and save behavior. `packages/shared/src/sar.ts` is a cross-check for the field list and value formats. `apps/api/src/services/sar-pdf.ts` is a reference for the folio layout and signature placement. Where VeriFi documents different validation, use the Inventory rules. Use Nexus numbering and access rules under [ADR 0009](../../decisions/0009-business-numbers.md), [ADR 0003](../../decisions/0003-roles-and-permissions.md), and the [Phase 3 plan](../../plan/MIGRATION-PLAN.md).

## Approaches

- **Single signed submission (selected).** The technician fills, signs, and submits in one session. Corrections take two fresh signatures. This follows the Inventory save model and lets the customer sign while the crew is present.
- **Server drafts and later submission.** A technician could leave and resume an incomplete form across sessions. This adds incomplete report states, draft access and cleanup rules, and more opportunities to reuse signatures on changed content.

## Technician and staff workflow

- The user chose submission while the job is `DISPATCHED` and a single signed save. Proposed write eligibility also covers `FOC_INSTALLED`, `ACTIVATED`, and `RESOLVED`, so a technician can submit after Dispatch records a completed outcome. Use the dispatch day in the tenant timezone. Access belongs to the leader or a member of the current attempt while dispatched and of the latest attempt afterward, provided that attempt is for today. Driver-only assignment, past assignments, and a different tenant give no technician access. On a same-day handoff the newly assigned crew can read the current signed report and submit a freshly signed correction if the job status allows it. The prior crew loses technician access unless they are still assigned. If Dispatch records another outcome for the attempt, the same-day crew can still read the saved report.
- Add a SAR tab to the existing job-order sheet. The API supplies eligibility, the current report if present, and defaults for available job data. Prefill from the job, customer, tenant, and dispatch crew where a mapping exists. Keep unknown data editable and blank. Tenant name and the job service area supply provider and area defaults where available.
- Use the Inventory form sections for service details, provider, testing, port settings, work notes, materials, and signatories. Use a stacked form and touch signature pads on phones. Invalid fields get specific messages without clearing form values or signatures on a failed submission. Both the engineer and customer sign the current report. A correction loads the current fields with empty signature pads.
- Authorized staff see the saved report and download the PDF from the same tab. The technician can download it within their assignment scope. Use Technician Portal permissions and tenant restrictions on every SAR route. Staff who can read that module have read-only access within their Nexus scope.

## Persistence and PDF

- One report per job with a tenant-scoped SAR number generated on the first successful submission. Store each signed revision with its actor, timestamp, dispatch attempt, report data, and references to the two signature PNGs and one generated PDF. A correction keeps the SAR number and creates a new revision. The normal read and download actions return the current revision.
- Check the expected revision to reject stale or concurrent submissions. Recheck the current assignment and job status when committing the submission. Keep the last signed revision available if validation, rendering, storage, or the database write fails. Use the private file service with a dedicated SAR owner scope so the artifacts cannot be read through the generic job evidence route. Retain old revision artifacts privately under [ADR 0006](../../decisions/0006-file-storage.md).
- Validate the Inventory-required fields and the conditions documented for its form on the server. Validate allowed choices, dates and times, and both PNG images, including image size, dimensions, and presence of visible ink. The PDF uses the reference's 8.5 × 13-inch page size, section order, materials table, and both signature blocks. Proposed Nexus branding uses the tenant name and a customer acknowledgment of the recorded service. Branded reproduction and carrier-specific privacy or consent text require an approved tenant template. Use continuation pages for long notes and material rows.
- Record materials as report data using Nexus catalog identifiers and snapshot the displayed code, description, unit, quantity, and applicable serial or reel details. Check catalog identity, row consistency, and quantity arithmetic on the SAR. Check live stock availability and asset eligibility when staff encode usage so a correction can still document a serial already installed or a reel already decremented. For Cutover A, the latest signed SAR prefills editable usage lines. Staff can encode manually when there is no signed report.

## Cutover verification

- Use local or staging test data. At phone width, open an assigned job in Today while it is `DISPATCHED`, enter the report, sign as engineer and customer, submit, reopen, and retrieve the PDF. Verify the PDF contains the entered values and both signatures. Verify a correction requires fresh signatures and retains the number.
- Exercise the API with the eligible leader and member, an unassigned or driver-only technician, a past dispatch, a different tenant, a role without Technician Portal access, a restricted role, and authorized staff. Check validation, a stale revision, and private PDF retrieval, including the response headers and a denied generic file route. Verify that submitting a SAR leaves the job-order status and warehouse stock untouched.
- OSP detail requires an authoritative mapping for each `osp_task_1` through `osp_task_11` with the label, unit, type and precision, allowed range or options, when required, and how blanks and zero are treated. The reference establishes only storage precision. Include existing OSP job creation in the regression checks. Legacy data migration rehearsal is outside this task.

## Cutover A follow-up decisions

The user confirmed the tenant-named Nexus folio PDF, optional SAR prefill for usage, and deferral of the OSP task fields beyond Cutover A.
