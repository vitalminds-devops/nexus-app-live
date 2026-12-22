# PR 1: Warehouse corrections, transfers history and Overview, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans, task by task. Steps use checkbox (`- [ ]`) syntax. Test first: write the failing test, run it and see it fail for the stated reason, then implement.

**Goal:** Warehouse staff can list and open past transfers, correct serialized and reel stock, fix a serial's number or MAC, reverse a wrongly entered delivery, and see a Warehouse Overview, all without editing history and without stock going negative.

**Architecture:** Every stock change still goes through `move()` in `apps/api/src/warehouse/stock.ts` (0008). Corrections extend `stock_adjustments` with a `kind` (A1). A delivery reversal is a document (`delivery_reversals`) that posts `DELIVERY_REVERSAL` movements and soft-deletes the serials and reels the delivery created; the unique keys on serials and reels become partial indexes over live rows. The Overview is `DashboardsService.warehouse` plus an Overview tab. Three additive migrations, each with a `down.sql` in the verifi style.

**Tech Stack:** NestJS 11 ESM, Prisma + PostgreSQL, class-validator DTOs, Vitest (PostgreSQL e2e), Next.js App Router, shadcn Radix Nova (`components/ui/*` untouched), TanStack Query, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-22-legacy-parity-gaps-design.md`](../specs/2026-12-22-legacy-parity-gaps-design.md) § PR 1 and § Settled after the builder check. Branch: `feat/warehouse-corrections-and-overview` (short-lived, trunk-based). Agents do not merge their own PR.

## Spec conflicts and plan decisions (read first)

Where the repo contradicts or under-specifies the design doc. Owner may overrule any of these.

1. **Dashboard gate.** Spec: "gated by the Warehouse module read permission". Repo: every dashboard route is `@Permission('REPORTS', 'R')` and the service then calls `readScope(...)` for the data module (`dashboards.service.ts` `context()`). Plan follows the repo: route `@Permission('REPORTS','R')`, service `context(user, q, 'WAREHOUSE')`. All five roles with Warehouse read also have Reports read, so none loses access. The Overview tab is `allowed` only with `can(me,'WAREHOUSE','R') && can(me,'REPORTS','R')`, otherwise it would show and return 403 when a tenant restricts REPORTS.
2. **MAC uniqueness.** Spec makes the serial-number and reel-number keys partial. `serials_tenant_mac_key` (partial on `mac_address IS NOT NULL`) must also gain `AND deleted_at IS NULL`, or a reversed serial's MAC blocks re-entry.
3. **Serial-number edit refusal is wider than the spec's two columns.** `modem_pull_outs.serial_number` (written by `receivePullOut`) is also a text copy. Plan: the serial-number edit is refused for `INSTALLED`, for `jobOrder.modemSerialId` / `bundleBoxSerialId` references (spec), and also while a `modem_pull_outs.serial_id` row points at it. MAC edits stay allowed in any status.
4. **Overview links.** Stock (`/warehouse`) and Serials & reels read no URL filters. Movements reads `materialId`, `locationId`; Usage reads `materialId`, `locationId`, `from`, `to`, `q`. Overview rows link only to those two views. The unreceived pull-out row links to Usage `?q=<JO number>`, because no job-order deep link exists in `apps/web/src` (grep found none). Adding URL filters to Stock or Serials is out of scope.
5. **Overview route.** `/warehouse/overview`; Stock stays `/warehouse` so every existing test that opens `/warehouse` keeps working. Tab order: Setup, Overview, Stock, Serials & reels, Deliveries, Transfers, Movements, Usage, Recoveries, Tool declarations. (Spec: "Overview before Stock". Setup stays first as today.)
6. **Reversal movement source.** Reversal movements use `type DELIVERY_REVERSAL`, `sourceType 'DELIVERY'`, `sourceId` = delivery id, so the Movements "Delivery" link opens the delivery sheet. Consequence: every read that means "the delivery's own lines" must filter `type: 'DELIVERY'` (`delivery()`, the reversal, the zero-stock query). Recorded in 0015.
7. **Zero stock wording.** Spec text says both "at least one movement ever" and (Settled) "at least one delivery movement not covered by a reversal". Plan implements the Settled version.
8. **`kind` default.** `kind` is optional on `POST /stock-adjustments` and defaults to `COUNT`, so the existing e2e test ("adjust bulk only…") and W1 in `warehouse-ux.spec.ts` stay valid. The web client always sends it.
9. **`REEL_SET` carries `expectedMeters`.** "409 on a concurrently modified reel" needs the value the user saw, as `recover()` needs the status. `expectedMeters` is required for `REEL_SET`.
10. **Reversal status code.** `POST /deliveries/:id/reversal` creates a document: 201 (`reverseUsage` is 200 because it updates).
11. **Existing text to reword.** The delivery sheet says "Deliveries can't be edited. Correct a mistake with a transfer or an adjustment." After this PR a delivery can be reversed; Task 6 rewords it.
12. **Existing test to change.** `e2e/transfers.spec.ts` (lines 57, 75) expects a saved transfer to land on `/warehouse/movements`; it now lands on `/warehouse/transfers?open=<id>` (spec: "links to its sheet, as New delivery does"). `e2e/roles.spec.ts` line 10 `TABS` and line 50 list the tabs and must gain Overview and Transfers.

## Global constraints (exact, from the spec and CLAUDE.md)

- Stock changes only through `move()`; balances stay `>= 0` (`stock_balances_non_negative`). A correction never leaves ledger and balance disagreeing.
- No edit or delete of any delivery, transfer or adjustment. A mistake is corrected by another document. Soft delete (`deleted_at`) only for serials and reels, and only through a delivery reversal.
- Every endpoint `@Permission(...)`-guarded; tenant from the caller (`tenantRead`, `tenantWhere`, `tenantForCreate`), never the client. Business rules on the server.
- Migrations only through `prisma migrate` (use `--create-only`, then hand-add the SQL Prisma cannot express, as `20261121030000_warehouse` does for CHECKs and partial indexes). Additive. `schema.prisma` and migration SQL stay consistent; regenerate the client (`pnpm --filter @nexus/api db:generate`; build shared first).
- ESM: relative imports end in `.js`. Tests are Vitest; mocks are `vi.fn()`.
- Operate mode on the incumbent warehouse surface: gray canvas, white cards, underline tabs, Geist, Geist Mono for serials, MACs and reel numbers, colour only in `StatusBadge`. No charts, trend deltas or donuts on Overview; no number the system does not store.
- Official shadcn Radix Nova only. Never edit `apps/web/src/components/ui/*`. No new dependency, no `ui-governance.json` change, no inline check disabling. `pnpm test:governance` green.
- Web evidence: Playwright against the isolated test API, light and dark (`page.emulateMedia({ colorScheme })`), keyboard and focus, 390 px width for the new tabs, screenshots opened and inspected. API evidence: Vitest on PostgreSQL with denial, tenant isolation, the concurrent case and rollback of a partly failing document.
- Verified results only in docs. Independent fresh-context review before merge.

## Review Focus (the five likeliest uncovered failures)

1. **Soft-deleted rows leaking into writes.** A reversal leaves the serial `GOOD` at its location, so any conditional update or lookup that does not say `deletedAt: null` still matches it. Sites: `warehouse.service.ts` (`transfer` resolve and both `updateMany`, `encodeUsage` serial and reel `updateMany`, `serials`, `reels`, `lookupSerials`, `lookupRecoverySerial`, `summary`), `job-orders/sar-materials.ts` lines 97, 132, 161. Pinned in Task 5 ("a reversed serial is invisible to every write") and a SAR assertion.
2. **Reversal atomicity and the race.** All blockers are collected before any write; the `delivery_reversals` row is inserted first so a concurrent second reversal waits on the unique key and gets 409; a transfer racing the reversal loses or wins cleanly. Pinned in Task 5 (blocked reversal leaves zero movements, zero soft-deletes, no reversal row; `Promise.all` of two reversals gives `[201, 409]` and one balance drop).
3. **Field-named uniqueness errors.** `rethrowUniqueViolation` returns one fixed message and P2002 `meta.target` is not reliable for SQL-only partial indexes under the pg adapter (not verified in this repo). Pre-check serial number and MAC inside the transaction (live rows only) to name the field; keep the rethrow as the race fallback. Pinned in Task 3 (FOUND and PATCH each name "serial number" and "MAC" separately) and Task 5 (the live duplicate is still refused after the index swap).
4. **Correction concurrency and ledger agreement.** Conditional updates on the observed state (`GOOD` at the location, `remainingMeters` equals the value read, `updatedAt` for the PATCH). After every correction test assert `sum(movements) == stock_balances.quantity == count(GOOD live serials) or sum(remaining meters)` with the `ledgerAgrees` helper. Pinned in Task 3 (REEL_SET against a usage drawing meters gives exactly one 409; write-off against a transfer of the same serial).
5. **Migration consistency and rollback.** `@@unique` removed from `schema.prisma` with a comment (as `Usage` does), the MAC index swapped too, `ADD VALUE 'DELIVERY_REVERSAL'` not used inside its own migration, each `down.sql` guarded (enum rebuild refuses while rows use the value; restoring the full unique indexes refuses while soft-deleted duplicates exist). Pinned in Task 5: apply, `down.sql`, apply again on a disposable database, then `prisma migrate diff` reports no drift.

## File structure

| File | Responsibility |
|---|---|
| `docs/decisions/0015-stock-corrections.md` (new) | Kinds, reversal rule, soft-deleted serials and reels, reorder level. Written first. |
| `apps/api/prisma/schema.prisma` | `AdjustmentKind`, `WriteOffReason`, `StockAdjustment` columns, `DeliveryReversal`, `deletedAt` on `Serial` and `Reel` (no `@@unique`), `MovementType.DELIVERY_REVERSAL`, `Material.reorderLevel` |
| `apps/api/prisma/migrations/20261222010000_stock_corrections/` `…020000_delivery_reversal/` `…030000_material_reorder_level/` (new) | `migration.sql` + `down.sql` each |
| `packages/shared/src/warehouse.ts`, `labels.ts` | `MOVEMENT_TYPES` + `DELIVERY_REVERSAL`, `ADJUSTMENT_KINDS`, `WRITE_OFF_REASONS`, `REVERSAL_BLOCK_REASONS`, labels |
| `apps/api/src/shared-enums.spec.ts` | Enum equality for the new Prisma enums |
| `apps/api/src/warehouse/warehouse.dto.ts` | `TransfersQuery`, `CreateAdjustmentDto` (reshaped), `UpdateSerialDto`, `ReverseDeliveryDto` |
| `apps/api/src/warehouse/warehouse.service.ts` | `transfers`, `transferById`, `adjust` (+ four private kinds), `fixSerial`, `reverseDelivery`, `deletedAt` filters, `delivery()` reversal |
| `apps/api/src/warehouse/warehouse.controller.ts` | New routes |
| `apps/api/src/warehouse/stock.ts` | `sourceType` union unchanged; movement `type` gains the new value via Prisma |
| `apps/api/src/job-orders/sar-materials.ts` | `deletedAt: null` on three lookups |
| `apps/api/src/reference-data/reference-data.dto.ts` | `reorderLevel` on `UpdateMaterialDto` |
| `apps/api/src/reports/dashboards.service.ts`, `reports.controller.ts` | `warehouse()` and `GET dashboards/warehouse` |
| `apps/api/test/warehouse.e2e-spec.ts`, `test/helpers.ts`, `test/sar.e2e-spec.ts` | New describes; `untilBlocked` helper |
| `apps/web/src/lib/warehouse.ts` | `Transfer`, `TransferDetail`, `Overview` types; `Material.reorderLevel`; `Delivery.reversal` |
| `apps/web/src/app/(app)/warehouse/layout.tsx` | Tab edit |
| `…/warehouse/transfers/page.tsx`, `components/warehouse/transfer-sheet.tsx` (new) | Transfers tab and sheet |
| `…/warehouse/transfers/new/page.tsx`, `movements/page.tsx` | Redirect to the sheet; Transfer source link |
| `components/warehouse/adjust-dialog.tsx`, `unit-picker.tsx` (new), `…/serials/page.tsx` | Kind selector, pickers, row menus |
| `components/warehouse/delivery-sheet.tsx`, `reverse-delivery.tsx` (new) | Reverse action, badge, blockers |
| `…/warehouse/setup/page.tsx` | Reorder level field |
| `…/warehouse/overview/page.tsx` (new) | Overview |
| `apps/web/e2e/support.ts`, `warehouse-ux.spec.ts`, `transfers.spec.ts`, `roles.spec.ts`; new `transfers-history.spec.ts`, `corrections.spec.ts`, `delivery-reversal.spec.ts`, `overview.spec.ts` | Browser tests |
| `docs/plan/LEGACY-PARITY.md`, `PROGRESS-REPORT.md`, `WAREHOUSE-CUTOVER.md` | Task 9 |

Test setup facts used below (all in `apps/api/test/warehouse.e2e-spec.ts`): fixtures `admin`, `stock` (INVENTORY_STAFF), `dispatcher`, `viewer`, `adminB` (tenant B), `main`, `crewLoc`, `modem` (SERIALIZED), `cable` (REEL), `connector` (BULK); helpers `post(auth,url,body)`, `get(auth,url)`, `id(req)`, `balance(material, location)`, `serialId(no)`, `reelId()`, `stockMain()` (SN-A with MAC `AA:01`, SN-B, SN-C, reel R-1 of 2000 m, 50 connectors), `stockCrew()`, `resolvedJo()`. Run one test with `pnpm --filter @nexus/api exec vitest run --config ./vitest.config.e2e.ts test/warehouse.e2e-spec.ts -t "<name>"` with `TEST_DATABASE_URL` set to a disposable `nexus_test` database (it truncates).

---

## Task 0: Decision 0015 (before any code)

**Files:** create `docs/decisions/0015-stock-corrections.md`.

Interfaces: none. Style follows `0008-inventory-stock-model.md` (Status, Context, Options, Decision, Consequences).

- [ ] Write the record. **Status:** `PROPOSED, accepted when the owner approves the legacy-parity design and PR 1` (CLAUDE.md: decisions before code). Content, each as a short bullet:
  - **Context:** adjustments are bulk only (`warehouse.service.ts adjust`); no delivery reversal; the serial and reel unique keys are total, so a wrongly entered serial can never be re-entered; legacy audit F5 found no delivery edit either.
  - **Kinds:** `COUNT` (bulk, signed delta), `SERIAL_WRITE_OFF` (GOOD serial at a tenant location; posts -1; serial becomes `DEFECTIVE`; reason code `LOST|DAMAGED|OTHER` plus free `reason`; no new `SerialStatus`, so the importer mapping is unchanged), `SERIAL_FOUND` (serialized material; creates a GOOD serial at a location; +1), `REEL_SET` (reel locked; new remaining `0..total`, different, with `expectedMeters`; posts the signed difference and updates `remaining_meters` in the same transaction). Concurrent change is 409 via conditional updates.
  - **Serial/MAC fix:** `PATCH /serials/:id`, reason required, no movement, audit log with before and after. Serial number refused while installed, JO-referenced (`modem_serial_id`, `bundle_box_serial_id`) or pull-out-referenced (`modem_pull_outs.serial_id`), because those keep a text copy; MAC allowed in any status.
  - **Reversal rule:** `delivery_reversals` (one per delivery). Lines come from the delivery's own movements (`sourceType='DELIVERY'`, `type='DELIVERY'`). All lines must be undoable or the whole request is 409 naming the lines: serial `GOOD` at the delivery location with no other movement; reel with `remaining = total`, at the location, no other movement; bulk balance at least the delivered quantity. It posts `DELIVERY_REVERSAL` (same `sourceType`/`sourceId`, negative), soft-deletes the delivered serials and reels, writes the row and an audit entry. Never edits or deletes the delivery or its movements.
  - **Soft-deleted serials and reels:** `deleted_at`; partial unique indexes `WHERE deleted_at IS NULL` for serial number, MAC and reel number replace the total ones; hidden from stock lists, lookups and pickers; visible through Movements and the delivery sheet by id.
  - **Reorder level:** nullable `materials.reorder_level`, in the material's own unit (meters for reels); compared with the sum of balances in `WAREHOUSE` locations only; per-location levels not built. Zero stock means active material, no warehouse stock, and at least one `DELIVERY` movement whose delivery has no reversal.
  - **Options rejected:** A2 table per correction, A3 movements only (spec).
  - **Consequences:** rollback scripts refuse while data would be lost; the stock importer must write live rows (`deleted_at` null) and does not use the old compound keys (nothing in `apps/api/src` does).
- [ ] Commit: `docs: decision 0015 stock corrections and delivery reversal`.

---

## Task 1: Transfers read API

**Files:** `apps/api/src/warehouse/warehouse.dto.ts`, `warehouse.service.ts`, `warehouse.controller.ts`, `apps/api/test/warehouse.e2e-spec.ts`.

**Interfaces**
- Consumes: `tenantRead`, `tenantWhere` (`common/tenant-scope.ts`), `localMidnight` (private, `warehouse.service.ts`), `MovementsQuery` cursor convention (`after` = last id, UUID v7 order), `NAME` select constant, `INTERNAL_MOVEMENT_FIELDS`.
- Produces:
  ```ts
  // warehouse.dto.ts
  export class TransfersQuery {
    @IsOptional() @IsUUID() tenantId?: string;
    @IsOptional() @IsUUID() fromLocationId?: string;
    @IsOptional() @IsUUID() toLocationId?: string;
    @IsOptional() @Matches(DAY) from?: string;   // tenant-local day, like UsagesQuery
    @IsOptional() @Matches(DAY) to?: string;
    @IsOptional() @IsUUID() after?: string;
    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  }
  // warehouse.service.ts
  transfers(user: AuthUser, q: TransfersQuery): Promise<(Transfer & { fromLocation: {name:string}; toLocation: {name:string}; createdBy: {firstName:string; lastName:string} })[]>  // id desc, take min(limit ?? 50, 200)
  transferById(user: AuthUser, id: string): Promise<Transfer & { fromLocation; toLocation; createdBy; lines: { id: string; materialId: string; quantity: number /* positive */; material: {code:string; description:string}; serial: {serialNo:string; macAddress:string|null}|null; reel: {reelNo:string}|null }[] }>
  // controller (both @Permission('WAREHOUSE','R')): GET transfers, GET transfers/:id (ParseUUIDPipe). Method names `transfers`, `transferById` (`transfer` is the POST).
  ```
  Lines are the `TRANSFER_OUT` movements of `sourceType 'TRANSFER'`, `sourceId = id`, so each item shows once; `quantity = -m.quantity` (serial 1, reel meters, bulk quantity).

**Steps**
- [ ] **Failing tests** (new `describe('transfer history')` in `warehouse.e2e-spec.ts`; `stockCrew()` makes one transfer main to crew with SN-A, SN-B, reel R-1, 40 connectors):
  ```ts
  it('lists transfers newest first and opens one with its lines', async () => {
    await stockCrew();
    const second = await id(post(stock, '/transfers', { fromLocationId: crewLoc, toLocationId: main, remarks: 'Return', items: [{ materialId: connector, quantity: 5 }] }));
    const list = await get(stock, '/transfers');
    expect(list.map((t: any) => t.remarks)).toEqual(['Return', 'Issue to crew']);
    expect(list[0]).toMatchObject({ fromLocation: { name: 'Crew 1 van' }, toLocation: { name: 'Main' }, createdBy: { firstName: 'Test' } });
    const detail = await get(viewer, `/transfers/${list[1].id}`);
    expect(detail.lines).toHaveLength(4); // SN-A, SN-B, R-1, connectors: each once, not in and out
    expect(detail.lines.map((l: any) => l.quantity).sort((a: number, b: number) => a - b)).toEqual([1, 1, 40, 2000]);
    expect(detail.lines.find((l: any) => l.serial?.serialNo === 'SN-A').serial.macAddress).toBe('AA:01');
    expect(detail.lines.find((l: any) => l.reel).reel.reelNo).toBe('R-1');
    expect((await get(stock, `/transfers/${second}`)).lines).toHaveLength(1);
  });
  it('filters by location, by tenant-local day, and pages by cursor', async () => { /* from/to location narrow the list; set transfers.created_at with prisma.transfer.update to 2026-11-30T17:00Z and expect from=2026-12-01 to include it under the tenant's timezone, as 'from/to use the tenant timezone' does for usages; limit=1 then after=<id> returns the older one */ });
  it('requires warehouse read, stays in the tenant, and shows no rolled-back transfer', async () => {
    await stockCrew();
    const agent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
    await http().get('/transfers').expect(401);
    await http().get('/transfers').set('Authorization', agent).expect(403);
    expect(await get(adminB, '/transfers')).toEqual([]);
    const t = (await get(stock, '/transfers'))[0].id;
    await http().get(`/transfers/${t}`).set('Authorization', adminB).expect(404);
    await http().get('/transfers').set('Authorization', root).expect(400); // super admin must name the tenant
    expect((await get(root, `/transfers?tenantId=${tenantA}`))).toHaveLength(1);
    // A transfer that fails halfway leaves no header row to list.
    await post(stock, '/transfers', { fromLocationId: crewLoc, toLocationId: main, remarks: 'Bad', items: [{ materialId: connector, quantity: 5 }, { materialId: connector, quantity: 500 }] }).expect(409);
    expect(await get(stock, '/transfers')).toHaveLength(1);
  });
  ```
- [ ] Run: `-t "transfer history"`. Expected: FAIL, 404 on `GET /transfers`.
- [ ] Implement DTO, the two service methods and routes per the signatures. List `where: { AND: [tenantRead(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], fromLocationId, toLocationId, createdAt: { gte, lt } }` with `localMidnight(tenantId, day, 0|1)` exactly as `usages()` does. Detail uses `findFirst({ AND: [{ id }, tenantWhere(user)] })` then `NotFoundException`, as `delivery()` does.
- [ ] Run again. Expected: PASS. Then the whole file. Expected: all existing tests pass.
- [ ] `pnpm lint && pnpm typecheck`. Commit: `feat(api): list and open past transfers`.

---

## Task 2: Transfers tab and sheet

**Files:** `apps/web/src/lib/warehouse.ts`, `apps/web/src/app/(app)/warehouse/layout.tsx`, `…/transfers/page.tsx` (new), `…/transfers/new/page.tsx` (line 182-190), `…/movements/page.tsx` (line 108), `apps/web/src/components/warehouse/transfer-sheet.tsx` (new), `apps/web/e2e/support.ts`, `warehouse-ux.spec.ts`, `transfers.spec.ts`, `roles.spec.ts`, `transfers-history.spec.ts` (new).

**Interfaces**
- Consumes: `useWarehouseQuery<T>(path, params, enabled)`, `useRefs()`, `useCursor`, `CursorPager`, `PAGE_SIZE`, `useRowOpener`, `useReturnFocus`, `LoadError`, `NativeSelect`, `DatePicker` (`label`, `value`, `onChange`, `clearable`, `min`, `max`), `StatusBadge`, `date`, `dateTime`, `fullName`, `can`, `useMe`. The Deliveries page and `DeliverySheet` are the template; copy their structure, do not abstract.
- Produces:
  ```ts
  // lib/warehouse.ts
  export interface Transfer { id: string; tenantId: string; fromLocationId: string; toLocationId: string; remarks: string; createdAt: string; fromLocation: {name:string}; toLocation: {name:string}; createdBy: Name }
  export interface TransferDetail extends Transfer { lines: { id: string; materialId: string; quantity: number; material: {code:string; description:string}; serial: {serialNo:string; macAddress:string|null}|null; reel: {reelNo:string}|null }[] }
  // components/warehouse/transfer-sheet.tsx
  export function TransferSheet(props: { id: string | null; onClose: () => void; returnFocus?: () => boolean }): JSX.Element
  // e2e/support.ts (moved from warehouse-ux.spec.ts, exported): apiCall<T>(method, path, token?, body?), tokenFor(login), triple(form), counter(page, method, pathRegex)
  ```

**Steps**
- [ ] Move `call` (rename `apiCall`), `tokenFor`, `triple`, `counter` from `warehouse-ux.spec.ts` lines 12-24 into `support.ts`, export them, import them in `warehouse-ux.spec.ts`. Run `pnpm --filter @nexus/web exec playwright test e2e/warehouse-ux.spec.ts -g "W1"`. Expected: PASS (pure refactor).
- [ ] **Failing browser test** `e2e/transfers-history.spec.ts` (serial, `resetAndSeed`, `signIn(browser, 'inventory')`; state created through the API with `apiCall`, never by editing the seed). For `scheme of ['light','dark']`: `page.emulateMedia({ colorScheme: scheme })`, then
  ```ts
  await page.goto('/warehouse/transfers');
  await expect(warehouseTab(page, 'Transfers')).toHaveAttribute('aria-current', 'page');
  const row = page.locator('tbody tr').first().getByRole('button').first();
  await row.focus(); await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Issue to crew'); await expect(sheet).toContainText(/HWTC5A3C/); // Geist Mono serials
  await expect(page).toHaveURL(/\?open=/);
  await page.keyboard.press('Escape'); await expect(sheet).toBeHidden(); await expect(row).toBeFocused();
  await page.screenshot({ path: test.info().outputPath(`transfers-${scheme}.png`), fullPage: true }); // open and inspect
  ```
  Plus: filter by "From location" narrows the rows and an empty filter shows "No transfer matches these filters."; New transfer button exists for `inventory` and not for `viewer`; saving a New transfer ends on `/warehouse/transfers?open=` with the sheet showing it; `?open=<id>` deep link opens and Escape returns focus to its row; a 503 on `/transfers` shows the `LoadError` with Retry (use `unavailable()` pattern from `warehouse-ux.spec.ts`); at `signIn(browser,'inventory',{width:390,height:844})` the page has no horizontal scroll (`document.documentElement.scrollWidth <= clientWidth`) and the tab bar scrolls inside its box.
- [ ] Run: `pnpm --filter @nexus/web exec playwright test e2e/transfers-history.spec.ts`. Expected: FAIL, no Transfers tab.
- [ ] Implement. Layout: insert `{ href: "/warehouse/transfers", label: "Transfers", allowed: true }` between Deliveries and Movements. `transfers/page.tsx` follows `deliveries/page.tsx`: `Suspense` wrapper, `?open=` state, `useRowOpener(() => document.getElementById(`transfer-${lastOpen}`) ?? document.getElementById('transfers-from'))`, filters From location, To location (`NativeSelect`, aria-labels as named) and two `DatePicker` (`label="From date"`, `"To date"`), columns Date (`dateTime(createdAt, tz)`), From, To, Remarks (truncate), Created by, a `New transfer` `Button asChild` Link for `can(me,'WAREHOUSE','C')`, `CursorPager`. `TransferSheet` mirrors `DeliverySheet` read-only parts: details list, Items table (Material, Serial / reel no. in `font-mono`, Quantity with unit via `useRefs`), note "Transfers can't be edited. Correct a mistake with a transfer back." No documents section. `transfers/new/page.tsx`: `onSuccess: (t: { id: string }) => { …; router.push(`/warehouse/transfers?open=${t.id}`) }` (check that `api<{id:string}>` types the mutation). Movements page: add a `TRANSFER_OUT|TRANSFER_IN` source link to `/warehouse/transfers?open=${m.sourceId}` next to the Delivery one.
- [ ] Update `transfers.spec.ts` lines 57 and 75 to `/\/warehouse\/transfers\?open=/`; update `roles.spec.ts` `TABS` and the line-50 expectation (Transfers appears for dispatch).
- [ ] Run `transfers-history`, `transfers`, `roles`, `warehouse-ux`, `shell-navigation` specs. Expected: PASS. Open both screenshots.
- [ ] `pnpm lint && pnpm typecheck && pnpm test:governance`. Commit: `feat(web): Transfers tab and sheet`.

---

## Task 3: Stock corrections API (kinds, serial and MAC fix)

**Files:** `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261222010000_stock_corrections/{migration.sql,down.sql}`, `packages/shared/src/{warehouse.ts,labels.ts}`, `apps/api/src/shared-enums.spec.ts`, `warehouse.dto.ts`, `warehouse.service.ts`, `warehouse.controller.ts`, `apps/api/test/helpers.ts`, `apps/api/test/warehouse.e2e-spec.ts`.

**Interfaces**
- Consumes: `move()`, `audit(tx, { tenantId, action, entity, entityId, data, actorId })` (`common/audit.ts`), `rethrowUniqueViolation`, `this.location()`, `this.materials()`, `this.need()`, `LONG_TX`.
- Produces:
  ```ts
  // packages/shared/src/warehouse.ts
  export const ADJUSTMENT_KINDS = ['COUNT','SERIAL_WRITE_OFF','SERIAL_FOUND','REEL_SET'] as const; export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];
  export const WRITE_OFF_REASONS = ['LOST','DAMAGED','OTHER'] as const; export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];
  // labels.ts: ADJUSTMENT_KIND_LABEL { COUNT:'Count', SERIAL_WRITE_OFF:'Write off', SERIAL_FOUND:'Found', REEL_SET:'Reel remaining' }, WRITE_OFF_REASON_LABEL
  // warehouse.dto.ts
  export class CreateAdjustmentDto {   // one class, per-kind rules in the service, like CreateDeliveryDto
    @IsOptional() @IsIn(ADJUSTMENT_KINDS) kind?: AdjustmentKind;            // default COUNT
    @IsOptional() @IsUUID() materialId?: string; @IsOptional() @IsUUID() locationId?: string;
    @IsOptional() @IsInt() @NotEquals(0) @Min(-1_000_000) @Max(1_000_000) quantityDelta?: number;   // COUNT
    @IsOptional() @IsUUID() serialId?: string; @IsOptional() @IsIn(WRITE_OFF_REASONS) reasonCode?: WriteOffReason;  // WRITE_OFF
    @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) serialNo?: string; @IsOptional() @IsString() @MaxLength(50) macAddress?: string;  // FOUND
    @IsOptional() @IsUUID() reelId?: string; @IsOptional() @IsInt() @Min(0) @Max(100_000) meters?: number; @IsOptional() @IsInt() @Min(0) expectedMeters?: number;  // REEL_SET
    @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string;
  }
  export class UpdateSerialDto { @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) serialNo?: string; @IsOptional() @IsString() @MaxLength(50) macAddress?: string | null; @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string }
  // service
  adjust(user: AuthUser, dto: CreateAdjustmentDto): Promise<StockAdjustment>   // dispatches to private adjustCount | writeOffSerial | foundSerial | setReel
  fixSerial(user: AuthUser, id: string, dto: UpdateSerialDto): Promise<Serial>
  // controller: existing @Permission('WAREHOUSE','U') POST stock-adjustments; new @Permission('WAREHOUSE','U') @Patch('serials/:id') (ParseUUIDPipe)
  // test/helpers.ts
  export async function untilBlocked(prisma: PrismaService, timeoutMs = 5000): Promise<void>  // polls pg_stat_activity for wait_event_type = 'Lock' > 0
  ```
  The service rejects fields foreign to the kind with 400 (`COUNT` takes materialId, locationId, quantityDelta; `SERIAL_WRITE_OFF` serialId, reasonCode; `SERIAL_FOUND` materialId, locationId, serialNo, macAddress?; `REEL_SET` reelId, meters, expectedMeters) and missing ones with 400 via `need()`. `adjust()` today spreads `...dto` into `stockAdjustment.create`; write the data explicitly. The adjustment's own `quantityDelta`, `materialId` and `locationId` are computed on the server for the three new kinds.

**Migration `20261222010000_stock_corrections`** (generate with `pnpm --filter @nexus/api db:migrate -- --create-only --name stock_corrections`, then add the CHECK by hand): enums `AdjustmentKind`, `WriteOffReason`; `stock_adjustments` gains `kind "AdjustmentKind" NOT NULL DEFAULT 'COUNT'`, `serial_id UUID`, `reel_id UUID`, `reason_code "WriteOffReason"`, FKs to `serials` and `reels`, indexes on both ids; then
```sql
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_kind_shape" CHECK (
  ("kind" = 'COUNT'            AND "serial_id" IS NULL     AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'SERIAL_WRITE_OFF' AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NOT NULL) OR
  ("kind" = 'SERIAL_FOUND'     AND "serial_id" IS NOT NULL AND "reel_id" IS NULL     AND "reason_code" IS NULL) OR
  ("kind" = 'REEL_SET'         AND "reel_id" IS NOT NULL   AND "serial_id" IS NULL   AND "reason_code" IS NULL));
