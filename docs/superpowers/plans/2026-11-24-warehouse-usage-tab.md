# Warehouse Usage Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Usage tab in Warehouse listing what each job order used, by crew, backed by a new `GET /usages` list.

**Architecture:** One new service method + route in the existing warehouse module (Prisma `findMany` on `usages` with its job order, location, people and its `USAGE`/`PULL_OUT` movements as lines). One new web page under `app/(app)/warehouse/usage/` built from the existing warehouse parts, plus a tab entry.

**Tech Stack:** NestJS + Prisma + Vitest e2e (API, ESM, relative imports end in `.js`); Next.js 16 + shadcn/ui + Tailwind v4 + TanStack Query (web).

**Spec:** `docs/superpowers/specs/2026-11-24-warehouse-usage-tab-design.md`

## Global Constraints

- The only action on the tab is Undo usage (whole usage, reason required, items back where they came from); no encode or edit.
- Permission module `USAGE`, action `R`; tenant scope via `tenantRead(user, q.tenantId)` (SUPER_ADMIN must send `tenantId`).
- Never sum quantities across different materials' units; no totals, cost or export.
- Follow the warehouse screens' patterns: `useWarehouseQuery`, `useRefs`, `Qty`, `LoadError`, `MaterialLocationFilters`, `CursorPager`/`useCursor`/`PAGE_SIZE`, `StatusBadge`, filters in the URL (as `movements/page.tsx`), every query has an error state with Retry, clickable rows hold a real button.
- e2e command: `cd apps/api; set -a; . ./.env; set +a; pnpm exec vitest run --config ./vitest.config.e2e.ts test/warehouse.e2e-spec.ts` (truncates `nexus_test`).

## Review Focus

1. **Date range across midnight in the tenant timezone** (Asia/Manila is UTC+8): a usage encoded at 07:30 local on Nov 24 is 23:30 UTC on Nov 23 and must count as Nov 24. Pinned in Task 1 (`from/to use the tenant timezone`).
2. **A JO number search that is also a serial** (or lowercase input): either match returns the row, once. Pinned in Task 1 (`q matches JO number or serial, any case`).
3. **A reversed usage**: its reversal movements must not appear as extra lines. Pinned in Task 1 (`lines exclude reversal movements`).
4. **Material filter on a usage with several materials**: the row is returned whole (all its lines), not trimmed to the filtered material. Pinned in Task 1.
5. **SUPER_ADMIN with no tenant picked**: the layout already shows "Pick a tenant"; the page must not fire `/usages` without `tenantId`. Covered by the existing layout guard; Task 2 checks it in the browser.

---

### Task 1: `GET /usages`

**Files:**
- Modify: `apps/api/src/warehouse/warehouse.dto.ts` (new `UsagesQuery`)
- Modify: `apps/api/src/warehouse/warehouse.controller.ts`, `apps/api/src/warehouse/warehouse.service.ts`
- Test: `apps/api/test/warehouse.e2e-spec.ts` (new `describe('usage list', …)`; reuse `stockCrew`, `resolvedJo`, `resolve`, `serialId`, `reelId`, `post`, `get`, `root`, `tenantA`)

