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
Built, CI green, review pending when written: Task 4 (Warehouse shell, Stock, Serials & reels, Setup; PR #89, head 51c8af1).
In flight when written: Task 3 (Sales, Dispatch, Business Center, on `ui/crm-warehouse-redesign`) and Task 5 (the other seven Warehouse pages, branch `ui/redesign-warehouse-2`, PR base `ui/redesign-warehouse`). Whatever those pushed is on GitHub; whatever they had not pushed is lost, so re-dispatch from the plan if the branch has no commit for them.
Not started: Task 3b (replace remaining native selects: `customer-form.tsx`, job order transition dialog, new-job-order form, Adjust and Fix serial dialogs, Movements and Usage filters), Task 7 (progress report, final review).
Branch order to land (owner merges, not Claude): #88 (API) and #89/#90 (Warehouse) into `ui/crm-warehouse-redesign`, then wire the KPI strips to the real summary endpoints, then Task 3b, then Task 7.

Check `git log origin/<branch>` and the PR check results first: an in-flight task may have pushed after this was written. Trust git and CI over this file.

## Unfinished work saved on WIP branches (written 16:55)

Both are real, unreviewed, partly unverified. Continue on them, do not start over.

- `origin/wip/task-3` (commit 16e558f, based on 288f1ec): Task 3.
  - Built, lint and typecheck clean: Sales leads list restyle (KPI strip, Status facet, pill plus menu), lead page `/sales/leads/[id]`, lead dialogs moved to `components/lead-dialogs.tsx`, Close deal pill grey until plan and KYC valid. Dispatch board as one table per municipality (drag reorder, Crew facet, Assign crew / Record result pill, Change crew and Set group in the menu), crews table and `/dispatch/crews/[id]`, new RecordResultDialog.
  - Not verified: a first Playwright run left failures in pipeline and sales which were edited without a re-run; a second run (pipeline, sales, dispatch, job-orders-dispatch) never finished. No screenshots.
  - Not started: Business Center record lists and detail pages (plan: one `business-center/[kind]/[id]` route plus a new `RecordTable`, leave `LogTable` alone, collections and outages use it), removing `JobOrderSheet` from Business Center pages, progress report line, CI watch.
  - Known workarounds: the API has no read-by-id for crews or Business Center records and the task may not change the API, so the crew page finds the crew in the crews list and Business Center pages walk list pages. Consider a small API task (read-by-id endpoints) instead. `job-order-sheet.tsx` cannot be deleted yet: `warehouse/usage` and `today` import it and `job-orders/[id]` uses its `JobOrderPanels`.
  - To land it: branch from it, run the specs in groups, fix, push to `ui/crm-warehouse-redesign` through a draft PR so CI runs, then review.
- `origin/wip/task-5` (commit 10d3810, based on `ui/redesign-warehouse` 51c8af1): Task 5 Warehouse pages 2 to 8. Read the commit body for what is done and broken. It does not include Task 4's later fix commit 62a655b: merge `origin/ui/redesign-warehouse` into it (no rebase).
Newer WIP commits may exist on both branches: check `git log origin/wip/task-3 origin/wip/task-5`.

## Task numbering (the plan and the ledger use these)

Plan tasks 0 to 7. Task 2 was run as 2a (job orders) and 2b (customers). Added later, not in the plan text: **Task 3b** (native select sweep) and **Task 6b** (wire the KPI strips to the Task 6 summary endpoints, after PR #88 is merged). Task 7 is the progress report plus the final fresh-context review, run last. A task "brief" is just the plan header (Global Constraints) plus that task's section; the superpowers skill's `scripts/task-brief` builds it, but you can also hand the subagent the plan path and the task number.

## Where files are (this note wins over the spec and plan wording)

- Design boards: `docs/superpowers/handoff/design-boards/*.dc.html`. The spec and plan point at a scratchpad path and the Claude Design artifact; ignore those, they do not exist on another machine and subagents cannot read the artifact. Give subagents the board folder path instead.
- The superpowers skill scripts (`task-brief`, `review-package`, `sdd-workspace`) come with the superpowers plugin, not from this repo. Their location depends on the plugin install; find them under the plugin's `skills/subagent-driven-development/scripts`. The ledger workspace (`.superpowers/sdd/<plan>/`) is git-ignored: rebuild it from `ledger-snapshot.md`.
- Per-task reports and reviews from the first machine are gone (git-ignored). The ledger lines summarize every review result and deferred minor.

## Permissions and pushing

CLAUDE.md says agents do not merge PRs and do not push to `main`. The owner approved (2026-12-29) pushing the stream branches and opening draft PRs against `ui/crm-warehouse-redesign` so CI can run the browser and API tests, because tests do not run locally. That approval covers those branches; a brand new branch still needs the owner's OK. Never merge; never push `main`.

## What to check first on resume

`git fetch --all` then `git log origin/<branch>` for `ui/crm-warehouse-redesign`, `ui/redesign-warehouse`, `ui/redesign-warehouse-2`, `ui/redesign-api-summaries`, and `gh pr list` / `gh pr checks <n>`. If `origin/ui/redesign-warehouse-2` does not exist, Task 5 was never pushed and must be re-dispatched from the plan (its base is `ui/redesign-warehouse`). If `ui/crm-warehouse-redesign` has no Sales/Dispatch/Business Center commits after `288f1ec`, Task 3 must be re-dispatched. Task 4 may have a fix-round commit after `51c8af1` (back link keeps the list page); Task 5's branch must merge it (no rebase). PR numbers: #87 main redesign, #88 API, #89 Warehouse part 1; Task 5's PR number is whatever `gh pr list` shows.

## Set up at home

1. Clone `https://github.com/vitalminds-devops/nexus-app-live.git`, then `git fetch --all`, `git switch ui/crm-warehouse-redesign`.
2. Node 24 and pnpm. `pnpm install`, then `pnpm --filter @nexus/shared --filter @nexus/verifi-shared build`, then `pnpm --filter @nexus/api db:generate`.
3. Claude Code with the `superpowers` plugin (the plan uses `superpowers:subagent-driven-development`).
3b. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local` as CLAUDE.md says, with your own local values. The plan's remark that credentials are "already in apps/api/.env" only applied to the first machine.
4. **Tests run in GitHub CI.** The shared test database `nexus_test` is on the office network and its credentials are not in git; do not copy them over. Locally run only `pnpm lint`, `pnpm typecheck`, `pnpm test:governance`. Push and read `gh pr checks` / `gh run view --log-failed` for Playwright and API e2e. If you want local Playwright, point `TEST_DATABASE_URL` at your own throwaway Postgres (never the shared one, never a real one: tests truncate it).
5. `gh auth login` for the repo.

## How to resume

Tell Claude: "Resume the CRM/Warehouse UI redesign from `docs/superpowers/handoff/HANDOFF.md`, using superpowers subagent-driven-development." It should recreate the ledger from `ledger-snapshot.md` at `.superpowers/sdd/2026-12-29-crm-warehouse-ui-redesign/progress.md` (the workspace is git-ignored), run `scripts/task-brief` for the next task, and continue with: implementer subagent per task, review, fix loop, push, CI. Owner standing order: run tasks in parallel (separate worktrees, CI for DB tests) whenever one is available.

Rules that bind every task are in the plan header and CLAUDE.md: official shadcn Radix Nova only, never edit `components/ui/*`, no `ui-governance.json` changes, no native controls, status shown as glyph plus text, row actions as an outlined pill plus a ⋯ menu (no ⋯ when empty, no "View details" item; the row click opens the detail page), server enforces business rules.

## Owner preferences (they do not travel with the session)

- Run tasks in parallel whenever one is available: one git worktree and one branch per stream, draft PR with base `ui/crm-warehouse-redesign` (or the stream it builds on), CI for the database-backed tests. At most two or three streams: the machine is resource-limited.
- Never commit to or merge into `main`. Never merge a PR (the owner does). Do not push to a branch the owner has not seen before; a new docs or stream branch needs their OK.
- Subagents: pick an explicit model per dispatch, one implementer per task, a separate reviewer after each, a fix loop of at most five rounds, ledger lines after each step. Never stop processes you did not start.
- Say an artifact was "created" or "updated", never "published".
- Keep replies short and plain; start status updates with the task board.
- Never put credentials (test database, staging logins) in git, memory or prompts.

## Open items for the final review

- KPI strips on rebuilt pages show "On this page" counts. Wire them to the Task 6 endpoints after PR #88 merges (Stock strip is `GET /stock/kpis`; Movements and Transfers strips are line counts; labels for Customers, Leads, Dispatch, Business center and Tool declarations came from the brief, reconcile with the boards).
- Deferred minors are listed in the ledger snapshot (sheet's Move-or-hold menu has no test; removed Sales menuitem-absent assertions; no API e2e for cross-tenant or soft-deleted `GET /job-orders/:id`; transfers `moved` count joins on the transfer's date).
- Known failure that also fails on `main`: `sales.spec.ts` "a platform admin picks lead references from the prospect's tenant".
- Owner questions with defaults are at the end of the spec (primary button ink, technician tool declaration form not designed, date presets only, serial history query, entry components kept, Business Center KPI wording).
- Update `docs/plan/PROGRESS-REPORT.md` at the milestone (Task 7).
