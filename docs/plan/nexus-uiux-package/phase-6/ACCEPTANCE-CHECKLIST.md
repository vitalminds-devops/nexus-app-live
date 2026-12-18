# Nexus UI/UX Phase 06 acceptance checklist

| Field | Value |
| --- | --- |
| Phase | 06, governance and CI |
| Baseline / tested head / PR | `25404b3` / `faa60c4`, merged head `d51701d`, merge `0bc75d3` / [PR #65](https://github.com/vitalminds-devops/nexus-app-live/pull/65) |
| Evidence | [Verification report](VERIFICATION-REPORT.md) · [Coverage](COVERAGE.md) |

- [x] Repository rules, spec, protocol and prior phases read. Owner-merged prerequisites (#62, #63, #64) and a passing `main` check verified. The Phase 05 closeout was already merged.
- [x] Short-lived branch from current `main`. Superpowers skill guidance applied. No application code changed.
- [x] Permanent policy added to `CLAUDE.md`, `AGENTS.md` (root and nested), DESIGN-SYSTEM § 12, WEB-UI § 9 and proposed decision 0014.
- [x] Offline checks with positive and negative fixtures. Deliberate noncompliance failed locally and in CI. Compliant code passes.
- [x] The provenance manifest covers all 28 primitives from regenerated registry output.
- [x] Existing coverage, triggers and Compose rehearsals kept. Playwright still serial. No test skipped.
- [x] Hosted `check`, static, API E2E, Browser E2E and seven Compose jobs passed on `faa60c4`.
- [x] Timings compared with the baseline. No wall-clock gain claimed.
- [x] Independent review run. Medium and low findings fixed or documented.
- [ ] Fresh follow-up review of the fixes. Not performed.
- [x] Owner merged PR #65 as `0bc75d3`. The PR run on `d51701d` and the post-merge `main` run passed. Merged tree equals the PR head tree.
- [x] Owner approved the seven exceptions and accepted decision 0014 on 2026-12-18.
- [ ] Required branch protection and CODEOWNERS. Owner actions.
- N/A Interactive browser and visual evidence: no UI behavior changed.