**Interfaces:**
- Produces: `GET /usages` with `@Permission('USAGE', 'R')`.
  - `UsagesQuery { materialId?: uuid; locationId?: uuid; from?: 'YYYY-MM-DD'; to?: 'YYYY-MM-DD'; q?: string (≤100, trimmed); includeReversed?: boolean (same Transform as ListReferenceQuery.includeInactive); after?: uuid; limit?: int 1–200 (default 25); tenantId?: uuid }`. Use the `DAY` regex already in warehouse.dto.ts for `from`/`to`.
  - Response row: `{ id, createdAt, remarks, reversedAt, jobOrder: { id, joNumber, type, customer: { firstName, lastName, accountNumber } }, location: { name }, createdBy: { firstName, lastName }, reversedBy: { firstName, lastName } | null, lines: { id, type: 'USAGE' | 'PULL_OUT', quantity, material: { code, description, unit: { name } }, serial: { serialNo } | null, reel: { reelNo } | null }[] }`, newest first (`id desc`), `take = min(limit ?? 25, 200)`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('usage list', () => {
  async function encoded() {
    await stockCrew();
    const jo = await resolvedJo();
    await resolve(jo);
    await post(dispatcher, `/job-orders/${jo}/usage`, { items: [
      { materialId: modem, serialId: await serialId('SN-A') },
      { materialId: cable, reelId: await reelId(), meters: 30 },
      { materialId: connector, quantity: 5 },
    ] }).expect(201);
    return jo;
  }

  it('lists usages newest first with job order, customer, crew, people and lines', async () => {
    const jo = await encoded();
    const [u] = await get(stock, '/usages');
    expect(u.jobOrder).toMatchObject({ id: jo, customer: { firstName: 'Wa', lastName: 'Rehouse' } });
    expect(u.location.name).toBe('Crew 1 van');
    expect(u.createdBy.firstName).toEqual(expect.any(String));
    expect(u.lines.map((l: any) => [l.material.code, l.quantity, l.serial?.serialNo ?? l.reel?.reelNo ?? null]).sort())
      .toEqual([['DROP-1', -30, 'R-1'], ['FC-1', -5, null], ['ONU-1', -1, 'SN-A']].sort());
  });

  it('filters by material (whole row kept), crew and q (JO number or serial, any case)', async () => {
    const jo = await encoded();
    const joNumber = (await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).joNumber;
    expect((await get(stock, `/usages?materialId=${connector}`))[0].lines).toHaveLength(3);
    expect(await get(stock, `/usages?locationId=${main}`)).toEqual([]);
    expect(await get(stock, `/usages?q=sn-a`)).toHaveLength(1);
    expect(await get(stock, `/usages?q=${joNumber.toLowerCase().slice(0, 8)}`)).toHaveLength(1);
    expect(await get(stock, `/usages?q=NOPE`)).toEqual([]);
  });

  it('hides reversed usages by default; lines exclude reversal movements', async () => {
    const jo = await encoded();
    await post(dispatcher, `/job-orders/${jo}/usage/reverse`, {}).expect(200);
    expect(await get(stock, '/usages')).toEqual([]);
    const [u] = await get(stock, '/usages?includeReversed=true');
    expect(u.reversedAt).not.toBeNull();
    expect(u.reversedBy.firstName).toEqual(expect.any(String));
    expect(u.lines).toHaveLength(3);
  });

  it('from/to use the tenant timezone', async () => {
    await encoded();
    // Asia/Manila is UTC+8: 23:30 UTC on Nov 23 is Nov 24 local.
    await prisma.usage.updateMany({ data: { createdAt: new Date('2026-11-23T23:30:00Z') } });
    await prisma.tenant.updateMany({ data: { timezone: 'Asia/Manila' } });
    expect(await get(stock, '/usages?from=2026-11-24&to=2026-11-24')).toHaveLength(1);
    expect(await get(stock, '/usages?from=2026-11-23&to=2026-11-23')).toEqual([]);
  });

  it('stays in the tenant, needs USAGE read, and a super admin names the tenant', async () => {
    await encoded();
    expect(await get(adminB, '/usages')).toEqual([]);
    await http().get('/usages').set('Authorization', root).expect(400);
    expect(await get(root, `/usages?tenantId=${tenantA}`)).toHaveLength(1);
    const agent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
    await http().get('/usages').set('Authorization', agent).expect(403);
  });
});
```

Adjust fixture names only if the file differs (`stock`, `dispatcher`, `adminB`, `main`, `crewLoc` 'Crew 1 van', customer `Wa Rehouse` exist in the file's `beforeEach`); keep the assertions.

- [ ] **Step 2: Run to verify they fail**

Run the e2e command. Expected: the five new tests FAIL with 404 on `/usages`.

- [ ] **Step 3: Implement**
  - `WarehouseService.usages(user: AuthUser, q: UsagesQuery)`: `const scope = tenantRead(user, q.tenantId)`. Date bounds: for `from`/`to`, get the UTC instants of local midnight with one raw query on the tenant row, e.g. `SELECT ($1::date::timestamp AT TIME ZONE t.timezone) AS start FROM tenants t WHERE t.id = $2` (start of `from`; start of `to + 1 day` for the exclusive end) and filter `createdAt: { gte, lt }`. `where`: scope; `reversedAt: null` unless `includeReversed`; `locationId`; `materialId` → `id in` usages that have a `USAGE`/`PULL_OUT` movement of that material (a `stockMovement.findMany({ where: { sourceType: 'USAGE', materialId }, select: { sourceId } })`, or a relation-less subquery — no schema change); `q` → `OR [{ jobOrder: { joNumber: { contains: q, mode: 'insensitive' } } }, { id: { in: usage ids whose USAGE/PULL_OUT movement serial.serialNo equals q (mode insensitive) } }]`; cursor `id < after`. Then load the page's lines with one `stockMovement.findMany({ where: { sourceType: 'USAGE', sourceId: { in: ids }, type: { in: ['USAGE','PULL_OUT'] } }, include material(code, description, unit name), serial, reel })` and attach per usage (as `usage()` does at service ~233).
  - Controller: `@Permission('USAGE', 'R') @Get('usages') usages(@CurrentUser() user, @Query() q: UsagesQuery)`.

- [ ] **Step 4: Run to verify they pass**

Run the e2e command (then the full e2e suite once, without a file). Expected: PASS; full suite green.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/warehouse apps/api/test/warehouse.e2e-spec.ts
git commit -m "feat(api): read-only usage list for the warehouse"
```

