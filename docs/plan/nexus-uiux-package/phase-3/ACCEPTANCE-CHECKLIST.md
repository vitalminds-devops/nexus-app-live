# Nexus UI/UX Phase 03 acceptance checklist

| Field | Value |
| --- | --- |
| Phase | 03, application shell and navigation |
| Findings | UX-02, UX-03, UX-06 and UX-12 ([plan](../../../superpowers/plans/2026-12-14-uiux-phase-03-shell-navigation.md)) |
| Baseline | `2005b8bd4d64107a63ee7c50f06a0be2c4e1f73b` |
| Branch | `feat/uiux-phase-03-shell-navigation`, tested head `fa05e29`, [PR #26](https://github.com/vitalminds-devops/nexus-app-live/pull/26), squash merge `6d861bb` (same tree) |
| Reviewers | `phase03_reviewer` in the first session and a fresh general-purpose reviewer in the continuation, 14 December 2026 |
| Evidence | [Report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository instructions, specification, protocol, owner decisions, previous evidence and templates read.
- [x] Prerequisite merges verified as owner-authorized: PRs #23–#25 merged by `nodexmon`, with head trees equal to their squash merges. All eight jobs passed on each, and the baseline push check passed.
- [x] Short-lived branch from current main. Unrelated work was protected; the original checkout stayed on `main`.
- [ ] Superpowers throughout. **Gap:** the first session used Superpowers, but the continuation session had no Superpowers skills installed and did not run them. It used advisor plan review, an independent reviewer and verification reruns instead. The owner is asked for a remedy: install Superpowers for later phases, or accept this substitute for Phase 03.
- [x] Isolated synthetic environment verified. The disposable PostgreSQL cluster's identity was checked before every run, with isolated uploads and no production data.
- [x] Baseline behavior recorded. The eight shell regressions failed on the baseline, and Today and job detail were recaptured in a settled state from the exact baseline export.

## Implementation

- [x] Every change maps to UX-02, UX-03, UX-06 or UX-12, with no new dependencies.
- [x] Official Sidebar and Sheet are used, and the Sidebar provenance is pinned and independently rehashed.
- [x] Existing `can` read checks are applied before Settings and Dispatch mount. All nine roles were checked, with no new exposure and no lost access.
- [x] Branding, sessions, API contracts, query keys and technician own-scope access are preserved. The technician phone layout is unchanged.
- [x] Pending and failed tenant reads are labeled ("Loading tenant", "Tenant unavailable", "Could not load tenants").

## Verification

- [x] Lint, typecheck, 69 unit tests, 237 API E2E tests, 12 provenance tests, 8 smoke syntax checks and the CI-equivalent production build passed on the final tree.
- [x] The full browser suite passed 151 of 151 with no retries on the final tree. The 11 shell regressions passed, and the one intentional reporting expectation change is documented.
- [x] Interactive Chromium replay on the final tree covered 10 widths, a 24 px font, the drawer and rail, and nine role landings with denied routes.
- [x] Matched before and after screenshots were inspected, and the compact-header alignment regression found during inspection was fixed.
- [x] Axe found zero violations on settled drawers and the rail. `aria-hidden-focus` is incomplete under the Radix modal guards. A mid-animation contrast reading was traced and rechecked after the animations finished.
- [x] Console and network checked: only expected 401s and cancelled navigations, and no page exceptions.
- [ ] Not covered: screen readers, real devices and touch hardware.
- [x] Hosted standard job and all seven Compose rehearsals passed on the final PR head `fa05e29` ([run 49142902435](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49142902435)). The post-merge push check on `main` passed ([run 49144281323](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49144281323)).

## Review and delivery

- [x] Independent findings resolved: no P0 or P1 issues, and the P2 and three P3 findings fixed and re-tested. Follow-up review is recorded in the report.
- [x] Focused commits, PR #26 and owner submission, with CI results [posted on the PR](https://github.com/vitalminds-devops/nexus-app-live/pull/26#issuecomment-7677385245). The owner-authorized merge by `nodexmon` records final approval.
- [x] No agent merge, direct push to main, release or Phase 04 work.

Status **Merged with owner approval. All mandatory gates passed.** The two unchecked items are recorded gaps, not failed gates: the Superpowers gap in the continuation session, and no screen-reader or real-device testing.
