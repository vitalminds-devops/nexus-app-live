# Nexus UI/UX Phase 04C acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04C, job orders and dispatch |
| Findings | UX-06 (re-verified), UX-07, UX-09–11, gap G11, and the 4B KYC handover. Baseline defects D1–D11 ([plan](../../../superpowers/plans/2026-12-14-uiux-phase-04c-job-orders-dispatch.md)) |
| Baseline / tested code / PR | `a1e537b` / `ab6753a` / [PR #32](https://github.com/vitalminds-devops/nexus-app-live/pull/32), head `8e61148`, squash merge `3a72501` (on top of the 04B closeout `b511fc5`) |
| Reviewer / date | Fresh general-purpose reviewer (Opus), first pass and follow-up, 14 December 2026 |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PR #30 was merged by `nodexmon`, and the head and squash trees are equal.
  - All eight PR #30 jobs passed.
  - The `a1e537b` push check passed.
- [x] The 04B closeout PR #31 was opened before this phase. All eight of its jobs passed.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.0.2: `writing-plans`, `test-driven-development`, `executing-plans` and `requesting-code-review` were loaded through the Skill tool. Advisor review came before any code.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with identity checked, a database guard, a random secret that was never printed, and synthetic fixtures.
- [x] Baseline recorded:
  - 34 of 34 related specs passed, with no pre-existing failures.
  - The G11 replay.
  - Before screenshots, measurements and timings.

## Implementation

- [x] Every change maps to UX-07, UX-09–11 or the 4B handover. No new feature, dependency, API or permission change.
- [x] Official Alert, Alert Dialog, Badge, Button and Dropdown Menu are used. `components/ui` is unchanged.
- [x] Transitions, captured stale-attempt ids, keyset paging, URL filters, the board day and crew deactivation are preserved.
- [x] Loading, empty, error, pending, refusal and destructive states are handled, with duplicate-submit protection.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] Lint, typecheck and 69 unit tests passed on `7d1a5f0`, `88c8e87` and `fce6897`. 237 API E2E tests passed on `7d1a5f0`, and the CI-equivalent build on `88c8e87`.
- [x] RED on baseline source (11 of 11), then GREEN. Three review-driven tests were RED on `7d1a5f0`, then GREEN. A mutation run proves two guards.
- [x] Targeted suites passed: 41 and 30 on the new and related specs, and 71 on the shared consumers.
- [x] The full browser suite passed on the hosted `check` job: 187 of 187 on `a3f5319` and 191 of 191 on the final head. Locally it stopped after 110 of 110 because of host memory pressure.
- [x] Interactive MCP plus scripted exploration at 1440, 390 and 320 in Light and Dark. Screenshots were inspected before and after.
- [x] Allowed and restricted roles exercised: Dispatch and Viewer, plus `roles` and `shell-navigation` for denied Dispatch. Mutations were read back through the API.
- [x] Axe on the pages and new states in both themes, plus manual keyboard and focus checks.
- [x] Console and network checked: only the expected 401, 503, 400 and 409 and the deliberate held requests. No page exceptions.
- [x] Interaction timings recorded (two after samples).
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and tablet widths. These are assigned to Phase 5.
- [x] The hosted standard job and all seven Compose rehearsals passed on the final PR head `8e61148` ([run 49201387830](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49201387830)). The post-merge push check on `main` passed ([run 49203585700](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49203585700)).

## Review and delivery

- [x] Independent review findings were resolved. The follow-up review found no Critical or Important issues. The three deferred minors (M2, M4, M6) were fixed with RED-then-GREEN tests in `ab6753a`.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no 4D work.
- [x] The owner-authorized merge by `nodexmon` records final approval. This closeout PR records the merge and the post-merge check.

**Final status: Merged with owner approval. All mandatory gates passed.** The one unchecked item is a recorded gap, not a failed gate: screen readers, real devices, other browsers and tablet widths are assigned to Phase 5.
