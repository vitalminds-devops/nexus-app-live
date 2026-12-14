# Nexus UI/UX Phase 04B acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04B, customers and sales/pipeline |
| Findings | UX-01, UX-07, UX-09–11 (gaps G08, G11, G18, G24). Baseline defects B1–B9 ([plan](../../../superpowers/plans/2026-12-14-uiux-phase-04b-customers-sales.md)) |
| Baseline / tested code / PR | `e7083c4` / `cbd0eff` / [PR #30](https://github.com/vitalminds-devops/nexus-app-live/pull/30), head `874cbaa`, squash merge `a1e537b` (same tree) |
| Reviewer / date | Fresh general-purpose reviewer, first pass and follow-up, 14 December 2026 |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PRs #28 and #29 were merged by `nodexmon`, and the head and squash trees are equal.
  - All eight PR #29 jobs passed.
  - The `e7083c4` push check passed.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.1.0: `using-superpowers` and `verification-before-completion` were loaded. The planning, TDD and review practices were followed without loading those skills. Advisor review came before any code.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with identity checked, a database guard, a random secret that was never printed, and synthetic fixtures.
- [x] Baseline recorded:
  - 24 of 24 related specs passed, with no pre-existing failures.
  - A populated pipeline fixture.
  - Before screenshots, measurements and timings.

## Implementation

- [x] Every change maps to UX-01, UX-07 or UX-09–11. No new feature, dependency, API or permission change.
- [x] Official Button, Badge, Empty, Alert, Alert Dialog and Field are used. `components/ui` is unchanged. The Show filter deviation is documented.
- [x] Lead attribution, the quick-add submission and recovery contract, the close-deal payload, the server KYC rule, keyset paging, the `?tab=` URL and own scope are preserved.
- [x] Loading, empty, error, validation, pending, refusal and destructive states are handled, with duplicate-submit protection.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] Lint, typecheck, 69 unit tests, 237 API E2E tests and the CI-equivalent build passed on `cbd0eff`.
- [x] The full browser suite passed: 171 of 171 on `3897f5f` and 172 of 172 on the tested code `cbd0eff`.
- [x] RED on baseline source (11 of 12 on the final spec; the menu-focus test is timing-dependent there), then GREEN. A mutation run proves the repeated-submit guard. One existing assertion was strengthened, not weakened.
- [x] Interactive MCP plus scripted exploration at 1440, 390 and 320 in Light and Dark. Screenshots were inspected before and after.
- [x] Allowed and restricted roles exercised: Admin, Viewer and Sales Agent own scope, plus the suites. Mutations were read back through the API.
- [x] Axe on the error, validation and confirmation states, plus manual keyboard and focus checks.
- [x] Console and network checked: only expected 401, 503, 409 and the deliberate abort. No page exceptions.
- [x] Like-for-like interaction timings recorded (G24).
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and zoom beyond 320 CSS px. These are assigned to Phase 5.
- [x] The hosted standard job and all seven Compose rehearsals passed on the final PR head `874cbaa` ([run 49173540030](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49173540030)). The post-merge push check on `main` passed ([run 49179998382](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49179998382)).

## Review and delivery

- [x] Independent review findings were resolved or recorded. The follow-up review ran the spec (11 of 11) and found no Critical or Important issues.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no 4C work.
- [x] The owner-authorized merge by `nodexmon` records final approval. This closeout PR records the merge and the post-merge check.

**Final status: Merged with owner approval. All mandatory gates passed.** The one unchecked item is a recorded gap, not a failed gate: screen readers, real devices and other browsers are assigned to Phase 5.
