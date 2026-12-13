# Nexus agent execution and verification protocol

Applies to every approved UI/UX phase, and forms the proposed permanent development policy for relevant future frontend/backend work. Read `MASTER-SPEC.md`, current repository instructions (`CLAUDE.md`, `AGENTS.md` if present), relevant docs/decisions, approved Phase 0 plan and previous evidence before working. Current source and approved owner decisions govern; surface contradictions before implementing. Never treat the prompts as permission to merge or change business contracts.

## A. Entry and scope gate

1. Identify the active phase, approved finding IDs and acceptance criteria. Fetch current refs and record the exact baseline SHA, branch, worktree status and tool versions. Verify that prerequisite PRs were merged into main with owner authorization and that all mandatory quality gates passed on the merged PR revision. An owner-authorized merge constitutes final owner approval. A separate comment or GitHub review is optional. Stop and report evidence of an unauthorized merge, a failed mandatory gate or missing prerequisites. A merge leaves outstanding verification and approved scope restrictions in force. Use a short-lived branch or isolated worktree and preserve unrelated work.
2. Use Superpowers skills available in the actual agent environment: applicable brainstorming/design review, planning, test-driven development, systematic debugging, code review, verification-before-completion. Discover the installed skills and follow actual instructions; do not invent skill names, claim they ran if absent, or install unapproved tooling. If required Superpowers or independent reviewer capability is unavailable, report it and request a remedy (fresh-context reviewer is acceptable). No fabricated approvals or evidence.
3. Inspect existing code, docs, dependencies, tests, CI, permission definitions and related workflows. Prefer existing implementation patterns, no speculative architecture, dependencies or over-engineering. Confirm the proposed route and state are real. Record baseline failure and pre-existing issues separately. Do not proceed with affected remediation if the baseline cannot support trustworthy comparison.
4. Define testable acceptance criteria and smallest useful change. Link each to finding IDs and regression risks, affected roles and tenants. Reproduce with browser or appropriate API/DB test. Capture before screenshots for visual changes; if baseline fails to render, capture the failure and explain. Add or extend failing regression tests first when meaningful; establish baseline behavior for intentional visual changes. Avoid testing trivial markup only.

## B. Safe environment and existing commands

Confirm repository instructions, Node/pnpm version, test environment variables and exact scripts before running. Never echo secrets. Build and use disposable synthetic PostgreSQL DB, isolated upload dir/object storage, tenant fixtures and roles. Existing API/browser tests may truncate test data. Prove `TEST_DATABASE_URL` points to an isolated disposable database before execution, never production/shared dev. Ensure Playwright's local API reuse cannot select another process (isolate ports/network/processes or use existing supported config); build exact revision under test, verify readiness and fixture identity. Do not stop unrelated services or delete unrelated files. Clean up only resources created for this run, including temporary synthetic accounts/data. No real tenant/customer data in screenshots, logs or artifacts.

Typical existing commands (confirm current `package.json`, CI and `CLAUDE.md`; do not paste blindly):

```bash
pnpm install --frozen-lockfile
pnpm --filter @nexus/shared build
pnpm --filter @nexus/api db:generate
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm test:browser
# Targeted existing specs, once fixture/environment requirements are met:
pnpm --filter @nexus/web exec playwright test <actual-spec-path>
# Inspect test inventory without asserting execution:
pnpm --filter @nexus/web exec playwright test --list
```

Angle-bracket spec path is a placeholder, not literal shell syntax. Build requires the appropriate `NEXT_PUBLIC_API_URL`; set it to the verified isolated API as required by current scripts. `pnpm test` is not a substitute for the browser or API E2E command. Existing Playwright config reads `TEST_DATABASE_URL` and `JWT_SECRET`, starts API and web, and uses isolated build/output paths; preserve these safeguards. Follow existing migration/fixture setup, no `db push` or ad hoc destructive SQL on shared environments. Don't introduce a new testing framework if existing tooling suffices.

## C. Implement, verify, fix, repeat

