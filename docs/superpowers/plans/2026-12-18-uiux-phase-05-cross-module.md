# Nexus Phase 05 cross-module verification plan

> **For agentic workers:** Use Superpowers TDD for behavior changes, verification-before-completion for gate claims, and a fresh reviewer before submission.

**Goal:** Verify current Nexus routes across roles, viewports and themes, and fix reproduced accessibility issues within the approved scope.

**Architecture:** Keep generated Radix Nova primitives intact. Fix keyboard scrolling and landmark semantics in the application compositions. Reuse the existing real API, fixture seeding and Playwright suite.

**Spec:** [Phase 05 prompt](../../plan/nexus-uiux-package/prompts/05-cross-module-verification.md) · [Master specification](../../plan/nexus-uiux-package/MASTER-SPEC.md) · [Approved remediation plan](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md)

## Entry and review focus

- [x] Confirm owner-authorized prerequisite merges, final PR checks and Phase 04H closeout. Verify the rerun of the prior VeriFi M8 push gate on the exact merge SHA.
- [x] Build baseline `29526d5` in the dedicated branch with frozen dependencies and a disposable PostgreSQL cluster. Capture the initial route, role, axe and viewport observations before modifying application code.
- [x] Replay the prioritized scrollable-region findings with named keyboard targets and compare matched Light and Dark screenshots. Check that fitting tables add no tab stop, heading associations survive, and scrolling does not widen the page.
- [x] Verify the sidebar landmark with both expanded and collapsed desktop chrome and preserve phone drawer dismissal. Evaluate hover and focus contrast on default and threshold-valid tenant colors.
- [x] Reconcile prior gaps and the new VeriFi paths against current evidence. Keep handwritten signature semantics and separately approved VeriFi workflows in their existing scope.
- [x] Exercise tenant switches, OS and explicit theme changes, field interactions, denied routes, recovery and error states. Record actual browser engines and the remaining hardware and assistive-technology gaps.
- [x] Compare like-for-like interaction timings and visually inspect the before/after assets.
- [x] Obtain independent review and verify its findings against the branch and evidence.
- [x] Submitted evidence in [PR #62](https://github.com/vitalminds-devops/nexus-app-live/pull/62). The standard check and all seven Compose rehearsals passed on `ab8616a5b41fa822b942166410190f935b20220a`. [PR CI run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50216916482)
- [x] Confirmed that owner `nodexmon` merged PR #62 as `c0b449f5959558cdbce0fc66609a5c9d49ed1943` with the tested PR head's tree.
- [x] The post-merge standard check passed on the merge SHA, including 283 browser tests and 317 API E2E tests. [Main push run](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50221619988)
- [x] Confirmed shutdown of local test services. The verification report records retained synthetic fixture directories and evidence. The phase remains partially verified.

## Regression sequence

1. In `apps/web/e2e/cross-module-accessibility.spec.ts`, exercise sequential focus and native horizontal scrolling on populated Serials, a representative table in each affected module, and the named desktop sidebar landmark. Run the tests against the original production build and record failures.
2. In `apps/web/src/components`, compose an accessible overflow wrapper around the generated Table only for affected compositions. Name the scroll region, add it to the tab order only when it overflows, and keep semantic table contents and pagination. Pass the named landmark through the generated Sidebar's supported DOM props at the desktop call site.
3. Rebuild and rerun the same regression. Recheck the axe findings, viewport matrix, keyboard behavior, generated source provenance, and full affected entry points. Repeat the cycle for additional confirmed, approved P1 findings.
