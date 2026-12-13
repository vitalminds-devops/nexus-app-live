# Nexus UI/UX modernization — Agent execution package

Agreed requirements, reusable engineering protocol, eight phase prompts (with module-level addenda) and acceptance/evidence templates. Designed for Nexus's actual pnpm monorepo (`apps/web`, `apps/api`, `packages/shared`) and existing shadcn Radix Nova, Playwright, NestJS/Vitest and GitHub Actions infrastructure.

## Start here

1. Give Agent the complete package as accessible files/context. Suggested repository location, if you choose to add it on an approved short-lived branch: `docs/plan/uiux/`. This package has not been committed to GitHub. Do not assume a file downloaded on your machine is available to Agent until you provide it.
2. Start with **only** `prompts/00-baseline-audit.md`. The master spec and agent protocol are mandatory context for every prompt. Phase 0 is read-only for product source; it may deliver a documentation-only audit branch and PR. Do not let Agent start implementing until you explicitly approve its audit and remediation plan.
3. Execute one approved phase or slice per short-lived branch from approved main. Use the applicable prompt, master specification, protocol and templates. Verify the browser behavior, independent review and mandatory quality gates. Submit the PR to the owner. An owner-authorized merge into main constitutes final owner approval under the execution protocol.
4. For Phase 4, combine `prompts/04-module-refinement.md` with one approved addendum in `prompts/04-module-slices.md` and finding IDs from the baseline. Do not run all slices in one agent session by default. Phase numbering is for this initiative, not historical Nexus development phases.
5. Use a separate fresh reviewer for Phase 7; verify current main and reconcile all prior evidence. Any necessary fixes require a separately approved remediation PR.

## Contents

| File | Purpose |
|---|---|
| `MASTER-SPEC.md` | Authoritative agreed requirements and repository-specific constraints |
| `AGENT-PROTOCOL.md` | Execution, verification, Git and evidence rules |
| `prompts/00-baseline-audit.md` | Discovery and approval gate |
| `prompts/01-design-foundation.md` | Registry, branding, tokens and theme foundation |
| `prompts/02-component-compliance.md` | Shared component migration |
| `prompts/03-shell-navigation.md` | Shell, navigation and role-aware layouts |
| `prompts/04-module-refinement.md` | Reusable module execution prompt |
| `prompts/04-module-slices.md` | Eight module-specific addenda (4A–4H) |
| `prompts/05-cross-module-verification.md` | Theme, responsive and accessibility hardening |
| `prompts/06-governance-ci.md` | Permanent engineering rules and CI |
| `prompts/07-independent-final-audit.md` | Independent final re-audit |
| `templates/ACCEPTANCE-CHECKLIST.md` | Phase acceptance gate |
| `templates/VERIFICATION-REPORT.md` | Version-controlled evidence report |

## Limitations and decisions

The package is based on prior repository inspection and the final agreement, not a fresh runtime audit. Component-by-component provenance, current main SHA, actual rendered defects, latest compatible registry release, current CI/test results and Superpowers/browser-control availability must be verified by Phase 0. The module slices, naming/location of documentation, and severity mapping are proposed delivery organization; the audit may recommend adjustments requiring approval. The package does not authorize implementation or repository writes by itself; no GitHub changes were made in creating it. No tests were run against Nexus while drafting this package.
