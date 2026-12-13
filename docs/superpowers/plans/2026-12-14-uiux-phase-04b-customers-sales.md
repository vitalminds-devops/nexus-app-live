# UI/UX Phase 04B: customers and sales/pipeline

**Scope.** Slice 4B of the [Phase 4 module slices](../../plan/nexus-uiux-package/prompts/04-module-slices.md). The [approved audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) assigns UX-01, UX-07 and UX-09–11, with gaps G08, G11, G18 and G24. **Baseline** `e7083c4`. **Branch** `feat/uiux-phase-04b-customers-sales`.

Phase 02 already fixed the Customers list: the row button, focus return, Retry and Empty, and the Edit/Close overlap. This slice re-runs those checks as regressions and covers the Pipeline and the shared components it uses.

## Baseline defects (reproduced on `e7083c4`)

| ID | Finding | Defect | Fix | Regression |
| --- | --- | --- | --- | --- |
| B1 | UX-01, P1 | Queue rows open the job order only by pointer. The row menu offers moves and holds only, and Viewer has no row control at all. | A named Open button in `JobOrderTable`. A row click focuses that button first. | `pipeline.spec`: Admin at 1440 and 390, Viewer at 1440 |
| B2 | UX-01, P1 | `JobOrderSheet` has no Radix trigger, so closing it sends focus to `BODY`. | The sheet remembers the element focused when it opened and restores it if that element still exists. | Same tests |
| B3 | UX-07, P1 | A failed read of the Leads list, a queue or the customer Job orders tab shows an empty table or tab, with no message or Retry. | Shared `LoadError` for lists. An inline Alert with Retry in the tab. Empty only on a successful read. | `pipeline.spec`: Leads/queue and customer job orders |
| B4 | UX-07, P1 | A failed KYC read in Close deal reports "1 KYC file missing". | `KycFiles` shows the error with Retry. Close deal treats KYC as unknown and keeps submit disabled. | `pipeline.spec`: KYC read failure |
| B5 | UX-11, P1 | A Close deal retried after a lost response gets a 409 and leaves the open list stale. Focus falls to `BODY` after a refusal. | Refresh leads and job orders on error. Focus returns to Plan, which references the error. | `pipeline.spec`: lost response, with API read-back of one job order |
| B6 | UX-11, P2 | Close deal can be dismissed, and Cancel pressed, while saving. There is no synchronous guard against repeat submits. | `saving` ref, Cancel disabled, no dismissal while pending. | `pipeline.spec`: repeated submits |
| B7 | UX-09/11, P2 | Address errors in Close deal appear only in the top Alert. | Per-field FieldError with `aria-invalid` and `aria-describedby`. Focus goes to the first invalid field. | `pipeline.spec`: address errors. The `sales.spec` assertion now checks the field. |
| B8 | UX-11, P2 | KYC Remove acts immediately (soft delete, no restore screen). | Alert Dialog, pending state, focus return. | `pipeline.spec`: KYC removal |
| B9 | UX-09/11, P3 | Hand-styled Show buttons and count pill. `text-gray-300` chevron. Unlabelled actions column (axe `empty-table-header`). | Official Button with `aria-pressed`, Badge, token colour, sr-only header. | Screenshots, axe |

**Not reproduced.** Duplicate New customer submit: three Enter presses while the POST was held sent one request.

**Added to B2 during the slice.** "View job order" from a lead's menu. Focus was `BODY` at about 300 ms (script) and 800 ms (MCP) on the baseline, and still `BODY` at 3 s on the first candidate. On the baseline the automated guard is timing-dependent, so the interactive observations are the evidence.

## Out of scope

- URL state for lead and customer filters. That would be new behavior.
- Lead submission and recovery logic.
- Transitions and holds.
- Job order filters.
- The New job order KYC count. It is a 4C consumer and needs a new "unknown" signal.
- `toggle-group`. It is not installed. Adding it would mean two new primitives with provenance entries and new radio semantics. The official Button with `aria-pressed` keeps the existing semantics.
