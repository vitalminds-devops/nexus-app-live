# Nexus UI/UX Phase 04G acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04G, collections, dashboard and reporting |
| Findings | UX-07 and UX-11, plus WCAG 2.5.3 (C5), with UX-03, UX-08 and UX-09 checked, and gap G14. Baseline defects C1–C6 ([plan](../../../superpowers/plans/2026-12-15-uiux-phase-04g-collections-reporting.md)) |
| Baseline / tested code / PR | `029996a` / `82c4955` (application) / [PR #40](https://github.com/vitalminds-devops/nexus-app-live/pull/40), head `35404a8`, squash merge `6dbf2a1` (same tree) |
| Reviewer / date | A fresh general-purpose reviewer (Opus), 15 December 2026: with fixes, then ready to merge on `33eba04`. Second follow-up on `82c4955`: still ready to merge. |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PR #38 and its closeout PR #39 were merged by `nodexmon`.
  - All eight PR #39 jobs passed.
  - The `029996a` push check passed.
  - No closeout was pending.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.1.0: `writing-plans`, `test-driven-development`, `requesting-code-review` and `verification-before-completion` loaded through the Skill tool. Advisor review came before any code.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with a database guard, a random secret that was never printed, and synthetic seed data.
- [x] Baseline recorded:
  - 18 of 18 related specs passed, with no pre-existing failures.
  - Before screenshots, measurements, API read-back, axe and an MCP replay.

## Implementation

- [x] Every change maps to UX-07, UX-11, WCAG 2.5.3 or the DESIGN-SYSTEM §6 Confirm dialog and Read failure rules. No new feature, dependency, API or permission change.
- [x] Official Alert Dialog, Alert, Button, Card and Table are used. `components/ui` is unchanged.
- [x] Decimal strings, PHP formatting, server totals, the separate verifier and approver, approval locks, report definitions, polling and downloads, tenant days and role scope are preserved.
- [x] Error, pending, refusal and recovery states are handled, with duplicate-submit protection. A refused confirmation closes and shows the server's message. The shared `LoadError` consumers were exercised.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] On `69d0b87`:
  - lint, typecheck and 69 unit tests passed;
  - 237 API E2E tests passed;
  - the CI-equivalent build exited 0.
- [x] RED on the baseline source (6 of 6), then GREEN. Two review regressions were RED on `69d0b87`. A mutation run proves the reconciliation guard.
- [x] 60 related and shared-consumer browser tests passed on `69d0b87`. The new spec and `collections` passed again on `33eba04` (8 of 8). Lint, typecheck and unit tests passed again on `33eba04`.
- [x] CI-equivalent build exited 0 on `33eba04` and on `82c4955`.
- [x] On `82c4955`:
  - lint, typecheck and unit tests passed;
  - the new spec and `collections` passed (9 of 9), with the refused-upload test RED first.
- [x] Full browser suite on the hosted `check` job: 236 of 236 on the final head `35404a8` and on `main`, with no flaky test. Not run locally because of host memory.
- [x] Interactive MCP on the baseline (`029996a`) and fix (`69d0b87`) builds. The later reconciliation-only changes are covered by the spec on `82c4955` and the reviewer's probes on `33eba04`. Scripted matrix at 320, 360, 390 and 1440 Light and Dark. Screenshots inspected.
- [x] Allowed and restricted roles:
  - exercised directly: BC Officer, Admin and Super Admin with a selected tenant;
  - through the existing specs: Viewer, Dispatch, Sales Agent and Sales Support.
  - Mutations were read back through the API.
- [x] Axe: one violation removed (C5), no new violations, pre-existing candidates recorded. Manual keyboard and focus checks done.
- [x] Console and network checked: only the expected 401s and the controlled 503s. No page exceptions.
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and tablet widths. These are assigned to Phase 5.
- [x] The hosted standard job and all seven Compose rehearsals passed on the final PR head `35404a8` ([run 49477248312](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49477248312)). The post-merge push check on `main` passed ([run 49481184745](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49481184745)).

## Review and delivery

- [x] Independent review: no Critical findings. Both Important findings were fixed in `33eba04` with RED-first regressions. Minors were fixed, accepted or recorded as candidates.
- [x] Reviewer follow-up on `33eba04`: ready to merge, no blocking findings.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no 4H work.
- [x] The owner-authorized merge by `nodexmon` records final approval. This closeout PR records the merge, the hosted results, the post-merge check and the cleanup.

**Final status: Merged with owner approval. All mandatory gates passed. VERIFIED** within the recorded coverage. Screen readers, real devices, Firefox, Safari and tablet widths are assigned to Phase 5.

**Owner decision:** approved by merge (PR #40).