---

### Task 2: Undo usage keeps a reason

**Files:**
- Create: a migration via `pnpm --filter @nexus/api db:migrate --name usage_reversal_reason` (dev DB only; never `db push`)
- Modify: `apps/api/prisma/schema.prisma` (`model Usage`: `reversalReason String? @map("reversal_reason")`)
- Modify: `apps/api/src/warehouse/warehouse.dto.ts` (`ReverseUsageDto { @IsString() @Transform(trim) @MinLength(1) @MaxLength(500) reason!: string }`), `warehouse.controller.ts` (`reverseUsage` takes `@Body() dto: ReverseUsageDto`), `warehouse.service.ts` (`reverseUsage(user, jobOrderId, reason)` stores `reversalReason` in the same `updateMany` that sets `reversedAt`)
- Test: `apps/api/test/warehouse.e2e-spec.ts` — the four existing `/usage/reverse` calls (lines ~214, 218, 241, 272) send `{ reason: 'Wrong materials' }`

**Interfaces:**
- Produces: `POST /job-orders/:id/usage/reverse` body `{ reason: string }` (required, 1–500 after trim). `usages` rows (list from Task 1 and `GET /job-orders/:id/usage`) carry `reversalReason: string | null`.

- [ ] **Step 1: Failing tests** in `describe('usage list', …)`:

```ts
it('undo needs a reason and keeps it on the usage', async () => {
  const jo = await encoded();
  await post(dispatcher, `/job-orders/${jo}/usage/reverse`, {}).expect(400);
  await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: '   ' }).expect(400);
  await post(viewer, `/job-orders/${jo}/usage/reverse`, { reason: 'x' }).expect(403);
  await post(stock, `/job-orders/${jo}/usage/reverse`, { reason: ' Wrong job order ' }).expect(200);
  const [u] = await get(stock, '/usages?includeReversed=true');
  expect(u.reversalReason).toBe('Wrong job order');
  expect(await balance(connector, crewLoc)).toBe(40); // 5 used, back where they came from
});
```