```
`down.sql` (verifi pattern: header comment, `BEGIN;`, guard `RAISE EXCEPTION` while any row has `kind <> 'COUNT'`, drop constraint, columns and types, `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222010000_stock_corrections';`, `COMMIT;`).

**Steps**
- [ ] **Failing tests**, helper first (`ledgerAgrees` in the spec file, used after every test below):
  ```ts
  const ledgerAgrees = async (material: string) => {
    const rows = await prisma.$queryRaw<{ location_id: string; moved: number; bal: number }[]>`
      SELECT b.location_id, coalesce((SELECT sum(quantity) FROM stock_movements m WHERE m.material_id = b.material_id AND m.location_id = b.location_id), 0)::int AS moved, b.quantity AS bal
      FROM stock_balances b WHERE b.material_id = ${material}::uuid`;
    for (const r of rows) expect(r.moved).toBe(r.bal);
    const k = (await prisma.material.findUniqueOrThrow({ where: { id: material } })).kind;
    for (const r of rows) {
      if (k === 'SERIALIZED') expect(await prisma.serial.count({ where: { materialId: material, locationId: r.location_id, status: 'GOOD' } })).toBe(r.bal);
      if (k === 'REEL') expect((await prisma.reel.aggregate({ where: { materialId: material, locationId: r.location_id }, _sum: { remainingMeters: true } }))._sum.remainingMeters ?? 0).toBe(r.bal);
    }
  };
  ```
  New `describe('stock corrections')` (soft-delete filters are added to this ledger helper in Task 5):
  1. `SERIAL_WRITE_OFF`: `post(stock,'/stock-adjustments',{ kind:'SERIAL_WRITE_OFF', serialId: await serialId('SN-B'), reasonCode:'LOST', reason:'Not found at count' }).expect(201)`; SN-B `DEFECTIVE`, still at `main`; `balance(modem, main) === 2`; one movement `{ type:'ADJUSTMENT', quantity:-1, serialId }`; the adjustment row has `kind`, `reasonCode:'LOST'`, `quantityDelta:-1`; repeat write-off 409; write-off of an `INSTALLED` serial 409; missing `reasonCode` 400; `quantityDelta` on this kind 400; `ledgerAgrees(modem)`.
  2. `SERIAL_FOUND`: `{ kind:'SERIAL_FOUND', materialId: modem, locationId: main, serialNo:'SN-NEW', macAddress:'BB:01', reason:'Found in van' }` 201, GOOD serial at `main`, balance 4, ledger agrees. `serialNo:'sn-a'` 409 matching `/serial number/i`; `macAddress:'aa:01'` 409 matching `/MAC/i` (citext); BULK material 400; a location of tenant B 400; a location that is inactive 400.
  3. `REEL_SET` (after `stockMain`): `{ kind:'REEL_SET', reelId, meters:1500, expectedMeters:2000, reason:'Measured' }` 201; reel `remainingMeters 1500`; movement `quantity -500, reelId`; `balance(cable, main) === 1500`; `meters:2001` 400; `meters:1500` again with `expectedMeters:1500` 400 (same as current); stale `expectedMeters:2000` 409; ledger agrees.
  4. Denial and tenant: `dispatcher` and `viewer` get 403 on POST and PATCH; `adminB` posting tenant A's `serialId`/`reelId` gets 404; `adminB` PATCH 404; no auth 401.
  5. Concurrent: (a) two write-offs of one serial `Promise.all` gives `[201, 409]` and balance 2; (b) write-off racing `POST /transfers` of the same serial gives exactly one 201 and `ledgerAgrees`; (c) after `stockCrew()` and `resolvedJo()`, `REEL_SET` to 50 m (expected 2000) racing a usage of 100 m from the reel gives exactly one 201 whichever wins (set first makes the usage's `gte 100` fail; usage first makes `expectedMeters` stale), then `ledgerAgrees(cable)`.
  6. Rollback of a partly failing document: `UPDATE stock_balances SET quantity = 0` for modem at main (inconsistent on purpose), then the write-off returns 409 and the serial is still `GOOD`, `stockAdjustment.count() === 0`, movement count unchanged.
  7. `PATCH /serials/:id`: MAC change 200, `serial.macAddress` new, movement count unchanged, one `audit_log` row `{ action:'serial.update', entity:'serials', entityId, data:{ before:{ serialNo:'SN-A', macAddress:'AA:01' }, after:{ macAddress:'AA:02' }, reason } }`; serial number change on GOOD 200; case-only change 200; empty body 400; no reason 400; duplicate serial number 409 `/serial number/i`; duplicate MAC 409 `/MAC/i`; set `jobOrder.modemSerialId` on a GOOD serial: serial-number change 409 matching `/job order/i` (message tells the user to correct the job order's serial), MAC change still 200; `INSTALLED` serial: serial-number change 409, MAC 200; a serial with `modem_pull_outs.serial_id` 409. Conditional race: hold `SELECT … FROM serials WHERE id = $1 FOR UPDATE` in a `prisma.$transaction` gated by `deferred()`, send the PATCH, `await untilBlocked(prisma)`, inside the held transaction set the serial `INSTALLED` (`location_id = NULL, status = 'INSTALLED'`), release; the PATCH returns 409 and `serialNo` is unchanged. Two PATCHes giving two serials the same number: `[200, 409]`.
- [ ] Run `-t "stock corrections"`. Expected: FAIL (enum `kind` unknown, 400 on the new fields).
- [ ] Add `schema.prisma` models/columns and the migration; add shared constants, labels, `MovementType` untouched here; extend `shared-enums.spec.ts` to compare `ADJUSTMENT_KINDS` and `WRITE_OFF_REASONS` with the Prisma enums. `pnpm --filter @nexus/shared build && pnpm --filter @nexus/api db:generate`.
- [ ] Implement `adjust()` and the four private kinds. Algorithm where the signatures do not decide it:
  - `writeOffSerial`: read serial with `findFirst({ AND: [{ id }, tenantWhere(user)] })` (404); transaction: `updateMany({ where: { id, tenantId, status: 'GOOD', locationId: observed.locationId }, data: { status: 'DEFECTIVE', updatedById } })`, `count !== 1` gives 409 "The serial changed meanwhile; reload and retry"; create the adjustment (`quantityDelta -1`, kind, `reasonCode`, serial and location from the unit); `move({ type:'ADJUSTMENT', quantity:-1, serialId, sourceType:'ADJUSTMENT' })`.
  - `foundSerial`: `materials()` must be `SERIALIZED` else 400; `this.location(tenantId, locationId)`; pre-check live rows `findFirst({ where: { tenantId, materialId, serialNo } })` then MAC `findFirst({ where: { tenantId, macAddress } })` (in Task 5 these gain `deletedAt: null`) and throw `ConflictException('A serial with this serial number already exists')` / `'...this MAC address...'`; create serial `GOOD`; adjustment (+1, `serialId`); move; wrap with `rethrowUniqueViolation(e, 'A serial number or MAC address already exists')` as the race fallback.
  - `setReel`: inside the transaction `SELECT remaining_meters, total_meters, location_id, material_id FROM reels WHERE id = $1 AND tenant_id = $2 FOR UPDATE` (tenant from `tenantRead`; none gives 404); `expectedMeters !== remaining` gives 409; `meters` outside `0..total` or equal to remaining gives 400; update `remainingMeters` and `updatedById` with `updateMany({ where: { id, remainingMeters: remaining } })` (count must be 1); adjustment with `quantityDelta = meters - remaining`, `reelId`, material and location from the reel; `move` that delta at the reel's location.
  - `fixSerial`: read serial in scope (404); at least one of `serialNo`, `macAddress` present (400); if `serialNo` differs, refuse with 409 when status is `INSTALLED`, or `jobOrder.count({ where: { OR: [{ modemSerialId: id }, { bundleBoxSerialId: id }] } }) > 0`, or `modemPullOut.count({ where: { serialId: id } }) > 0`, message "This serial is linked to a job order or pull-out record, which keeps its own copy of the number. Correct the serial on that record instead."; pre-check duplicates excluding self (named field); `updateMany({ where: { id, tenantId, status: observed.status, updatedAt: observed.updatedAt }, data })` with count 1 else 409; `audit(tx, …)` in the same transaction with `data: { before, after, reason }` of changed fields only.
- [ ] Run `-t "stock corrections"` then the whole file. Expected: PASS. Run `pnpm --filter @nexus/api test` (shared-enums). Expected: PASS.
- [ ] Verify the migration: on a disposable database apply (`prisma migrate deploy`), run `down.sql` (`prisma db execute --file …/down.sql`), apply again, then `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` (flags per `apps/api/.agents/skills/prisma-cli/references/migrate-diff.md`; the shadow-database flags depend on `prisma.config.ts`). Expected: exit 0.
- [ ] `pnpm lint && pnpm typecheck`. Commit: `feat(api): stock corrections by kind and serial/MAC fix`.

---

## Task 4: Corrections UI (Adjust dialog kinds, Serials & reels actions)

**Files:** `apps/web/src/components/warehouse/adjust-dialog.tsx`, `unit-picker.tsx` (new), `apps/web/src/app/(app)/warehouse/serials/page.tsx`, `apps/web/src/lib/warehouse.ts`, `apps/web/e2e/corrections.spec.ts` (new).

**Interfaces**
- Consumes: `ADJUSTMENT_KINDS`, `ADJUSTMENT_KIND_LABEL`, `WRITE_OFF_REASONS`, `WRITE_OFF_REASON_LABEL` (`@nexus/shared`); `Combobox*` from `ui/combobox` as `CustomerPicker` uses them; `DropdownMenu*` + `useAfterMenuCloses` as `job-order-queue.tsx` row menu; `useDebounced`; `Field`; `RefsError`; the single-submit `saving` ref and `confirming` step already in `AdjustForm`.
- Produces:
  ```ts
  // adjust-dialog.tsx: existing props plus
  export function AdjustDialog(p: { open: boolean; onOpenChange: (o: boolean) => void; materialId?: string; locationId?: string; kind?: AdjustmentKind; serial?: Serial; reel?: Reel }): JSX.Element
  // unit-picker.tsx
  export function SerialPicker(p: { id: string; value: Serial | null; onChange: (s: Serial | null) => void; status?: SerialStatus }): JSX.Element  // GET /serials?serialNo=&status=&limit=8 (soft-deleted rows are already excluded by the API)
  export function ReelPicker(p: { id: string; value: Reel | null; onChange: (r: Reel | null) => void; materialId?: string }): JSX.Element  // NativeSelect over GET /reels?materialId=
  // serials/page.tsx: a per-row "Actions for <serial>" menu: "Fix serial or MAC" (opens FixSerialDialog), "Write off" (opens AdjustDialog kind="SERIAL_WRITE_OFF" serial=row; only when status is GOOD); Reels rows: "Set remaining" (AdjustDialog kind="REEL_SET" reel=row). Menu only when can(me,'WAREHOUSE','U').
  // FixSerialDialog(p: { serial: Serial; open: boolean; onOpenChange }): PATCH /serials/:id { serialNo?, macAddress?, reason }, surfaces the API message (including the job-order refusal) inline, same confirm and single-submit guard.
  ```

**Steps**
- [ ] **Failing browser test** `e2e/corrections.spec.ts` (serial, `resetAndSeed`, `signIn(browser,'inventory')`, plus a `viewer` page; state via `apiCall`). For both schemes:
  - Write off from the row menu: Serials, search a GOOD serial, focus its "Actions for …" button, `Enter`, arrow to "Write off", `Enter`; the dialog opens with the serial fixed; choose reason "Lost", type a reason, "Write off" then "Confirm write off"; status badge reads "Defective"; `counter(page,'POST',/^\/stock-adjustments$/)` has length 1 after `triple(dialog.locator('form'))`; focus returns to the row's action button.
  - Found: Adjust stock dialog, kind selector "Found", material (serialized only), location, serial number, MAC, reason; duplicate number shows the API message naming "serial number" inline and the dialog stays; a valid one confirms and the new serial is searchable.
  - Reel remaining: kind "Reel remaining", pick the reel, enter meters, confirm text names the reel, old and new meters; a value above total shows the inline hint and disables submit.
  - Fix serial or MAC: change the MAC; the Serials row shows it after; fixing the serial number of an installed serial shows the refusal text from the API in the dialog.
  - Existing W1 (bulk count, three submits, one POST) still passes with the selector defaulting to Count.
  - `viewer` sees no Actions menu and no Adjust stock button; kind selector is a `NativeSelect` with an accessible label "Kind"; Tab order reaches kind, then the fields; Escape closes and focus goes back to the opener; at 390 px the dialog fits and scrolls inside itself. Screenshots in both schemes, inspected.
- [ ] Run `playwright test e2e/corrections.spec.ts`. Expected: FAIL, no "Kind".
- [ ] Implement. `AdjustForm` gets `kind` state (default `COUNT`, or the prop), a "Kind" `NativeSelect`, and renders the field set of the kind; `valid`, the confirm sentence and the mutation body are per kind (`COUNT` unchanged plus `kind:'COUNT'`; `SERIAL_WRITE_OFF { kind, serialId, reasonCode, reason }`; `SERIAL_FOUND { kind, materialId, locationId, serialNo, macAddress?, reason }`; `REEL_SET { kind, reelId, meters, expectedMeters: reel.remainingMeters, reason }`). A 409 stays inside the dialog as an `Alert` (today it toasts and leaves the confirm step; keep toast for COUNT to avoid changing W1 and show inline for the new kinds). On success invalidate `/stock/summary`, `/stock/balances`, `/stock/movements`, `/serials`, `/reels`, `/dashboards/warehouse`. Update the dialog description per kind (remove "Serialized units and reels are changed by their own documents" for the new kinds). Add `Serial`/`Reel` `deletedAt` is not exposed (API hides them).
- [ ] Run `corrections`, `warehouse-ux`, `serials`, `stock`, `movements` specs. Expected: PASS.
- [ ] `pnpm lint && pnpm typecheck && pnpm test:governance`. Commit: `feat(web): serial and reel corrections in Adjust stock and Serials & reels`.

---

## Task 5: Delivery reversal API (soft-deleted serials and reels)

**Files:** `schema.prisma`, `apps/api/prisma/migrations/20261222020000_delivery_reversal/{migration.sql,down.sql}`, `packages/shared/src/{warehouse.ts,labels.ts}`, `apps/api/src/shared-enums.spec.ts`, `warehouse.dto.ts`, `warehouse.service.ts`, `warehouse.controller.ts`, `apps/api/src/job-orders/sar-materials.ts`, `apps/api/test/warehouse.e2e-spec.ts`, `apps/api/test/sar.e2e-spec.ts`.

**Interfaces**
- Consumes: `move()`, `audit()`, `LONG_TX`, `rethrowUniqueViolation`, `untilBlocked`, `ledgerAgrees`.
- Produces:
  ```ts
  // shared: MOVEMENT_TYPES gains 'DELIVERY_REVERSAL' (MOVEMENT_TYPE_LABEL: 'Delivery reversal')
  export const REVERSAL_BLOCK_REASONS = ['SERIAL_NOT_GOOD','MOVED','HAS_OTHER_MOVEMENTS','REEL_USED','BULK_SHORT'] as const;
  export interface DeliveryReversalBlock { movementId: string; materialCode: string; value?: string; reason: (typeof REVERSAL_BLOCK_REASONS)[number] }
  // dto
  export class ReverseDeliveryDto { @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string }
  // service
  reverseDelivery(user: AuthUser, id: string, reason: string): Promise<DeliveryReversal>   // 201; 409 body { message, blocking: DeliveryReversalBlock[] } or 'already reversed'
  // delivery() additionally returns reversal: { reason, createdAt, createdBy: {firstName,lastName} } | null and filters its movements to type 'DELIVERY'; deliveries() list includes reversal: { id } | null
  // controller: @Permission('WAREHOUSE','U') @Post('deliveries/:id/reversal')
  ```

**Migration `20261222020000_delivery_reversal`** (`--create-only`, then hand-edit): `ALTER TYPE "MovementType" ADD VALUE 'DELIVERY_REVERSAL';` (Prisma emits it; nothing else in this migration may use the value); `serials.deleted_at`, `reels.deleted_at` `TIMESTAMPTZ(3)`; `CREATE TABLE "delivery_reversals"` (id, tenant_id, `delivery_id` UNIQUE, reason, created_at, updated_at, created_by, updated_by, FKs); then
```sql
DROP INDEX "serials_tenant_id_material_id_serial_no_key";
DROP INDEX "reels_tenant_id_material_id_reel_no_key";
DROP INDEX "serials_tenant_mac_key";
CREATE UNIQUE INDEX "serials_live_serial_no_key" ON "serials"("tenant_id","material_id","serial_no") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "serials_live_mac_key" ON "serials"("tenant_id","mac_address") WHERE "mac_address" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "reels_live_reel_no_key" ON "reels"("tenant_id","material_id","reel_no") WHERE "deleted_at" IS NULL;
```
`schema.prisma`: `deletedAt` on `Serial` and `Reel`; delete both `@@unique` lines and leave a comment "live-row unique keys are partial indexes in the migration SQL (…)" as `Usage` does; `DeliveryReversal` with back-relations on `Tenant`, `User` (`DeliveryReversalCreatedBy`, `…UpdatedBy`) and `Delivery.reversal`. `down.sql`: guard `RAISE EXCEPTION` while any `delivery_reversals`, any `deleted_at IS NOT NULL`, or any `stock_movements.type = 'DELIVERY_REVERSAL'` row exists; drop the three live indexes; recreate the three originals; drop the table and the two columns; rebuild `MovementType` without the value using the rename-create-cast-drop sequence in `20261214160000_verifi_file_kinds/down.sql` (column `stock_movements.type`); `DELETE FROM "_prisma_migrations"`; `COMMIT`.

**Steps**
- [ ] **Failing tests**, new `describe('delivery reversal')` (`stockMain()` is delivery 1; get its id with `(await get(stock,'/deliveries'))[0].id`):
  1. Happy: `POST /deliveries/:id/reversal {reason:'Wrong PO'}` 201. `balance` of modem, cable, connector at `main` all 0. Serial and reel rows have `deletedAt`, DB still has them. New movements are `DELIVERY_REVERSAL`, negative, same `serialId`/`reelId`, `sourceType 'DELIVERY'`, `sourceId` = delivery. `GET /serials` and `GET /reels` omit them; `GET /stock/movements?sourceId=<delivery>` still shows 5 + 5 rows; `GET /deliveries/:id` returns `reversal.reason === 'Wrong PO'` and its `movements` are only the 5 `DELIVERY` rows; one `audit_log` row `delivery.reverse`; a second reversal 409; a reversal of an empty reason 400; `ledgerAgrees` for all three materials (extend the helper's serial count and reel sum with `deletedAt: null`).
  2. Re-entry: after the reversal deliver again with the same SN-A, MAC `AA:01`, `R-1` 201 (partial indexes); a third delivery repeating SN-A while the second is live 409; same MAC with another number 409; same reel number 409 (the live keys still hold).
  3. Blocked, all-or-nothing: `stockMain()`, then transfer SN-A to `crewLoc`, and 40 connectors to `crewLoc`, and transfer SN-B to crew and back (`HAS_OTHER_MOVEMENTS`), leaving SN-C intact. Reversal returns 409 with `blocking` equal (as a set, by `movementId` derived from the delivery's movements) to `[SN-A MOVED, SN-B HAS_OTHER_MOVEMENTS, connector BULK_SHORT]` and nothing else. Assert unchanged: movement count, `serial.count({ where: { deletedAt: { not: null } } }) === 0`, `deliveryReversal.count() === 0`, balances identical, SN-C still `GOOD` and not deleted (a blocked line must not leave earlier lines half done). A used reel (`usage` of 100 m after `stockCrew`) gives `REEL_USED`; a defective serial gives `SERIAL_NOT_GOOD`.
  4. A reversed serial is invisible to every write (table-driven after test 1's reversal, each expecting the stated result): transfer by `serialNos:['SN-A']` 409 `NOT_FOUND`; transfer by `serialIds` of the deleted row 409 `NOT_FOUND`; transfer of a reel by `reelNos` 409; `POST /serials/lookup {serialNos:['SN-A']}` returns `missing:['SN-A']`; `encodeUsage` with the deleted serial id 409; `PATCH /serials/:id` 404; `SERIAL_FOUND` of `SN-A` 201 (creates a live one); in `sar.e2e-spec.ts` the existing SAR-with-materials test gains a case where the new serial's row is soft-deleted and the request returns 400 `/unknown or already listed/`.
  5. Denial and tenant: `viewer`, `dispatcher` 403; no auth 401; `adminB` 404 and tenant A's data unchanged; `root` without tenant context still resolves by `tenantWhere` (reverses, as other super-admin writes do).
  6. Concurrent: `Promise.all` of two reversals gives `[201, 409]` and each balance dropped once (`ledgerAgrees`); a reversal racing `POST /transfers` of SN-A: exactly one 201, and if the transfer won, the reversal 409 names SN-A (`MOVED`); if the reversal won, the transfer 409; in both cases no deleted serial has a different `locationId` than `main` and `ledgerAgrees`. Hold-and-release variant with `untilBlocked`: hold `SELECT … FROM serials WHERE id = SN-A FOR UPDATE`, send the reversal, `await untilBlocked(prisma)`, release; the reversal then succeeds (it waits rather than reading stale state).
  7. Migration round trip on a disposable database: `migrate deploy`, run `down.sql` (empty tables, expect success), deploy again, `migrate diff --exit-code` equals 0. With one soft-deleted serial present `down.sql` raises and changes nothing (check `_prisma_migrations` row is still there).
- [ ] Run `-t "delivery reversal"`. Expected: FAIL (404 on the route; the re-entry test fails on the old total index).
- [ ] Schema, migration, shared constants (labels, `MOVEMENT_TYPES`, enum spec), `db:generate`.
- [ ] Add `deletedAt: null` to every serial/reel read or conditional write named in Review Focus 1, and `type: 'DELIVERY'` to `delivery()`'s movement query. Re-run Task 3 tests (its pre-checks now use live rows).
- [ ] Implement `reverseDelivery`. Algorithm:
  1. Resolve the delivery in tenant scope (404). Transaction (`LONG_TX`): `tx.deliveryReversal.create({ deliveryId, reason, tenantId, createdById, updatedById })` first; a P2002 becomes `ConflictException('This delivery was already reversed')` (second concurrent request waits here on the unique key).
  2. Read lines: `stockMovement.findMany({ where: { sourceType:'DELIVERY', sourceId: id, type:'DELIVERY' }, include: { material:{select:{code:true}}, serial:{select:{serialNo:true}}, reel:{select:{reelNo:true}} }, orderBy: { id:'asc' } })`.
  3. Lock rows in id order: `SELECT id FROM serials WHERE id = ANY($1) ORDER BY id FOR UPDATE` and the same for reels (serials before balances, the order `transfer()` already takes).
  4. Classify every line, collecting `DeliveryReversalBlock[]`: serial not `GOOD` gives `SERIAL_NOT_GOOD`; `locationId !== delivery.locationId` gives `MOVED`; a movement for the serial/reel outside `{ type:'DELIVERY', sourceId:id }` (`groupBy serialId`/`reelId`) gives `HAS_OTHER_MOVEMENTS`; reel `remainingMeters !== totalMeters` gives `REEL_USED`; bulk: sum of the delivery's lines per material greater than the balance at the location gives `BULK_SHORT` on each of that material's lines. Any block: `throw new ConflictException({ message: \`${n} line(s) cannot be undone\`, blocking })` (the transaction, including the reversal row, rolls back).
  5. Write: serials `updateManyAndReturn` `{ id in, status 'GOOD', locationId, deletedAt null }` set `deletedAt: new Date()`, `updatedById`; count must equal the number of lines, else 409 "changed meanwhile"; same for reels; then one `move({ type:'DELIVERY_REVERSAL', sourceType:'DELIVERY', sourceId:id, locationId: delivery.locationId, quantity: -line.quantity, serialId, reelId })` per line (a bulk shortfall that slipped through surfaces as the existing 409 from `move`); `audit(tx, { action:'delivery.reverse', entity:'deliveries', entityId:id, data:{ reason, lines: lines.length }, tenantId, actorId })`.
- [ ] Run `-t "delivery reversal"`, then the whole warehouse file, `sar.e2e-spec.ts`, and the full `pnpm test:e2e`. Expected: PASS.
- [ ] Do the round-trip and drift check from test 7 by hand and record the real output. `pnpm lint && pnpm typecheck`. Commit: `feat(api): reverse a delivery with soft-deleted serials and reels`.

---

## Task 6: Delivery sheet: Reverse delivery

**Files:** `apps/web/src/components/warehouse/delivery-sheet.tsx`, `reverse-delivery.tsx` (new), `apps/web/src/lib/warehouse.ts`, `…/deliveries/page.tsx`, `apps/web/e2e/delivery-reversal.spec.ts` (new).

**Interfaces**
- Consumes: `UndoUsageDialog` (`undo-usage.tsx`) as the model: `AlertDialog` + reason `Textarea` + `saving` ref + `onOpenAutoFocus`/`onCloseAutoFocus` focus handling; `ApiError.body` (read `blocking` as `rejections()` reads `invalid`); `REVERSAL_BLOCK_REASONS` labels.
- Produces:
  ```ts
  // lib/warehouse.ts: Delivery gains reversal: { id: string } | null; DeliveryDetail gains reversal: { reason: string; createdAt: string; createdBy: Name } | null
  export function blockers(error: unknown): DeliveryReversalBlock[]   // 409 body.blocking, [] otherwise
  // reverse-delivery.tsx
  export function ReverseDeliveryDialog(p: { delivery: DeliveryDetail; children: ReactElement; focusAfterSuccess: RefObject<HTMLElement | null> }): JSX.Element  // POST /deliveries/:id/reversal { reason }
  ```
  Invalidate `[path]` (the sheet), `/deliveries`, `/stock/summary`, `/stock/balances`, `/stock/movements`, `/serials`, `/reels`, `/dashboards/warehouse`.

**Steps**
- [ ] **Failing browser test** `e2e/delivery-reversal.spec.ts` (state through `apiCall`: a fresh delivery of 2 serials and 5 bulk; a second delivery whose serial is transferred away). Both schemes:
  - Sheet of the clean delivery shows a "Reverse delivery" button for `inventory`, none for `viewer` and `dispatch`. Click: the alert dialog focuses its description; "Reverse delivery" confirm is disabled until a reason is typed; submit three times (`triple`) posts once (`counter(...'/deliveries/.+/reversal')`); the dialog closes; the sheet shows a "Reversed" `StatusBadge` and the reason, the button is gone, Items still listed, and focus lands on the sheet's heading; the Deliveries list row shows the Reversed badge; Stock no longer counts the serials; Serials search finds none.
  - Blocked delivery: the confirm returns 409; the dialog stays open and lists the blocking lines ("SN-X: moved to another location") in an `Alert`, `role="alert"`; nothing changed in the sheet; Escape returns focus to the Reverse delivery button.
  - Screenshots of the sheet before, blocked, and after, in both schemes; 390 px: the sheet and dialog do not scroll horizontally.
- [ ] Run it. Expected: FAIL, no button.
- [ ] Implement. In `DeliverySheet`: show `Reverse delivery` (`variant="outline"`, under the details list) when `can(me,'WAREHOUSE','U') && !d.reversal`; when reversed, a `StatusBadge tone="danger"` "Reversed" in the header description and a "Reversal" section (reason, who, when via `dateTime`). Reword the note to "A delivery can't be edited. If it was entered wrongly, reverse it; a transfer or an adjustment corrects the rest." Deliveries list: Reversed badge in the Date cell. Movements page: `DELIVERY_REVERSAL` renders through `MOVEMENT_TYPE_LABEL`; its quantity is negative so `Qty signed` already shows the minus sign.
- [ ] Run `delivery-reversal`, `deliveries`, `warehouse-ux` (W7, W8), `movements`. Expected: PASS.
- [ ] `pnpm lint && pnpm typecheck && pnpm test:governance`. Commit: `feat(web): reverse a delivery from its sheet`.

---

## Task 7: Overview API and reorder level

**Files:** `schema.prisma`, `apps/api/prisma/migrations/20261222030000_material_reorder_level/{migration.sql,down.sql}`, `apps/api/src/reference-data/reference-data.dto.ts`, `apps/api/src/reports/dashboards.service.ts`, `reports.controller.ts`, `apps/api/test/warehouse.e2e-spec.ts`.

**Interfaces**
- Consumes: `DashboardsService.context(user, q, module)`, `readScope`, `inRange(c, col)`, `this.rows(sql)`, `DashboardQuery`.
- Produces:
  ```ts
  // schema: Material.reorderLevel Int? @map("reorder_level")
  // migration: ALTER TABLE "materials" ADD COLUMN "reorder_level" INTEGER; ADD CONSTRAINT "materials_reorder_level_nonneg" CHECK ("reorder_level" IS NULL OR "reorder_level" >= 0);
  // down.sql: drop constraint and column, delete _prisma_migrations row
  // DTO (UpdateMaterialDto, inherited by Create): @IsOptional() @IsInt() @Min(0) @Max(999_999_999) reorderLevel?: number | null;   (null clears)
  // dashboards.service.ts
  warehouse(user: AuthUser, q: DashboardQuery): Promise<{
    from: string; to: string;
    lowStock: { materialId: string; code: string; description: string; kind: string; unit: string; onHand: number; reorderLevel: number | null; state: 'LOW' | 'ZERO' }[];
    byLocation: { locationId: string; name: string; type: string; unit: string; quantity: number; materials: number }[];
    usage: { materialId: string; code: string; unit: string; crew: string; used: number }[] | null;           // null without USAGE read
    exceptions: { unreceivedPullOuts: { jobOrderId: string; joNumber: string }[]; swapsMissingProvenance: { usageId: string; jobOrderId: string; joNumber: string; serialNo: string | null }[] } | null;  // null without USAGE read
  }>
  // controller: @Permission('REPORTS','R') @Get('dashboards/warehouse')
  ```

**Steps**
- [ ] **Failing tests** (new `describe('warehouse overview')`, URL `/dashboards/warehouse?from=2026-11-01&to=2026-11-30`):
  1. Reorder level: `http().patch('/materials/<id>').send({ reorderLevel: 5 })` 200 and read back; `null` clears; `-1` 400; `viewer` 403; `adminB` 404.
  2. Low and zero: set connector `reorderLevel` 50 with 50 at `main` gives a `LOW` row `onHand 50`; 49 gives none. Transfer 40 to crew: `onHand 10` (crew holdings do not count) and `LOW`. Move every modem to crew: modem `ZERO` (delivered, 0 in warehouses). A material only delivered wrongly and then reversed (Task 5) is not listed; a never-delivered material with no level is not listed; deactivated material not listed; a reel's `reorderLevel` compares with meters.
  3. By location: rows for `main` and `crewLoc` per unit with `quantity > 0` only; a location with only zero balances is absent.
  4. Usage this period: after `stockCrew()` + resolved JO + usage of 100 m and 1 modem, rows `{ code:'DROP-1', crew:'Crew 1', used:100 }`; a reversed usage drops out; `from`/`to` use the tenant timezone (a usage `created_at` set to 2026-11-30T17:00Z counts on 12-01).
  5. Exceptions: a RESOLVED MODEM_PULL_OUT job order with no received unit is in `unreceivedPullOuts` and leaves once `receivePullOut` runs; a live swap whose PULL_OUT movement has `serial_id` or `previous_customer_id` null (set with `prisma.stockMovement.update` in the test) is in `swapsMissingProvenance`; a reversed usage is not.
  6. Permission and tenancy: `dispatcher`, `viewer`, `stock`, `admin` 200; a `SALES_AGENT` 403 (no Warehouse read, from `context()`); a role restricted from USAGE (`roleModuleRestriction.create`) gets 200 with `usage: null` and `exceptions: null`; `adminB` sees empty arrays and none of tenant A's materials; `root` without `tenantId` 400; `to < from` 400; range over 366 days 400; no auth 401. Read-only: movement and row counts unchanged by the call.
- [ ] Run `-t "warehouse overview"`. Expected: FAIL, 404.
- [ ] Migration (`--create-only`, hand-add the CHECK), schema, DTO, `db:generate`.
- [ ] Implement `warehouse()` with `Promise.all` of four `rows(Prisma.sql…)` queries. Non-obvious SQL (the rest is plain joins on `materials`, `units`, `stock_balances`, `stock_locations`, `usages`, `crews`, `job_orders`, `modem_pull_outs`; scope every query by `tenant_id = ${c.tenantId}::uuid`):
  ```sql
  -- low and zero: warehouse-type stock only
  WITH wh AS (SELECT b.material_id, sum(b.quantity)::int AS on_hand FROM stock_balances b
              JOIN stock_locations l ON l.id = b.location_id AND l.type = 'WAREHOUSE' WHERE b.tenant_id = $t GROUP BY 1),
  x AS (SELECT m.*, u.name AS unit, coalesce(wh.on_hand, 0) AS on_hand,
          (coalesce(wh.on_hand, 0) = 0 AND EXISTS (SELECT 1 FROM stock_movements mv WHERE mv.material_id = m.id AND mv.type = 'DELIVERY'
             AND NOT EXISTS (SELECT 1 FROM delivery_reversals r WHERE r.delivery_id = mv.source_id))) AS zero,
          (m.reorder_level IS NOT NULL AND coalesce(wh.on_hand, 0) <= m.reorder_level) AS low
        FROM materials m JOIN units u ON u.id = m.unit_id LEFT JOIN wh ON wh.material_id = m.id WHERE m.tenant_id = $t AND m.is_active)
  SELECT id AS "materialId", code, description, kind, unit, on_hand AS "onHand", reorder_level AS "reorderLevel",
         CASE WHEN zero THEN 'ZERO' ELSE 'LOW' END AS state FROM x WHERE zero OR low ORDER BY zero DESC, code
  ```
  Usage: `stock_movements mv JOIN usages us ON us.id = mv.source_id AND us.reversed_at IS NULL JOIN stock_locations l ON l.id = mv.location_id LEFT JOIN crews cr ON cr.stock_location_id = l.id` where `mv.type = 'USAGE' AND mv.source_type = 'USAGE'` and `inRange(c,'mv.created_at')`, `sum(-mv.quantity)` grouped by material, unit and `coalesce(cr.name::text, l.name::text)`. Unreceived pull-outs: `job_orders j LEFT JOIN modem_pull_outs p ON p.job_order_id = j.id WHERE j.type = 'MODEM_PULL_OUT' AND j.status = 'RESOLVED' AND j.deleted_at IS NULL AND p.serial_id IS NULL`. Swap provenance: live usages with a `PULL_OUT` movement where `mv.serial_id IS NULL OR mv.previous_customer_id IS NULL` (per `WAREHOUSE-CUTOVER.md`). Gate the last two with `readScope(this.prisma, user, 'USAGE')`, as `businessCenter` gates NETWORK.
- [ ] Run `-t "warehouse overview"`, the whole file, `reports.e2e-spec.ts`. Expected: PASS.
- [ ] Migration round trip and drift check as in Task 3. `pnpm lint && pnpm typecheck`. Commit: `feat(api): warehouse overview data and material reorder level`.

---

## Task 8: Overview screen and Setup reorder level

**Files:** `apps/web/src/app/(app)/warehouse/overview/page.tsx` (new), `…/layout.tsx`, `…/setup/page.tsx`, `apps/web/src/lib/warehouse.ts`, `apps/web/e2e/overview.spec.ts` (new), `roles.spec.ts`.

**Interfaces**
- Consumes: `useWarehouseQuery<T>(path, params)` (sends `tenantId`), `DateRangeFields`, `monthToDate`, `rangeError`, `readRange`, `ReportingTable` from `components/reporting/common`, `useMe().tenant?.timezone`, `LoadError`, `Qty`, `PageHeader`, `Link`.
- Produces: `Overview` type in `lib/warehouse.ts` mirroring Task 7's response; `Material.reorderLevel: number | null`; `FieldSpec.nullable?: boolean` in Setup (a cleared number sends `null` on edit; today a blank number on edit is omitted, so a level could never be cleared); Setup materials field `{ key: "reorderLevel", label: "Reorder level", kind: "number", optional: true, nullable: true }` with hint "In the material's own unit (meters for reels). Warehouses only." and a Reorder level column; layout tab `{ href: "/warehouse/overview", label: "Overview", allowed: can(me,"WAREHOUSE","R") && can(me,"REPORTS","R") }` placed before Stock.

**Steps**
- [ ] **Failing browser test** `e2e/overview.spec.ts` (state via `apiCall`: set a reorder level above current stock on one material through Setup in the test, create a usage and an unreceived pull-out). Both schemes:
  - Overview is the tab before Stock; page shows four sections as `ReportingTable`s titled "Low and zero stock", "Stock by location", "Usage this period", "Open exceptions", each row with a link: low/zero and by-location rows go to `/warehouse/movements?materialId=` / `?locationId=`; usage rows to `/warehouse/usage?materialId=&from=&to=`; pull-out rows to `/warehouse/usage?q=<JO>`. Assert no `canvas`, no `svg[role=img]` charts, state badges use text ("Low", "Zero").
  - Period: change From/To with the `DatePicker`s and Apply; an inverted range shows the `rangeError` text and does not fetch; empty state "No data for this period." / "Nothing needs attention."
  - A 503 on `/dashboards/warehouse` shows `LoadError` and Retry returns focus to the tab panel (the dashboard page's pattern); after Retry the data renders.
  - `dispatch` sees Overview; a role with REPORTS restricted does not see the tab and `/warehouse/overview` shows `AccessDenied`.
  - Setup: edit a material, set Reorder level 25, save, Overview reflects it after reload; clear it, save, the level is `null` (API read); three submits post once; non-numeric input shows the existing "Enter a whole number, 0 or more." hint.
  - Keyboard: Tab reaches each link and the Apply button in order, focus rings visible; 390 px: tables scroll inside `ScrollableTable`, page has no horizontal scroll. Screenshots in both schemes inspected.
- [ ] Run it. Expected: FAIL, no Overview tab.
- [ ] Implement the page as a client component with `Suspense` not required (no `useSearchParams`); range in `useState(monthToDate(tz))` applied by a form like `dashboard/page.tsx` lines 62-90. Invalidation: the Adjust, reversal and Setup mutations already invalidate `/dashboards/warehouse` or `REF_PATHS` (add `/dashboards/warehouse` to Setup's `REF_PATHS`). `useWarehouseQuery` key is `[path, params, tenantId]`, so invalidating by `["/dashboards/warehouse"]` matches.
- [ ] Update `roles.spec.ts` `TABS`/line-50 for Overview. Run `overview`, `roles`, `setup`, `reference-data`, `warehouse-ux`, `shell-navigation`, `cross-module-accessibility`. Expected: PASS.
- [ ] `pnpm lint && pnpm typecheck && pnpm test:governance`. Commit: `feat(web): Warehouse Overview and reorder level in Setup`.

---

## Task 9: Docs and final verification

**Files:** `docs/plan/LEGACY-PARITY.md`, `docs/plan/PROGRESS-REPORT.md`, `docs/plan/WAREHOUSE-CUTOVER.md`.

- [ ] `LEGACY-PARITY.md`: line 76 (F5 delivery edit, delete or reversal) becomes **REPLACED** (reversal document, `0015`); line 77 (Stock adjustments) **BUILT** (kinds); line 78 (F6 Transfers) **BUILT** (list, detail, tab); line 94 (F18 Warehouse dashboard) **PARTIAL**: Overview is tables and counts only, no charts and no team points, deliberately (surface brief); summary line 123 and the open checklist items at 131-132 updated. Tick boxes only for what was verified.
- [ ] `WAREHOUSE-CUTOVER.md`: add "Corrections and reversal" under the integrity section: deploy the three migrations before the new API; `down.sql` refuses while it would lose data; the importer writes live rows and must not rely on the removed compound unique keys; a reversed delivery's serial numbers are reusable.
- [ ] `PROGRESS-REPORT.md`: update the status date and add a short entry (CLAUDE.md "Progress reporting"): what shipped, and only results actually produced by the runs below (counts printed by the tools, not estimates), remaining launch work. Hosted CI, the owner's merge and the post-merge check go into a docs-only follow-up PR.
- [ ] Final gates on the branch, recording the real output: `pnpm install --frozen-lockfile`; `pnpm --filter @nexus/shared --filter @nexus/verifi-shared build`; `pnpm --filter @nexus/api db:generate`; `pnpm lint && pnpm typecheck && pnpm test`; `pnpm test:governance`; `pnpm test:e2e`; `pnpm test:browser`; `git diff --check`; `git status` shows no change under `apps/web/src/components/ui/` or `ui-governance.json`. Open and inspect every new screenshot.
- [ ] Request an independent fresh-context review against this plan and the spec; fix findings with tests. Commit: `docs: record warehouse corrections, reversal and Overview`.
