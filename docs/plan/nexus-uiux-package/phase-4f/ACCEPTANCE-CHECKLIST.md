# Nexus UI/UX Phase 04F acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04F, business center and outages |
| Findings | UX-07 and UX-11, with UX-09 and UX-10 checked, and gap G13. Baseline defects B1–B5 ([plan](../../../superpowers/plans/2026-12-15-uiux-phase-04f-business-center.md)) |
| Baseline / tested code / PR | `3b4b5d0` / `395d9f5` (application) and `a09c190` (test fix) / [PR #38](https://github.com/vitalminds-devops/nexus-app-live/pull/38), head `1ef02c6`, squash merge `e03aaf1` (same tree) |
| Reviewer / date | A fresh general-purpose reviewer (Opus), 15 December 2026: with fixes, then ready to merge |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PR #36 and its closeout PR #37 were merged by `nodexmon`.
  - All eight PR #37 jobs passed.
  - The `3b4b5d0` push check passed.
  - No closeout was pending.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.1.0: `writing-plans`, `test-driven-development` and `requesting-code-review` loaded through the Skill tool. Advisor review came before any code and after the baseline.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with a database guard, a random secret that was never printed, and synthetic seed data.
- [x] Baseline recorded:
  - 21 of 21 related specs passed, with no pre-existing failures.
  - Before screenshots, measurements, read-back, axe and an MCP replay.

## Implementation

- [x] Every change maps to UX-07 or UX-11, or to the MASTER-SPEC §4 "no clipped dialogs" standard (B5). No new feature, dependency, API or permission change.
- [x] Official Alert, Button, Dialog and Table are used. `components/ui` is unchanged.
- [x] FOR_JO forcing, callback conflicts, survey eligibility, recovery constraints, outage writer roles, cursor paging and role scope are preserved.
- [x] Error, pending, refusal and recovery states are handled, with duplicate-submit protection. The shared consumers (Collections, Reporting, Warehouse recoveries) were exercised.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] On `65a6218`:
  - lint, typecheck and 69 unit tests passed;
  - 237 API E2E tests passed;
  - the CI-equivalent build exited 0.
- [x] RED on the baseline source (7 of 7, plus 1 review regression on `65a6218`), then GREEN. A mutation run proves the submit guard.
- [x] 60 related and shared-consumer browser tests passed on `395d9f5`. Lint, typecheck, unit tests and the build passed again.
- [x] Full browser suite on the hosted `check` job: 227 passed and 1 flaky on `625ae3e` (see below), then 228 of 228 on the final head `1ef02c6` and on `main`. Not run locally because of host memory.
- [x] Interactive MCP on the baseline and final builds. Scripted matrix at 320, 360, 390 and 1440 Light and Dark. Screenshots inspected.
- [x] Allowed and restricted roles: BC Officer and Admin exercised directly, and Dispatch, Viewer and Inventory through the existing specs. Mutations were read back through the API.
- [x] Axe: no new violations on matched before and after scans (pre-existing candidates recorded). Manual keyboard and focus checks done.
- [x] Console and network checked: only the expected 401s and the controlled 503s. No page exceptions.
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and tablet widths. These are assigned to Phase 5.
- [x] On head `625ae3e`, the hosted standard job and all seven Compose rehearsals passed ([run 49443907126](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49443907126)). One flaky B2 run was traced to a test race and fixed in `a09c190` (5 of 5 stress runs).
- [x] The hosted standard job and all seven Compose rehearsals passed on the final PR head `1ef02c6` with no flaky test ([run 49446654960](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49446654960)). The post-merge push check on `main` passed ([run 49457017788](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49457017788)).

## Review and delivery

- [x] Independent review: no Critical or Important findings. All seven minors were resolved or accepted with reasons in `395d9f5`.
- [x] Reviewer follow-up on `395d9f5`: ready to merge, no new findings.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no 4G work.
- [x] The owner-authorized merge by `nodexmon` records final approval. This closeout PR records the merge, the hosted results, the post-merge check and the cleanup.

**Final status: Merged with owner approval. All mandatory gates passed. VERIFIED** within the recorded coverage. Screen readers, real devices, Firefox, Safari and tablet widths are assigned to Phase 5.

**Owner decision:** approved by merge (PR #38).
