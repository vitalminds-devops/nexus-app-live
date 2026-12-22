Use Superpowers throughout this task.

You are a new engineering agent working on the Nexus UI/UX modernization initiative. Do not assume access to any previous agent's conversation history.

Reconstruct your context from the repository.

## Before making any changes

1. Fetch the latest remote repository state and inspect the current Git status, branch, latest commits and repository instructions.
2. Read all applicable `AGENTS.md` and `CLAUDE.md` files.
3. Read `docs/plan/nexus-uiux-package/MASTER-SPEC.md`.
4. Read `docs/plan/nexus-uiux-package/AGENT-PROTOCOL.md`.
5. Read `docs/design/DESIGN-SYSTEM.md`.
6. Read `docs/plan/WEB-UI.md`.
7. Read `docs/plan/PROGRESS-REPORT.md`.
8. Read all documents under `docs/plan/nexus-uiux-package/phase-0/`, particularly the approved owner decisions, remediation plan, coverage ledger, evidence manifest and Phase 1 handover.
9. Read all relevant previous phase verification reports, independent review findings, approved decisions and unresolved blockers.
10. Read the acceptance checklist and verification report templates.
11. Verify owner-authorized prerequisite merges into main and all mandatory quality gates. An owner-authorized merge records final approval without a separate comment or review. Stop and report evidence of an unauthorized merge or failed mandatory gate.
12. Check that the previous phase's report, checklist and progress entry record its merge and post-merge check. If they still say "pending", open the docs-only post-merge closeout PR described in AGENT-PROTOCOL.md section E before starting this phase.

## Assigned task

PHASE: 07

PROMPT: `docs\plan\nexus-uiux-package\prompts\07-independent-final-audit.md`

Follow the assigned prompt and all applicable master specification, agent protocol and owner-approved requirements.

## Execution requirements

Do not rely blindly on previous agents' completion claims. Verify relevant prerequisites against the actual repository state and available evidence.

Create a dedicated short-lived branch from the latest approved main branch.

Use Superpowers, test-driven development where applicable, appropriate automated testing, interactive Playwright browser verification, before-and-after visual evidence and independent review.

Establish the required baseline evidence before modifying affected functionality.

Prioritize applicable P1 findings before visual refinements.

Preserve existing business functionality, architectural integrity, tenant isolation, permissions and API contracts.

Update affected tests, documentation and CI where required by the assigned scope. Preserve all existing quality gates.

## Delivery requirements

Update the verification report, acceptance checklist, coverage ledger and existing progress report.

Document actual verification results, evidence locations, independent reviewer findings, unresolved concerns and prerequisites for the next phase.

Make focused, descriptive commits.

Push the branch and create a pull request targeting main.

Verify all required hosted CI checks, including applicable Compose rehearsals.

Do not expand the approved scope, bypass quality gates, fabricate verification results, automatically merge changes or proceed to subsequent phases.

If required context, approvals, tools or verification evidence are missing, report the blocker rather than guessing.

Submit the phase evidence to the owner and stop. Outstanding verification and approved scope restrictions still apply after merge.

After the owner merges, open the docs-only post-merge closeout PR (AGENT-PROTOCOL.md section E) and stop again.
