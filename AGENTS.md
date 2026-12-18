# AGENTS.md

Instructions for coding agents. [CLAUDE.md](CLAUDE.md) is the full project guide; read it first. This file adds the standing rules from the UI/UX modernization. Nested `AGENTS.md` files in `apps/web` and `apps/api` add rules for those apps.

## Before you work

1. Fetch, check the branch and worktree, and read `CLAUDE.md`, the nested `AGENTS.md`, `docs/` for the module, and the progress report.
2. Use a short-lived branch from current `main`. Never push to `main` and never merge your own pull request. The owner's merge is the final approval.
3. Use the Superpowers skills that exist in your environment. Do not claim one ran if it did not.

## Web UI

- Official shadcn Radix Nova components only. Do not edit `apps/web/src/components/ui/*`. See [DESIGN-SYSTEM.md § 12](docs/design/DESIGN-SYSTEM.md#12-permanent-ui-governance) for what is allowed, the provenance procedure and the exception process.
- Run `pnpm test:governance` before you push. Fix the code, not the check. Never hand-edit a hash in `components.provenance.json` and never add an entry to `apps/web/ui-governance.json`: both need the owner.
- Stop and ask the owner before: modifying a primitive, adding a UI dependency or exception, changing major navigation or a business workflow, changing a backend contract.
- Verify UI behavior in a real browser: Playwright against the isolated test API, light and dark, keyboard and focus, and look at the screenshots.

## Backend and data

- Follow `CLAUDE.md`: guarded endpoints, tenant scoping, server-side business rules, migrations only through Prisma, soft deletes.
- Prove permissions, tenant isolation, business rules, transactions and concurrency with Vitest and real PostgreSQL (`pnpm test:e2e`). Do not substitute mocks.
- No unrelated refactors. Report an unrelated defect to the owner instead of fixing it in passing.

## Tests and CI

- `TEST_DATABASE_URL` must point at a disposable database: the API E2E and browser suites truncate it. Never point it at a shared or production database.
- Do not skip, weaken or delete a test, update a snapshot, or lower a threshold to make CI pass. Playwright stays on one worker until fixtures, database and uploads are proven isolated.
- Local commands match CI: `pnpm test:governance`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm test:browser`.

## Evidence and review

- Get an independent review from a fresh-context reviewer before merge. Record the reviewer, findings and resolution in the phase report.
- Record only results you observed: commands, counts, durations, run URLs. Pending is pending. Keep secrets, tokens and real customer data out of logs, screenshots and artifacts.
- Update `docs/plan/PROGRESS-REPORT.md` in the same pull request as a milestone, as `CLAUDE.md` says. After the owner merges, open the docs-only closeout pull request.
