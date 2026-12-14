# Nexus UI/UX Phase 04E acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04E, warehouse and inventory |
| Findings | UX-04, UX-07 and UX-11, with UX-09 checked, and gap G12. Baseline defects W1–W9 ([plan](../../../superpowers/plans/2026-12-14-uiux-phase-04e-warehouse.md)) |
| Baseline / tested code / PR | `3bca288` / `c06b8b2` / pending |
| Reviewer / date | A fresh general-purpose reviewer (Opus), 14 December 2026: with fixes, then ready to merge |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PR #34 and its closeout PR #35 were merged by `nodexmon`.
  - All eight PR #35 jobs passed.
  - The `3bca288` push check passed.
  - No closeout was pending.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.1.0: `writing-plans`, `test-driven-development` and `requesting-code-review` loaded through the Skill tool. Advisor review came before any code.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with a database guard, a random secret that was never printed, and the synthetic seed.
- [x] Baseline recorded:
  - 50 of 50 related specs passed, with no pre-existing failures.
  - Before screenshots, measurements, read-back and an MCP replay.

## Implementation

- [x] Every change maps to UX-04, UX-07 or UX-11. No new feature, dependency, API or permission change.
- [x] Official Alert, Alert Dialog, Button and Tabs are used. `components/ui` is unchanged.
- [x] Stock, serial, reel and transaction semantics, cursor paging, URL filters, authenticated attachments and the reversal and receive flows are preserved.
- [x] Loading, error, pending, refusal and destructive states are handled, with duplicate-submit protection.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] On `24f4ec5`:
  - lint, typecheck and 69 unit tests passed;
  - 237 API E2E tests passed;
  - the CI-equivalent build exited 0.
- [x] RED on baseline source (15 of 15, plus 7 review regressions on `24f4ec5`), then GREEN. A mutation run proves the three data guards.
- [x] 94 related and shared-consumer browser tests, then `deliveries` 6 of 6 after updating its confirm step.
- [ ] Full browser suite on the hosted `check` job: pending. It was not run locally because of host memory.
- [x] Interactive MCP on the baseline and final builds. Scripted matrix at 320, 360 and 390 plus 1440 Light and Dark. Screenshots inspected.
- [x] Allowed and restricted roles: Admin and Inventory exercised directly, and Dispatch, Viewer and Technician through the existing specs. Mutations were read back through the API.
- [x] Axe: no new violations, with matched before and after scans (pre-existing candidates recorded). Manual keyboard and focus checks done.
- [x] Console and network checked: only the expected 401 and 503. No page exceptions.
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and tablet widths. These are assigned to Phase 5.
- [ ] Hosted standard job and seven Compose rehearsals on the final PR head: pending.

## Review and delivery

- [x] Independent review: four Important and the minor findings fixed. The follow-up rated it ready to merge, and its three new minors were fixed in `c06b8b2`.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no 4F work.
- [ ] Owner-authorized merge, then the post-merge closeout PR.

**Final status: PARTIALLY VERIFIED until the hosted checks pass on the final PR head.** Everything else is evidenced.

**Owner decision:** pending.