- Implement approved, focused changes using official shadcn primitives and documented patterns. Preserve current architecture, permission checks, data behavior and API contracts. Escalate workflow/major navigation changes, inaccessible official behavior needing modification, unsupported capabilities and architectural exceptions. No self-approved exceptions. Do not perform unrelated dependency upgrades or refactors.
- Run targeted static and automated tests during implementation, then broader required checks for the affected slice and the established merge gates. Add tests for regressions and negative cases; do not disable, skip, weaken or silence existing assertions, change test expectations to mask failures, or lower quality thresholds without approval. Document exact pre-existing failures and stop if they undermine verification.
- For all affected browser behavior, use actual Playwright-controlled browser(s) with live Nexus frontend and isolated real API, appropriate synthetic users and realistic data. Use Playwright MCP or available equivalent interactive tooling; if absent, Playwright scripts can drive exploratory browser sessions and capture screenshots for actual visual review. A scripted test alone is not interactive/visual evidence unless the agent actually inspects its output and explores relevant states. Record tooling and actions. If browser launch, visual inspection, or required fixture cannot be performed, classify that scope as blocked/partially verified, not complete.
- Interact with the application: sign in, navigate as authorized and restricted users, exercise relevant input, search/filter/sort/paging, menus, dialogs, mutations and negative/recovery paths. Check persisted results with independent read-back where relevant, not merely toast presence. Capture console errors, uncaught page exceptions, failed requests and HTTP errors (differentiate expected 401/403/validation responses from regressions). Verify loading, empty, error, disabled, pending and success states; no artificial production code for forcing test states. Use controlled test fixtures/interception only for deliberate error-state tests, distinguish from real end-to-end paths.
- Inspect before/after screenshots at matched fixture/state/viewport/theme, including overlays/scroll and long content. Check actual visual output, not just screenshot existence. Use deterministic baselines (stable fixtures, fonts, locale/timezone, OS/browser and animation controls); review diffs and explicitly justify approved baseline changes. Do not accept snapshots blindly. Exercise light/dark/system and responsive matrix proportionate to affected behavior; keep explicit coverage ledger. Automated axe or equivalent plus manual keyboard/focus, contrast, zoom/reflow and touch checks as relevant. Record what was not covered. Prefer behavior/role/label locators; avoid brittle arbitrary sleeps and selectors, use deterministic waits.
- For backend changes (only when separately authorized or future development), use current NestJS/Vitest integration and real PostgreSQL E2E tests as appropriate; prove server-side permission/tenant rules, validation/transaction/concurrency, data precision and audit integrity. Use browser verification too when UI behavior changes. Do not substitute mocks for end-to-end correctness.
- Performance: establish comparable baseline for relevant interactions/build/CI timings; measure like-for-like in same environment. Investigate regressions, avoid claiming improvement without data. No arbitrary new performance thresholds without evidence/approval.

## D. Independent review and evidence

After each phase/slice, send a separate review agent or fresh-context reviewer the approved requirements, actual diff, baseline, tests and artifact links. Reviewer independently inspects code and evidence, runs representative verification and challenges missing coverage, shadcn provenance, role/tenant boundaries, accessibility, destructive test safeguards, and tests that could pass incorrectly. Review must not be the implementing agent simply rereading its own summary. Resolve findings; rerun affected checks and obtain follow-up review when needed. If independent review cannot be performed, disclose and block verified completion. Record reviewer identity/context, findings, resolution and actual verification commands; do not claim independence that did not occur.

Use `templates/VERIFICATION-REPORT.md` for actual commands, outcomes, counts, durations, evidence paths, coverage, reviewer findings, approvals, baseline issues and blockers. Distinguish expected failures, skipped tests, not run and actual failed checks. A successful exit code is not evidence for untested behavior. Write compact version-controlled reports; link from `docs/plan/PROGRESS-REPORT.md` in the same milestone commit/PR. Store CI reports/screenshots/traces as sanitized artifacts; only reviewed baseline assets are committed as appropriate. Artifact paths and URLs must be real; pending CI is pending. Redact secrets, tokens, personal data and sensitive headers.

## E. Definition of done, Git and approval

Use `templates/ACCEPTANCE-CHECKLIST.md`. Status: VERIFIED (all applicable requirements evidenced including independent review), PARTIALLY VERIFIED (specified checks missing), FAILED (required check failed), BLOCKED (dependency/environment/approval prevents work). N/A needs rationale and approval for material exclusions. Do not use subjective confidence, a green build alone, or partial results as completion. If required checks fail, fix and repeat; if scope cannot be completed, preserve safe work as draft with explicit status, never mark verified or request merge as ready. Phase 0 can be verified as an audit deliverable while documenting product defects; it is not a claim the product passes. Do not proceed to implementation without owner approval of audit/remediation plan.

Commit focused changes on short-lived branches after relevant checks. Review the exact diff and staged contents. Keep unrelated files, raw artifacts and credentials outside the commit. Create and push the PR through authorized access. If access is unavailable, provide the branch, commit, patch and PR summary. Record the exact baseline and tested head SHA, PR reference and actual CI outcomes. Verify all mandatory gates on the final PR revision and submit the evidence to the owner. The owner-authorized merge itself records final owner approval. Agents must never automatically merge their own PRs or push directly to main. Reverify affected checks if the base changes. Begin another phase only on the owner's instruction. Changes to required GitHub checks or branch protection that need administrator access are owner actions.

**Post-merge closeout.** A phase PR is written before the hosted checks run and before the owner merges it. Its records therefore end at "pending". After the owner merges a phase PR, open a docs-only closeout PR from the new main. Change no code in it. It must update:

- the phase verification report, acceptance checklist and plan, and the `docs/plan/PROGRESS-REPORT.md` entry;
- the merger and merge commit, and the final head with tree equality;
- the PR check run, the post-merge `main` push run and cleanup of the disposable environment;
- the final status.

Verify each fact with `gh` and git before writing it. Do not record a merge or a passing run you have not observed. Record a failed post-merge check as failed and report it to the owner. The owner merges the closeout PR like any other.

If the previous phase lacks its closeout, the next phase's agent must open it as a separate PR before starting that phase's work.
