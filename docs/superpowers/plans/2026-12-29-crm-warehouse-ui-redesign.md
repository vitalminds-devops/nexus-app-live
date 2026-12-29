# CRM + Warehouse UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (one fresh subagent per task, a fresh review before the next) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Build the approved CRM and Warehouse designs into `apps/web` with working functions, one verified stage at a time.

**Architecture:** Shared presentational pieces first (row actions, KPI strip, detail-page header, status glyph), then each area's list + detail pages built only from those pieces and official shadcn primitives. KPI numbers come from small tenant-scoped summary endpoints added last. Every stage ends committed on the branch.

**Tech Stack:** Next.js App Router, Tailwind v4, shadcn Radix Nova, NestJS + Prisma, Vitest (API e2e on PostgreSQL), Playwright (web).

**Spec:** `docs/superpowers/specs/2026-12-29-crm-warehouse-ui-redesign-spec.md` (rules + per-page notes) and the design artifact it links (read a page's board before building it).

## Global Constraints

- Branch `ui/crm-inventory-warehouse-style`; never commit to or merge into `main`; never push without the owner asking.
- Official shadcn only; never edit `apps/web/src/components/ui/*`; new primitives only via the documented procedure with `components.provenance.json` updated in the same commit; never touch `apps/web/ui-governance.json`. If a task needs a new primitive or an exception, stop and report to the owner.
- No native controls (select, checkbox, date input): use shadcn Select/Checkbox/Calendar-popover; replace the existing `NativeSelect` on every page you restyle.
- Every endpoint guarded (`@Roles()`), tenant-scoped, soft deletes only; business rules stay on the server.
- API is ESM (relative imports end in `.js`). Test DB `nexus_test` is the e2e DB (credentials already in `apps/api/.env`, never print them). Never run `db:migrate` against `TEST_DATABASE_URL`; the Playwright runs use `E2E_API_PORT=3110 E2E_WEB_PORT=3111`; do not stop processes you did not start (`node stub.mjs` holds 3100/3101).
- Gate for every task before its commit: `pnpm lint`, `pnpm typecheck`, `pnpm test:governance`, the Playwright specs for the pages touched (light and dark screenshots inspected, keyboard focus checked), and API e2e for any API change. Record real results only.
- Do not carry a legacy defect listed in `docs/audit/*/TECHNICAL-DEBT.md` into a rebuilt page.

## Review Focus

- A row whose menu would be empty must not render `⋯` (closed job orders, reels, reversed deliveries, undone usages): test it.
- Row click and keyboard: the main column is a focusable link; Enter opens the detail; clicking the pill or `⋯` must not also open the detail.
- Detail route for an id from another tenant or a soft-deleted record returns not-found (API test), never data.
- Unit mixing: a KPI never sums across units (Stock strip is serialized units only).
- Back link from a detail page restores the list's filters and page.
- Disabled primary (grey) pills are `aria-disabled` and ignore Enter/click while invalid.

---

### Task 0: Baseline checkpoint

**Files:** none new.

- [ ] **Step 1:** Run the full gate (see Global Constraints) on the current uncommitted job-orders work (stage tracker, KPI cards, facet filter, `/job-orders/new`, breadcrumb, `allowedMoves`, pager restyle). Fix only real failures this work caused. `sales.spec.ts` "a platform admin picks lead references from the prospect's tenant" failed before this work started: run it on a clean `main` worktree to classify it, and report (do not fix) if it is pre-existing.
- [ ] **Step 2:** `git add -A` the work listed in `git status` and `git commit -m "feat(web): job orders list, stage tracker, KPI strip, new job order page"`.
- Expected: gates green except any classified pre-existing failure; one commit on the branch.

### Task 1: Shared building blocks

**Files:**
- Create: `apps/web/src/components/row-actions.tsx`, `kpi-strip.tsx`, `detail-header.tsx`, `status-glyph.tsx`, `list-toolbar.tsx`
- Modify: `apps/web/src/components/facet-filter.tsx` (multi-option check list + "Clear filter"), `kpi-cards.tsx` (replace by `kpi-strip.tsx`, delete when unused)
- Test: `apps/web/e2e/shared-blocks.spec.ts` (renders a fixture route under `apps/web/src/app/(app)/_fixtures/` only if the repo already has one; otherwise test through the Job orders page)

**Interfaces:**
- Produces: `RowActions({ primary?: { label: string; onSelect: () => void; destructive?: boolean; disabled?: boolean }, menu?: { label: string; onSelect: () => void; destructive?: boolean }[] , name: string })` renders pill + `⋯` (aria-label `Actions for ${name}`), hides `⋯` when `menu` is empty, stops click propagation.
- Produces: `KpiStrip({ items: { icon: LucideIcon; label: string; value: string | number; unit?: string; note: string }[] , loading?: boolean })`.
- Produces: `DetailHeader({ crumbs: { label: string; href?: string }[]; title: ReactNode; mono?: boolean; status?: ReactNode; meta?: ReactNode[]; actions?: ReactNode })` using the shadcn `Breadcrumb`.
- Produces: `StatusGlyph({ shape: "check" | "triangle" | "return" | "dash" | "x" | "circle" | ..., tone: "success" | "warning" | "danger" | "neutral", children: string })`; shape and text always together.
- Produces: `ListToolbar({ search?: { value; onChange; placeholder }, facets: ReactNode })`.

- [ ] **Step 1:** Write `shared-blocks.spec.ts` asserting: `RowActions` shows the pill and `⋯`; with an empty menu there is no `⋯`; Enter on the pill fires `onSelect` once and does not open the row; `KpiStrip` renders four cells and no card borders between cells other than hairlines; `StatusGlyph` always renders text.
- [ ] **Step 2:** Run `pnpm --filter @nexus/web test:browser -g "shared blocks"` (expected FAIL, components missing).
- [ ] **Step 3:** Implement the five components from shadcn `Button`, `DropdownMenu`, `Breadcrumb`, `Popover`/`Command` or `DropdownMenuCheckboxItem` (facet), `Input`. Colours only through tokens in `globals.css`.
- [ ] **Step 4:** Run the spec and `pnpm test:governance` (expected PASS).
- [ ] **Step 5:** Commit `feat(web): shared row actions, KPI strip, detail header, status glyph`.

### Task 2: Job orders and Customers

**Files:**
- Create: `apps/web/src/app/(app)/job-orders/[id]/page.tsx`, `apps/web/src/app/(app)/customers/[id]/page.tsx`
- Modify: `job-orders/page.tsx`, `components/job-order-queue.tsx`, `customers/page.tsx`, `components/job-order-sheet.tsx` (reuse its panels inside the page; delete the sheet once unused), `crews-panel`/customer panel files as found
- Test: `apps/web/e2e/job-orders-dispatch.spec.ts`, `e2e/new-job-order.spec.ts`, `e2e/customers-detail.spec.ts` (new)

**Interfaces:**
- Consumes: Task 1 blocks; `GET /job-orders?…` (list returns `allowedMoves`), existing job order, SAR, dispatch and call endpoints.
- Produces: routes `/job-orders/<id>` (tabs Overview, Dispatches, Calls, Files, SAR) and `/customers/<id>` (tabs Overview, Job orders, KYC); breadcrumb from a customer: `Customers › Name › JO-…` via `?from=customer:<id>`.

- [ ] **Step 1:** Extend the Playwright specs: row click opens `/job-orders/<id>`; primary pill performs the next move (Dispatch, Return, Verify per `allowedMoves`); closed rows show no `⋯`; Customers "New job order" pill goes to `/job-orders/new?customerId=`; detail breadcrumb back keeps the filters.
- [ ] **Step 2:** Run them (expected FAIL).
- [ ] **Step 3:** Build the two detail pages from the artifact boards `JobOrderDetail` and `CustomerDetail`; restyle both lists (Status facet, KPI strip from list-derived counts until Task 7); replace the `?open=` sheet behaviour with navigation; keep `Put on hold` / `Cancel` dialogs.
- [ ] **Step 4:** Run the specs, `pnpm lint && pnpm typecheck && pnpm test:governance`, inspect light/dark screenshots (expected PASS).
- [ ] **Step 5:** Commit `feat(web): job order and customer detail pages, restyled lists`.

### Task 3: Sales, Dispatch, Business Center

**Files:**
- Create: `app/(app)/sales/leads/[id]/page.tsx`, `app/(app)/dispatch/crews/[id]/page.tsx`, `app/(app)/business-center/<tab>/[id]/page.tsx`
- Modify: the three area pages and their components under `components/business-center/`, `dispatch-board.tsx`, `crews-panel.tsx`
- Test: `e2e/pipeline.spec.ts`, `e2e/sales.spec.ts`, `e2e/job-orders-dispatch.spec.ts`, `e2e/business-center.spec.ts` (extend or create)

**Interfaces:** Consumes Task 1 blocks and Task 2 job order route. Produces the three detail routes (BC reuses one layout for all six record types).

- [ ] **Step 1:** Add Playwright cases per area: row click opens the detail; Close deal pill is grey until plan and KYC file are valid; Dispatch Assign crew / Record result pills; BC six sub-pages list and open.
- [ ] **Step 2:** Run (expected FAIL).
- [ ] **Step 3:** Build from boards `Sales`, `Dispatch`, `BusinessCenter`, `RecordDetails`. Keep all existing dialogs and server calls.
- [ ] **Step 4:** Full gate (expected PASS; the known `sales.spec.ts` failure stays classified).
- [ ] **Step 5:** Commit `feat(web): sales, dispatch and business center detail pages, restyled lists`.

### Task 4: Warehouse shell, Stock, Serials & reels, Setup

**Files:**
- Modify: `app/(app)/warehouse/layout.tsx` (tab row), `page.tsx` (Stock), `serials/page.tsx`, `setup/page.tsx`
- Create: `app/(app)/warehouse/stock/[id]/page.tsx`, `app/(app)/warehouse/serials/[id]/page.tsx`, `app/(app)/warehouse/reels/[id]/page.tsx`
- Test: `apps/web/e2e/warehouse-*.spec.ts` (the existing warehouse browser tests; run via `pnpm test:browser`)

**Interfaces:** Consumes Task 1 blocks, `useRefs`, `useWarehouseQuery`. Produces the three detail routes.

- [ ] **Step 1:** Update the warehouse browser tests: filters work, row pills (`Adjust stock`, `Fix serial`, `Set remaining`), Write off only on Good, Restore only on Defective, Setup deactivate/reactivate, Setup dialog Save disabled until required fields valid.
- [ ] **Step 2:** Run `pnpm test:browser` (expected FAIL on the changed expectations).
- [ ] **Step 3:** Build from boards `Stock`, `StockDetail`, `SerialsReels`, `SerialDetail`, `Setup`; replace every `NativeSelect` with shadcn `Select`; remove the Stock side panel.
- [ ] **Step 4:** `pnpm test:browser` + full gate (expected PASS).
- [ ] **Step 5:** Commit `feat(web): warehouse shell, stock, serials and setup`.

### Task 5: Warehouse Deliveries, Transfers, Movements, Usage, Recoveries, Tool declarations, Overview

**Files:**
- Modify: the seven warehouse pages; `components/warehouse/delivery-sheet.tsx`, `transfer-sheet.tsx`, `undo-usage.tsx` (content moves into detail pages)
- Create: `warehouse/deliveries/[id]/page.tsx`, `warehouse/transfers/[id]/page.tsx`, `warehouse/usage/[id]/page.tsx`, `warehouse/tool-declarations/[id]/page.tsx`; restyle `deliveries/new` and `transfers/new` into tabbed pages (keep `serial-entry.tsx`, `unit-picker.tsx`)
- Test: `apps/web/e2e/warehouse-*.spec.ts`

**Interfaces:** Movements Source links target `/warehouse/deliveries/<id>`, `/warehouse/transfers/<id>`, `/job-orders/<id>`.

- [ ] **Step 1:** Cases: Deliveries pill Upload, Reverse red in menu, reversed rows no actions; Transfers no actions column and Save grey until From != To; Movements Source link navigation; Usage Undo pill hidden when undone; Overview period pill changes usage; exceptions card hidden without Reports access.
- [ ] **Step 2:** Run (expected FAIL).
- [ ] **Step 3:** Build from boards `Deliveries`, `DeliveryDetail`, `NewDelivery`, `Transfers`, `TransferDetail`, `NewTransfer`, `Movements`, `Usage`, `UsageDetail`, `Recoveries`, `ToolDeclarations`, `ToolDeclarationDetail`, `Overview`.
- [ ] **Step 4:** `pnpm test:browser` + full gate (expected PASS).
- [ ] **Step 5:** Commit `feat(web): warehouse deliveries, transfers, movements, usage, recoveries, tools, overview`.

### Task 6: KPI summary endpoints and the Movements Type filter

**Files:**
- Modify: the API services/controllers for job orders, customers, leads, dispatch, warehouse (stock/deliveries/transfers/usage/recoveries/tool declarations); `packages/shared` types
- Test: `apps/api/test/*-summary.e2e-spec.ts`

**Interfaces:** Produces `GET /<area>/summary` returning the strip's numbers (counts and per-unit sums), tenant-scoped, role-guarded; `GET /stock/movements?type=`. Web strips switch from list-derived counts to these.

- [ ] **Step 1:** e2e tests on PostgreSQL: a second tenant's rows never count; a role without access gets 403; sums are per unit; soft-deleted rows excluded.
- [ ] **Step 2:** Run `pnpm test:e2e` for the new files (expected FAIL).
- [ ] **Step 3:** Implement the endpoints and wire the strips.
- [ ] **Step 4:** `pnpm test:e2e` full + `pnpm typecheck` (expected PASS).
- [ ] **Step 5:** Commit `feat(api): summary endpoints for KPI strips; movements type filter`.

### Task 7: Close-out

- [ ] **Step 1:** Update `docs/plan/PROGRESS-REPORT.md` (status date, what changed, what was verified, remaining work) with verified results only.
- [ ] **Step 2:** Run the full gate once more and request an independent review with fresh context (`superpowers:requesting-code-review`).
- [ ] **Step 3:** Commit `docs: progress report for the CRM and warehouse UI redesign`; report to the owner; do not open or merge a pull request unless asked.
