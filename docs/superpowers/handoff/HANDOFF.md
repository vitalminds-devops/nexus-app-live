# CRM and Warehouse UI redesign: handoff (2026-12-29)

Resume this work on another machine. Everything needed is in git on GitHub. Nothing secret is in this folder.

## Where things are

| What | Where |
|---|---|
| Spec (binding) | `docs/superpowers/specs/2026-12-29-crm-warehouse-ui-redesign-spec.md` |
| Plan (Tasks 0 to 7) | `docs/superpowers/plans/2026-12-29-crm-warehouse-ui-redesign.md` |
| Run log (what is done) | `docs/superpowers/handoff/ledger-snapshot.md` (a snapshot; the live one is git-ignored at `.superpowers/sdd/2026-12-29-crm-warehouse-ui-redesign/progress.md`) |
| Approved design boards | `docs/superpowers/handoff/design-boards/*.dc.html` (plain HTML; read the script part for columns, KPI cells, tabs, menu items, copy). Also in the Claude Design artifact `6ea1a639-b09d-457e-b6ee-5e9052d77c71`. |
| Main redesign branch | `ui/crm-warehouse-redesign` (draft PR #87) |
| API summary endpoints | `ui/redesign-api-summaries` (draft PR #88, based on the main branch at 22019cf) |
| Warehouse part 1 | `ui/redesign-warehouse` (draft PR #89, includes a merge of the main branch) |
| This handoff | `docs/redesign-handoff` (docs only; fold into the main redesign branch or drop it) |

Nothing is merged. Never commit to `main`, never merge a PR without the owner (CLAUDE.md).

## State when this was written

Done and reviewed: Task 0 (job orders list), Task 1 (shared blocks), Task 2a (job orders detail page, fix round done, CI green on 288f1ec), Task 2b (Customers), Task 6 (API KPI summaries, CI green).
In flight on the work machine when this was written: Task 3 (Sales, Dispatch, Business Center) and Task 4 (Warehouse shell, Stock, Serials & reels, Setup; CI was being fixed).
Not started: Task 3b (replace remaining native selects: `customer-form.tsx`, job order transition dialog, new-job-order form), Task 5 (the other seven Warehouse pages), Task 7 (progress report, final review).

Check `git log origin/<branch>` and the PR check results first: an in-flight task may have pushed after this was written. Trust git and CI over this file.

## Set up at home

1. Clone `https://github.com/vitalminds-devops/nexus-app-live.git`, then `git fetch --all`, `git switch ui/crm-warehouse-redesign`.
2. Node 24 and pnpm. `pnpm install`, then `pnpm --filter @nexus/shared --filter @nexus/verifi-shared build`, then `pnpm --filter @nexus/api db:generate`.
3. Claude Code with the `superpowers` plugin (the plan uses `superpowers:subagent-driven-development`).
4. **Tests run in GitHub CI.** The shared test database `nexus_test` is on the office network and its credentials are not in git; do not copy them over. Locally run only `pnpm lint`, `pnpm typecheck`, `pnpm test:governance`. Push and read `gh pr checks` / `gh run view --log-failed` for Playwright and API e2e. If you want local Playwright, point `TEST_DATABASE_URL` at your own throwaway Postgres (never the shared one, never a real one: tests truncate it).
5. `gh auth login` for the repo.

## How to resume

Tell Claude: "Resume the CRM/Warehouse UI redesign from `docs/superpowers/handoff/HANDOFF.md`, using superpowers subagent-driven-development." It should recreate the ledger from `ledger-snapshot.md` at `.superpowers/sdd/2026-12-29-crm-warehouse-ui-redesign/progress.md` (the workspace is git-ignored), run `scripts/task-brief` for the next task, and continue with: implementer subagent per task, review, fix loop, push, CI. Owner standing order: run tasks in parallel (separate worktrees, CI for DB tests) whenever one is available.

Rules that bind every task are in the plan header and CLAUDE.md: official shadcn Radix Nova only, never edit `components/ui/*`, no `ui-governance.json` changes, no native controls, status shown as glyph plus text, row actions as an outlined pill plus a ⋯ menu (no ⋯ when empty, no "View details" item; the row click opens the detail page), server enforces business rules.

## Open items for the final review

- KPI strips on rebuilt pages show "On this page" counts. Wire them to the Task 6 endpoints after PR #88 merges (Stock strip is `GET /stock/kpis`; Movements and Transfers strips are line counts; labels for Customers, Leads, Dispatch, Business center and Tool declarations came from the brief, reconcile with the boards).
- Deferred minors are listed in the ledger snapshot (sheet's Move-or-hold menu has no test; removed Sales menuitem-absent assertions; no API e2e for cross-tenant or soft-deleted `GET /job-orders/:id`; transfers `moved` count joins on the transfer's date).
- Known failure that also fails on `main`: `sales.spec.ts` "a platform admin picks lead references from the prospect's tenant".
- Owner questions with defaults are at the end of the spec (primary button ink, technician tool declaration form not designed, date presets only, serial history query, entry components kept, Business Center KPI wording).
- Update `docs/plan/PROGRESS-REPORT.md` at the milestone (Task 7).
