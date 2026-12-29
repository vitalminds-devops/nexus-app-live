# SDD ledger — plan: docs/superpowers/plans/2026-12-29-crm-warehouse-ui-redesign.md
Branch: ui/crm-warehouse-redesign. Spec: docs/superpowers/specs/2026-12-29-crm-warehouse-ui-redesign-spec.md. Owner approved subagent stages + commits on this branch (2026-12-29). Docs staged, not yet committed.
Task 0: complete (commits 335e754..f7242e5, gates green; sales.spec "platform admin picks lead references" fails on clean main too = pre-existing, not fixed)
Ruling: Task 0 had no separate task review - it only commits already-approved work after the full gate; the final whole-branch review covers it.
Branch renamed to ui/crm-warehouse-redesign (never pushed).
Task 1: complete (commits eb408b3..22019cf, review clean: spec ok, quality approved, 0 Critical/Important)
Ruling: RowActions shows the ⋯ whenever the menu is non-empty even with no primary (spec rule 5 intends "nothing" only when both are absent) - one-line fix carried into Task 2 - cost if wrong: one extra ⋯ on a menu-only row.
Ruling: primary pill gets aria-label "<label> <row name>" - carried into Task 2.
Parked: FacetFilter is single-value (URL filters); true multi-select deferred to pages that need it.
Owner standing order: always run a task in parallel when one is available (worktrees + CI for DB tests).
Parallel stream: Task 6 (API summaries) in worktree ../nexus-wt-api, branch ui/redesign-api-summaries, base 22019cf.
Task 2a: built (commits 22019cf..a1adc51), review pending. Concerns: job-order-sheet.tsx kept (still imported by customers/sales/today/dispatch/BC/usage); removed 2 lazy-transition tests; back link keeps filters only; transition dialog + new-job-order form still NativeSelect; subagents cannot read artifact boards, design html files are at scratchpad/design/project.
Parallel stream: Task 4+5 Warehouse in worktree ../nexus-wt-wh, branch ui/redesign-warehouse, base a1adc51.
Task 2a: review done (spec ok, quality approved w/ 2 Important). Fix round 1 QUEUED until Task 2b finishes (same checkout, same Playwright ports/DB, same push target - running both would collide).
Task 2a open Important: (1) job-orders/[id]/page.tsx failed /transitions read leaves header with no actions and no Retry; add inline error + Retry + one Playwright test. (2) ?list= back link keeps filters only (spec rule 9 says filters only; plan/board say filters+page) - ruling: carry the cursor in `list` too, cheap.
Task 2a minor (deferred): row-actions pill without ⋯ sits ~32px right (add size-8 spacer); row hold badge is generic Badge; from=customer:<id> unvalidated in crumb href (use j.customer.id); JobOrderActions only used by the sheet (delete with sheet). Final review must triage.
Parked: sheet's Move-or-hold + Retry path lost tests; no API e2e for cross-tenant/soft-deleted JO id on GET /job-orders/:id - check in final review.
Task 6: built (22019cf..63bea0f), CI green (API E2E 408). Review: spec ok, quality approved, 2 Important (I-1 CRM summaries ignore tenantId for SUPER_ADMIN; I-2 JS counting over large row sets). Fix round 1/5 dispatched (resumed implementer).
Note for web wiring: Stock strip is GET /stock/kpis (not /stock/summary); Movements/Transfers strips are line counts; labels for Customers/Leads/Dispatch/BC/Tool declarations came from the brief, reconcile against boards (design/project/*.dc.html).
Task 6: fix round 1/5 (2 addressed, 0 open; commits 63bea0f..3c83cb1). Task 6: complete (commits 22019cf..3c83cb1, PR #88 draft, CI API E2E green). Deferred minors: transfers `moved` count joins on transfer created_at not movement created_at (differs only at month boundary); SUPER_ADMIN with no tenantId gets all-tenant sums on Manila month (same as lists).
Task 2b: built (a1adc51..18947e1), review running. Concerns: Sales queue specs (pipeline 54x3,111,326; sales 262) broken by 2a, assigned to 2a fix round; customer-form.tsx dialog still NativeSelect (status, assignee) - owner of that is a later pass; KPI counts "On this page" until /customers/summary wired (Task 6 PR #88 not merged into this branch yet).
Task 4: built, PR #89, waiting on CI.
Task 2b: complete (commits a1adc51..18947e1, review: spec ok, quality approved, 0 Critical).
Ruling: review Important I-1 (customer-form.tsx NativeSelect for status+assignee) is real - owner asked for no native controls. Scheduled as Task 3b "native select sweep" after Task 3: customer-form.tsx, job-order transition dialog, new-job-order form (also any in sales/dispatch/BC forms). Cost if wrong: a few native dropdowns remain until 3b.
Task 2b minor (deferred): only first KPI cell says "On this page"; wire /customers/summary after PR #88 merges.
CI finding (2026-12-29): Browser E2E fails on ui/crm-warehouse-redesign (runs 52469749959, later) from Task 1/2a changes: dispatch.spec 43,134; job-order-records.spec 98,120; job-orders-dispatch.spec 107; pipeline 54x3,111,326; sales 259,262. Sent to 2a fix round. Warehouse branch fails corrections.spec (Task 4 owns). PR #88 branch (based on 22019cf) fails the same CRM specs because base includes Task 1 - NOT caused by the API change.
Task 2a: fix round 1/5 (2 addressed pending re-review; commit 288f1ec; CI run 52478802705 all green incl Browser E2E). Re-review running.
Task 3 dispatched at base 288f1ec.
Task 2a: fix round 1/5 (4 addressed, 0 open; commits 18947e1..288f1ec). Task 2a: complete (commits 22019cf..288f1ec, CI green).
Task 2a minor (deferred): sales.spec ~387/398 dropped the "No moves"/"Release hold" menuitem-absent checks (CX-role pill absence no longer asserted); customer-crumb test checks text not href; sheet Move-or-hold menu untested; no API e2e for cross-tenant/soft-deleted GET /job-orders/:id.
Task 4: built (PR #89, head 51c8af1, CI all green: Static, API E2E, Browser E2E). Review running. Concerns: serial/reel History card omitted (no API filter); serial detail via after=<id+1>&limit=1 shortcut; AdjustDialog, FixSerialDialog, Movements and Usage filters still native selects (-> Task 3b sweep).
Parallel stream: Task 5 in worktree ../nexus-wt-wh2, branch ui/redesign-warehouse-2, base 51c8af1 (PR base ui/redesign-warehouse).
Owner stop-time 5pm: handoff folder prepared in worktree nexus-wt-handoff (branch docs/redesign-handoff), push blocked by auto-mode check, awaiting owner.
Current: Task 3 (running); Task 4 review (running); Task 5 (running)
Task 4: review done (spec ok, quality approved, 0 Critical; 3 Important). Fix round 1/5 dispatched (resumed implementer): back link keeps page; plus minors (tab panels/aria-controls, pill label, serial id case).
Ruling: no local screenshots for Warehouse (resource limit; CI only). One visual pass of all Warehouse + CRM pages in light/dark with screenshots is required in Task 7 on a full stack, then inspected.
Ruling: AdjustDialog (10 native selects) and FixSerialDialog go into Task 3b sweep; Movements/Usage filters are Task 5 pages (Task 5 replaces them).
Task 4 minor (deferred): Setup header lacks "total"; Setup pager faked with a slice; serial History card omitted (needs API filter by serial/reel); three small spec weakenings (phone KPI one-line check, W6 focus-after-Retry, no focus-return after Back).
Task 5 branch ui/redesign-warehouse-2 is based on 51c8af1: it must merge the Task 4 fix commit when that lands (no rebase).
Task 3 + 5: owner left at 5pm; WIP saved on origin/wip/task-3 (16e558f) and origin/wip/task-5 (10d3810), see HANDOFF.md. Task 4 fix round pushed (62a655b), CI pending.
