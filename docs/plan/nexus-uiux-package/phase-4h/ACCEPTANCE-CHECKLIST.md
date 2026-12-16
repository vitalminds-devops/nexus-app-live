# Nexus UI/UX Phase 04H acceptance checklist

| Field | Value |
| --- | --- |
| Phase / slice | 04H, settings and tenant administration |
| Findings | UX-07 and UX-11, DESIGN-SYSTEM §11 field errors and two axe rules, with UX-03, UX-06, UX-08 and UX-09 checked, and gaps G07, G10 and G15. Baseline defects H1–H7 ([plan](../../../superpowers/plans/2026-12-15-uiux-phase-04h-settings-tenants.md)) |
| Baseline / tested code / PR | `280bb12` / `b5cd2ca` (application), final head `fcc7f84` / [PR #42](https://github.com/vitalminds-devops/nexus-app-live/pull/42), merged as `d68639a` |
| Reviewer / date | A fresh general-purpose reviewer (Opus), 15–16 December 2026: ready to merge with fixes on `d20f853`, then ready to merge on `b5cd2ca` |
| Report | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

## Entry

- [x] Repository rules, specification, protocol, owner decisions, previous phase evidence and templates read.
- [x] Prerequisites verified:
  - PR #40 and its closeout PR #41 were merged by `nodexmon`.
  - All eight PR #41 jobs passed.
  - The `280bb12` push check passed.
  - No closeout was pending.
- [x] Short-lived branch from `origin/main`. The checkout was clean.
- [x] Superpowers 7.1.0: `writing-plans`, `test-driven-development`, `requesting-code-review` and `verification-before-completion` loaded through the Skill tool. Advisor review came before any code.
- [x] Isolated environment: a disposable PostgreSQL 19 cluster with a database guard, a random secret that was never printed, synthetic seed data and a second synthetic tenant. Temporary passwords were never logged, traced or screenshotted.
- [x] Baseline recorded:
  - 10 of 10 related specs passed, with no pre-existing failures.
  - Before screenshots, measurements, API read-back, axe, tenant-switching and branding probes.

## Implementation

- [x] Every change maps to UX-07, UX-11, DESIGN-SYSTEM §6 or §11, or an axe rule. No new feature, dependency, API or permission change.
- [x] Official Alert Dialog, Alert, Button, Card, Table and Native Select are used. `components/ui` is unchanged.
- [x] Contrast validation, slug pattern, the temporary password shown once, authenticated logo handling, tenant scope, tab gates and the role matrix are preserved. Reactivate stays one click.
- [x] Error, pending, refusal and recovery states are handled, with duplicate-submit protection. A failed background refetch keeps unsaved edits. The shared `LoadError` and `InlineError` consumers were exercised.

## Verification

- [x] Commands, counts and environment are recorded in the report.
- [x] On `d20f853`: lint, typecheck and 69 unit tests passed; 237 API E2E tests passed; the CI-equivalent build exited 0.
- [x] RED on the baseline source (9 of 9), then GREEN. Three review regressions were RED on `d20f853`. A mutation run proves the New user guard.
- [x] 83 related and shared-consumer browser tests passed on `d20f853`, plus `theme` after its assertion moved to the new alert.
- [x] On `b5cd2ca`: lint, typecheck and 69 unit tests passed, the CI-equivalent build exited 0, and 48 related browser tests passed.
- [x] Full browser suite on the hosted `check` job: 248 of 248 on `fcc7f84` and again on `d68639a`, no flaky test. Not run locally because of host memory.
- [x] Interactive MCP on `d20f853` at 390 by keyboard. Scripted matrix at 320, 360, 390 and 1440 Light and Dark. Screenshots inspected.
- [x] Allowed and restricted roles:
  - exercised directly: Admin, Super Admin with and without a tenant, the branded tenant's Admin, Viewer, Sales Support and Dispatch;
  - through the existing specs: the role and restriction matrix.
  - Mutations were read back through the API.
- [x] Tenant isolation while switching with delayed reads, and branding in both themes (Decision 03).
- [x] Axe: three violations removed, no new violations, the pre-existing shell `region` recorded. Manual keyboard and focus checks done.
- [x] Console and network checked: only the expected anonymous 401 and the controlled 503s and refusals.
- [ ] Not covered: screen readers, real devices, Firefox and Safari, and tablet widths. These are assigned to Phase 5.
- [x] The hosted standard job and all seven Compose rehearsals on the final PR head `fcc7f84` ([run 49711764482](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49711764482)). The `main` push check on `d68639a` passed ([run 49721794710](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/49721794710)).

## Review and delivery

- [x] Independent review: no Critical findings. The Important finding and five Minors were fixed in `b5cd2ca` with RED-first regressions. M7 was accepted as a candidate.
- [x] Reviewer follow-up on `b5cd2ca`: ready to merge, 32 tests passed, no blocking findings.
- [x] Docs and progress report updated in this PR.
- [x] Focused commits. No merge, no push to `main`, and no work on another slice.
- [x] The owner-authorized merge: `nodexmon` merged PR #42 as `d68639a`, which has the same tree as `fcc7f84`.
- [x] Cleanup: the disposable cluster on 55548 was stopped, and the evidence root, the probe files and the Playwright MCP files were removed. 5432 was untouched.

**Final status: VERIFIED.** Screen readers, real devices, Firefox, Safari and tablet widths remain uncovered and are assigned to Phase 5.
