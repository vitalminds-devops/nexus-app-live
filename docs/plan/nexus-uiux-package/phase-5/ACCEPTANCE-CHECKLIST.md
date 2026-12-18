# Nexus UI/UX Phase 05 acceptance checklist

| Field | Value |
| --- | --- |
| Phase | 05, cross-module verification |
| Approved plan | [Phase 0 remediation sequence](../phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) · [Phase plan](../../../superpowers/plans/2026-12-18-uiux-phase-05-cross-module.md) |
| Baseline | `29526d5ef5a5b061601bdc4055316b20a88f4adc` |
| Evidence | [Verification report](VERIFICATION-REPORT.md) · [Coverage ledger](COVERAGE.md) |

## Entry and implementation

- [x] Repository rules, approved scope and prior evidence reviewed. Owner-authorized prerequisite merges verified. Phase 04H closeout already merged.
- [x] Failed VeriFi M8 merge check repeated on the exact SHA and passed in attempt 2. Existing PR gates and current main check verified.
- [x] Dedicated branch and isolated worktree. Disposable loopback PostgreSQL, synthetic fixtures and isolated local uploads verified.
- [x] Superpowers verification, worktrees and RED-first TDD applied. Baseline production build, screenshots and interactive reproductions precede the corresponding application changes.
- [x] Focused changes map to table keyboard access, landmark structure, branded contrast and phone drawer reduced motion. Native table headers, server paging and role-gated flows preserved.
- [x] Generated shadcn Radix Nova sources and existing hosted gates preserved. API, persistence and tenant permissions receive no changes.

## Verification and delivery

- [x] Exact commands, fixture scope, tested revisions, artifacts and limitations recorded.
- [x] Chromium interactive visits, keyboard, role landings, denial, themed states and responsive matrix recorded. Matched screenshots inspected. Actual browser zoom sampled.
- [x] Automated accessibility and manual keyboard, focus, scrolling and hover contrast checked for the named findings.
- [x] Console and HTTP checks distinguish expected anonymous refresh and canceled navigation from errors.
- [x] Fresh independent review of the implementation and evidence, including three-engine drawer and table follow-up. The Warehouse locator-only changes preserve all checks and passed their complete spec.
- [ ] Complete manual WCAG 2.2 AA and assistive-technology pass. Physical device and full authenticated WebKit coverage remain open.
- [ ] UX-05 non-pointer signing remains blocked under Decision 01. Phase 04D independent slice review remains outstanding.
- [ ] Final hosted check and seven Compose rehearsals. See the phase PR for final-head results and the post-merge closeout for archival status.
- [ ] Owner merge and main push check. Closeout follows the owner-authorized merge.

**Status:** PARTIALLY VERIFIED. Track the evidence limitations in the verification report. Owner decision pending.
