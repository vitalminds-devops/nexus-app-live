# Warehouse Usage tab: design (short)

Date: 2026-11-24. Status: approved in conversation (columns approved 2026-11-24).

## Intent

A **Usage** tab in Warehouse, between Movements and Recoveries, so staff can see where materials went: which job order, which customer, which crew. Today Movements shows that stock left as "Usage" but not where to. Encoding stays on the job order (UI-3). The tab's one action is **Undo usage** (added 2026-11-24, see below).

**For:** inventory staff checking crew consumption ("what did Crew Alpha use this week", "where did these meters of drop cable go"), anyone tracing one unit ("which customer has modem X"), and dispatch reading their crews' usage. (My proposal; the user asked for my take and approved it.)

## Goals / non-goals / anti-goals

- Goals: list usages one row per job order, filterable by material, crew, date range, JO number or serial; see each usage's material lines in a side panel.
- Non-goals: encoding or reversing usage (UI-3 job order), totals, cost, Excel export (Phase 7 reports).
- Anti-goals: no sums across different units; no invented numbers; no hard delete (CLAUDE.md); no action other than Undo usage.

## Undo usage (user decisions, 2026-11-24)

- Undo uses the existing reversal (`POST /job-orders/:id/usage/reverse`): the usage record stays, marked Reversed (hidden unless "Show reversed"), and reversal movements keep the ledger whole. To the user it reads as "undo".
- **Scope: the whole usage** of that job order, every line at once (user's answer). No single-line undo.
- **Items go back where they came from** (user's answer): the location they were drawn from, usually the crew. Serials return to `GOOD` there, reel meters and bulk quantities are added back, a replaced modem goes back to `INSTALLED` at the customer. The job order's "materials encoded" mark and its modem/bundle-box serial links are cleared so it can be encoded again. (Existing API behaviour.)
- **Who: unchanged rule** (user's answer): `USAGE` U — SUPER_ADMIN, ADMIN, INVENTORY_STAFF, DISPATCH. VIEWER can't.
- **Confirm + required reason** (user's answer): the dialog states what returns where ("Return 3 materials to Crew Alpha and reopen ACT-… for encoding?") and asks for a reason (1–500 characters). The reason is stored on the usage.
- API change: new nullable column `usages.reversal_reason` (`prisma migrate`); `POST /job-orders/:id/usage/reverse` takes `{ reason: string }` (required, trimmed, 1–500); the list and `GET /job-orders/:id/usage` return `reversalReason`. Existing e2e callers send a reason.
- When the API refuses (a serial changed since, "reverse by hand"), the dialog shows the API message and nothing changes.

## Approaches

- **A. New `GET /usages` list (picked).** One row per usage with its lines; all filters on the server; honest paging.
- B. Reuse `GET /stock/movements` and group in the browser. Rejected: paging counts movements, so a job's lines split across pages, and the search/date/reversed filters would need new movement filters anyway.
- Loading each job order's usage one by one: rejected, can't answer "what did a crew use this week".

## API: `GET /usages`

- Permission `USAGE` R (ADMIN, SUPER_ADMIN, INVENTORY_STAFF, DISPATCH RCU; VIEWER R). Tenant via `tenantRead(user, q.tenantId)` like the other warehouse reads.
- Query: `materialId?`, `locationId?` (the crew/location the stock came from, `usages.location_id`), `from?`/`to?` (days, `YYYY-MM-DD`, tenant timezone, inclusive; applied to `usages.created_at`), `q?` (case-insensitive: JO number contains, or exact serial number on one of its lines), `includeReversed?` (default false: `reversed_at IS NULL`), `after?` (cursor = last usage id), `limit?` (default 25, max 200). Newest first (`id desc`).
- `materialId` keeps usages that have a line of that material.
- Each row: usage fields (`id`, `createdAt`, `remarks`, `reversedAt`), `jobOrder { id, joNumber, type, customer { firstName, lastName, accountNumber } }`, `location { name }`, `createdBy` and `reversedBy` names, and `lines`: its `stock_movements` with `source_type = 'USAGE'` and type `USAGE` or `PULL_OUT` (the replaced modem, quantity 0), each with material code/description/unit, `serial.serialNo`, `reel.reelNo`, `quantity`. Reversal movements are not lines.
- Tests (Vitest e2e, `warehouse.e2e-spec.ts`): each filter; reversed hidden by default and shown with the flag; serial and JO search case-insensitive; a replaced-modem line appears; tenant isolation; SUPER_ADMIN without `tenantId` → 400; a role without USAGE read (e.g. SALES_AGENT) → 403.

## Web: `/warehouse/usage`

- Tab bar: Setup · Stock · Serials & reels · Deliveries · Movements · **Usage** · Recoveries (shown when `can(me,'USAGE','R')`).
- Header "Usage", line "What each job order used, by crew." Filters: material, crew (location), date from–to, search "Search JO or serial…", "Show reversed" checkbox. Filters live in the URL like Movements.
- Columns (approved): Date (tenant timezone) · Job order (number, type below in grey; links to the job order) · Customer (name, account no. below) · Crew · Used ("3 materials · 1 serial") · Encoded by · Status (Reversed badge, only when Show reversed is on). With a material picked, an extra column after Used named by its code: quantity with unit, plus serial/reel numbers in mono.
- Side panel on row click (sheet below 1024 px): one line per material — material, serial/reel (mono), quantity with unit; a replaced modem as its own line "replaced <serial>, returned as defective"; then remarks, encoded by and when, reversed by and when.
- Phone: Date, Job order, Customer, Used stay; Crew, Encoded by, Status move to the panel.
- Previous / Next paging (`CursorPager`), error state with Retry, empty state, skeleton; existing warehouse parts (`Qty`, `LoadError`, `MaterialLocationFilters`, `useWarehouseQuery`).
- Job order link: to the UI-3 job order screen from `main` (`/job-orders` with that JO opened); the builder checks how that page opens a JO.

- Side panel action: **Undo usage** (outline, destructive tone) at the bottom of the panel, shown when the usage is not reversed and `can(me, 'USAGE', 'U')`. Opens the confirm dialog above; on success the list and stock queries refresh, the panel shows the usage as Reversed with its reason, and a toast says "Usage undone. Items returned to <location>."
- Reversed usages show "Reversed by <name> on <date>: <reason>" in the panel.

## Docs

`WEB-UI.md` UI-4 row and `MIGRATION-PLAN.md` Phase 4: Usage tab built, new route `GET /usages`.

## Left to the builder

Exact copy for empty states; Prisma query shape; how the date range converts to UTC bounds (use the tenant timezone, as reports do).