(Adjust the balance to the fixture's crew connector count before usage if `stockCrew` differs; the point is the quantity returns to `crewLoc`.)
- [ ] **Step 2: Run** the e2e command: FAIL (400 not returned / `reversalReason` undefined).
- [ ] **Step 3: Implement** the schema field + migration, DTO, controller and service changes above; update the four existing calls.
- [ ] **Step 4: Run** the e2e file, then the full e2e suite: PASS.
- [ ] **Step 5: Commit** `feat(api): undoing a usage requires and keeps a reason`.

---

### Task 3: Usage page and tab

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/usage/page.tsx`
- Modify: `apps/web/src/lib/warehouse.ts` (type `Usage` mirroring Task 1's row), `apps/web/src/app/(app)/warehouse/layout.tsx` (tab), `docs/plan/WEB-UI.md`, `docs/plan/MIGRATION-PLAN.md`

**Interfaces:**
- Consumes: `GET /usages` (Task 1), `POST /job-orders/:id/usage/reverse` with `{ reason }` (Task 2); `JobOrderSheet({ id, onClose })` from `@/components/job-order-sheet` (controller ruling: the Job orders page from main opens a JO only through local state, so the Usage page opens the same `JobOrderSheet` in place when the JO number is clicked); `JOB_ORDER_TYPE_LABEL` from `@nexus/shared`.

- [ ] **Step 1: Tab.** In `layout.tsx`, insert `...(can(me, "USAGE", "R") ? [{ href: "/warehouse/usage", label: "Usage" }] : [])` between Movements and Recoveries.
- [ ] **Step 2: Page** per the spec's Web section:
  - Header "Usage", description "What each job order used, by crew."
  - Filters in the URL (`materialId`, `locationId`, `from`, `to`, `q`, `reversed=1`): `MaterialLocationFilters` (location = crew), two `<input type="date">` (from, to), a search input "Search JO or serial…" (debounced with `useDeferredValue`), a "Show reversed" checkbox; any change resets the cursor.
  - Table columns exactly: Date (`dateTime(createdAt, me.tenant?.timezone)`) · Job order (button showing `joNumber`, `JOB_ORDER_TYPE_LABEL[type]` below in muted text; click opens `JobOrderSheet`) · Customer (name, `accountNumber` below muted, "—" if none) · Crew (`location.name`) · Used (`"{n} material(s) · {m} serial(s)"` counting distinct materials among `USAGE` lines and lines with a serial; omit the serial part when 0) · Encoded by · Status (`StatusBadge tone="neutral"` "Reversed", column only when Show reversed is on). With a material filter, an extra column after Used headed by that material's code: its `USAGE` lines' `Qty` (unsigned, unit) plus serial/reel numbers in `font-mono text-[13px]`.
  - Row click (button in the Date cell, `aria-current` on the selected row) opens a side panel (360 px; sheet below 1024 px via `useIsLarge`, `data-[side=right]:w-full data-[side=right]:sm:max-w-md`, `showCloseButton={false}` with its own Close button, as the Stock page): lines as material · serial/reel (mono) · `Qty`; a `PULL_OUT` line reads "Replaced {serialNo}, returned as defective"; then remarks, encoded by + `dateTime`, reversed by + `dateTime` when reversed.
  - **Undo usage** (Task 2's API): at the bottom of the side panel, an outline button "Undo usage" shown when `!reversedAt && can(me, "USAGE", "U")`. It opens a `Dialog`: text "Return {n} material(s) to {location.name} and reopen {joNumber} for encoding?", a required "Reason" textarea (1–500, trimmed; a hint when empty or over), Cancel and a destructive "Undo usage" confirm button (its own element with a different `key`, focus moves to the dialog text). It POSTs `/job-orders/{jobOrder.id}/usage/reverse` with `{ reason }`; on success invalidate `/usages`, `/stock/summary`, `/stock/balances`, `/stock/movements`, `/serials`, `/reels`, close the dialog, toast "Usage undone. Items returned to {location.name}.", keep the panel open showing it Reversed; on error show the API message in the dialog and keep the reason.
  - A reversed usage's panel shows "Reversed by {name} on {dateTime}: {reversalReason}".
  - Below 768 px hide Crew, Encoded by, Status (`hidden md:table-cell`).
  - `CursorPager`, `LoadError` with Retry, skeleton rows, empty states ("No usage recorded yet." / "No usage matches these filters.").
- [ ] **Step 3: Docs.** `WEB-UI.md` UI-4: add the Usage tab row (`GET /usages`). `MIGRATION-PLAN.md` Phase 4 status: "2026-11-24: Usage tab with undo, `GET /usages`, reversal reason."
- [ ] **Step 4: Verify.** `pnpm --filter @nexus/web lint && pnpm --filter @nexus/web typecheck && pnpm --filter @nexus/web build` pass. In the browser (docs/testing/ui-4-warehouse-manual-tests.md setup; you need one encoded usage — encode one with the API on a resolved job order): the row shows; filters narrow it and survive a reload; clicking the JO opens the job order sheet; the side panel lists the lines; "Show reversed" shows a reversed one with its badge; `dispatch` sees the tab, a sales role doesn't reach `/warehouse`; 375 px keeps Date/JO/Customer/Used.
- [ ] **Step 5: Add a Usage section to `docs/testing/ui-4-warehouse-manual-tests.md`** with the checks from Step 4.
- [ ] **Step 6: Commit**

```bash
git add apps/web/src docs
git commit -m "feat(web): Usage tab in Warehouse with undo"
```
