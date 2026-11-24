# UI-4 Warehouse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warehouse screens in `apps/web` (Stock, Deliveries, Movements, Serials & reels, Recoveries, Setup) plus the five small API changes they need, ready for daily use at Cutover A.

**Architecture:** API first: shared enums and the paste parser go in `packages/shared`, the API gains a serial lookup, transfers by number with a structured 409, creator/serial names in reads, and a SUPER_ADMIN `tenantId` on warehouse reads. Then the web: one route per tab under `app/(app)/warehouse/`, a shared layout with the tab bar, and one reusable scan/paste component used by deliveries and transfers.

**Tech Stack:** NestJS + Prisma + Vitest e2e (API, ESM, relative imports end in `.js`); Next.js 16 App Router + shadcn/ui + Tailwind v4 + TanStack Query (web); pnpm workspace, Node 24.

**Spec:** `docs/superpowers/specs/2026-11-23-ui-4-warehouse-design.md` (read it with this plan). Product context for design work: `apps/web/PRODUCT.md`, `docs/design/DESIGN-SYSTEM.md`.

## Global Constraints

- Follow `CLAUDE.md` rules: every endpoint guarded, tenant scoping in the API, no hard deletes, no hand-run SQL. No Prisma schema change is needed by this plan.
- Next.js here is v16 with breaking changes: read the relevant guide in `apps/web/node_modules/next/dist/docs/` before writing routes or layouts (`apps/web/AGENTS.md`).
- No new npm dependencies. shadcn components may be added with the shadcn CLI (it uses the installed `radix-ui`).
- No invented numbers: no cost, price, value, deltas or totals the API does not return. Never sum quantities across different materials' units.
- Buttons are shown with `can(me, module, action)` from `apps/web/src/lib/nav.ts`; the server decides.
- Status labels and tones come from `packages/shared` (`labels.ts`), never hard-coded in a screen.
- Copy follows the existing screens: sentence case, plain words, the API's error message shown as is in a toast.
- Every web screen works at 375 px wide (tables scroll inside their card) and at 1440 px.
- Before any UI edit, read impeccable's `reference/craft-floor.md` (skill base dir `C:/Users/Administrator/.claude/plugins/cache/impeccable/impeccable/4.8.2/skills/impeccable`). Mode: Operate. The look extends the incumbent shell; no new visual language.
- CI must stay green: `pnpm lint && pnpm typecheck && pnpm test`, plus `pnpm test:e2e` for API tasks. Build shared first (`pnpm --filter @nexus/shared build`) after changing it.

## Review Focus

1. **Scanner input noise:** a barcode scanner sends `\r\n` or trailing spaces; pasted Excel columns carry tabs and blank lines. Expected: trimmed, blank lines skipped, never a serial ending in whitespace. Pinned in Task 1 (`parseSerialLines`) and Task 8 (scan field trims).
2. **The same serial scanned twice:** expected to be flagged once in the list and never sent twice. Pinned in Task 8 (component dedupes) and Task 4 (API rejects duplicate `serialNos` with 400).
3. **SUPER_ADMIN with no tenant picked:** expected a "Pick a tenant in the sidebar" empty state, not a wall of 400 errors. Pinned in Task 5 (layout guard).
4. **Stock moved between lookup and submit:** another user transfers a serial after the form checked it. Expected: the server's 409 is mapped back onto that row, nothing else is cleared. Pinned in Task 4 (structured body) and Task 9 (row mapping).
5. **A serial number that exists under two materials:** expected not to be flagged as a duplicate when delivering the other material, and a transfer scan to ask for the material rather than guess. Pinned in Task 3 (lookup by material) and Task 9 (ambiguous scan).

---

### Task 1: Shared warehouse enums, labels, paste parser; recoveries permission; decision amendments

**Files:**
- Create: `packages/shared/src/warehouse.ts`, `packages/shared/src/warehouse.spec.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/labels.ts`, `packages/shared/src/permissions.ts:101`, `packages/shared/src/permissions.spec.ts`
- Modify: `apps/api/src/shared-enums.spec.ts`, `apps/api/src/warehouse/warehouse.dto.ts:22`, `apps/api/src/reference-data/reference-data.dto.ts:83-84`
- Modify: `docs/decisions/0003-roles-and-permissions.md`, `docs/decisions/0004-tenancy.md`

**Interfaces:**
- Produces (from `@nexus/shared`):
  - `MATERIAL_KINDS = ['SERIALIZED','REEL','BULK'] as const`, `type MaterialKind`
  - `LOCATION_TYPES = ['WAREHOUSE','CREW','OTHER'] as const`, `type LocationType`
  - `SERIAL_STATUSES = ['GOOD','INSTALLED','DEFECTIVE','PULLED_OUT','TERMINATED'] as const`, `type SerialStatus`
  - `MOVEMENT_TYPES = ['DELIVERY','TRANSFER_OUT','TRANSFER_IN','USAGE','USAGE_REVERSAL','PULL_OUT','TERMINATION','ADJUSTMENT'] as const`, `type MovementType`
  - `TRANSFER_REJECT_REASONS = ['NOT_FOUND','WRONG_LOCATION','NOT_GOOD'] as const`, `type TransferRejectReason`
  - `interface TransferRejection { value: string; reason: TransferRejectReason; locationId?: string }`
  - `parseSerialLines(text: string): { serialNo: string; macAddress?: string }[]`
  - Labels/tones: `MATERIAL_KIND_LABEL`, `LOCATION_TYPE_LABEL`, `SERIAL_STATUS_LABEL`, `SERIAL_STATUS_TONE`, `MOVEMENT_TYPE_LABEL`

- [ ] **Step 1: Write the failing parser test** in `packages/shared/src/warehouse.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { parseSerialLines } from './warehouse.js';

describe('parseSerialLines', () => {
  it('reads one serial per line with an optional MAC after a tab, comma or spaces', () => {
    expect(parseSerialLines('SN1\tAA:01\r\n\r\nSN2, BB:02\n  SN3  \nSN4   CC:03\n')).toEqual([
      { serialNo: 'SN1', macAddress: 'AA:01' },
      { serialNo: 'SN2', macAddress: 'BB:02' },
      { serialNo: 'SN3' },
      { serialNo: 'SN4', macAddress: 'CC:03' },
    ]);
  });
  it('keeps duplicates for the caller to flag', () => {
    expect(parseSerialLines('SN1\nSN1')).toHaveLength(2);
  });
  it('returns nothing for blank input', () => {
    expect(parseSerialLines(' \n\t\n')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @nexus/shared test`
Expected: FAIL, cannot resolve `./warehouse.js`.

- [ ] **Step 3: Implement `packages/shared/src/warehouse.ts`** with the constants above and `parseSerialLines`: split on `\r?\n`, trim, skip blanks, split each line on `/[\t,\s]+/`, first token is `serialNo`, second (if any) is `macAddress`, extra tokens ignored. Export it from `index.ts`. Add the labels in `labels.ts`, using DESIGN-SYSTEM § 7 for `SERIAL_STATUS_TONE`: `GOOD` success, `PULLED_OUT` warning, `DEFECTIVE` danger, `INSTALLED` and `TERMINATED` neutral. Labels in sentence case: "Serialized", "Reel", "Bulk"; "Warehouse", "Crew", "Other"; "Good", "Installed", "Defective", "Pulled out", "Terminated"; "Delivery", "Transfer out", "Transfer in", "Usage", "Usage reversal", "Pull-out", "Termination", "Adjustment".

- [ ] **Step 4: Recoveries permission.** In `permissions.ts`, set `TERMINATED_SUBSCRIBERS: { SUPER_ADMIN: 'RCU', ADMIN: 'RCU', BC_OFFICER: 'RC', INVENTORY_STAFF: 'RC', VIEWER: 'R' }`. Add to `permissions.spec.ts`:

```ts
expect(permissionScope('INVENTORY_STAFF', 'TERMINATED_SUBSCRIBERS', 'C')).not.toBeNull();
expect(permissionScope('INVENTORY_STAFF', 'TERMINATED_SUBSCRIBERS', 'U')).toBeNull();
expect(permissionScope('DISPATCH', 'TERMINATED_SUBSCRIBERS', 'R')).toBeNull();
```

- [ ] **Step 5: API uses the shared enums.** Add `['MaterialKind', MATERIAL_KINDS, MaterialKind]`, `['LocationType', LOCATION_TYPES, LocationType]`, `['SerialStatus', SERIAL_STATUSES, SerialStatus]` and `['MovementType', MOVEMENT_TYPES, MovementType]` to the `it.each` table in `apps/api/src/shared-enums.spec.ts`. Replace the local consts in `warehouse.dto.ts:22` and `reference-data.dto.ts:83-84` with imports from `@nexus/shared`.

- [ ] **Step 6: Decision amendments.** Append a section `## Amendments` to both decisions:
  - **0003:** "2026-11-23: `INVENTORY_STAFF` gets RC on Terminated subscribers. The recovered unit arrives at the warehouse; legacy allowed only Admin and BC Officer (Inventory FEATURES F13). Matrix row updated." Also update the row at line 69 so the INVENTORY_STAFF column reads `RC`.
  - **0004:** "2026-11-23: on warehouse reads (stock, serials, reels, movements, deliveries, recoveries, warehouse reference lists, serial lookup) a `SUPER_ADMIN` names the tenant with `tenantId`, which is required; other roles' `tenantId` is ignored. Collection days already work this way. Other reads are unchanged."

- [ ] **Step 7: Run the checks**

Run: `pnpm --filter @nexus/shared build && pnpm --filter @nexus/shared test && pnpm --filter @nexus/api test && pnpm typecheck`
Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/shared apps/api/src/shared-enums.spec.ts apps/api/src/warehouse/warehouse.dto.ts apps/api/src/reference-data/reference-data.dto.ts docs/decisions/0003-roles-and-permissions.md docs/decisions/0004-tenancy.md
git commit -m "feat(shared): warehouse enums, labels, serial paste parser; inventory staff record recoveries"
```

---

### Task 2: SUPER_ADMIN tenant on warehouse reads; names in reads

**Files:**
- Modify: `apps/api/src/common/tenant-scope.ts`
- Modify: `apps/api/src/warehouse/warehouse.dto.ts` (`StockQuery`), `warehouse.controller.ts`, `warehouse.service.ts`
- Modify: `apps/api/src/reference-data/reference-data.dto.ts` (`ListReferenceQuery`), `reference-data.controller.ts` (warehouse routes and `GET /tools` only), `reference-data.service.ts` (`list`)
- Test: `apps/api/test/warehouse.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `tenantRead(user: AuthUser, requested?: string): { tenantId: string }` in `common/tenant-scope.ts`. SUPER_ADMIN without `requested` → `BadRequestException('tenantId is required')`; other roles → their own tenant, `requested` ignored. Built on `tenantForCreate`.
  - `StockQuery.tenantId?: string` (`@IsOptional() @IsUUID()`), inherited by `MovementsQuery` and `SerialsQuery`. `ListReferenceQuery.tenantId?: string` likewise.
  - `ReferenceDataService.list(user, model, includeInactive = false, scope: { tenantId?: string } = tenantWhere(user))`. Only warehouse routes pass `tenantRead(...)`; sales and settings routes keep the default, so their behaviour is unchanged.
  - Response additions: each movement has `serial: { serialNo } | null`, `reel: { reelNo } | null`, `createdBy: { firstName, lastName }`. Each delivery and recovery has `createdBy: { firstName, lastName }`.

- [ ] **Step 1: Write the failing e2e tests** in a new `describe('super admin tenant and names', …)` in `warehouse.e2e-spec.ts`. Reuse the file's setup; add `root = await bearer(app, rootUser)` from `createSuperAdmin` and keep `tenantA`/`tenantB` ids in outer `let`s.

```ts
it('requires a super admin to name the tenant on warehouse reads, and scopes to it', async () => {
  await stockMain();
  for (const url of ['/stock/summary', '/stock/movements', '/serials', '/deliveries', '/materials', '/stock-locations', '/terminated-subscriber-recoveries']) {
    await http().get(url).set('Authorization', root).expect(400);
  }
  expect(await get(root, `/serials?tenantId=${tenantB}`)).toEqual([]);
  expect(await get(root, `/serials?tenantId=${tenantA}`)).toHaveLength(3);
  expect(await get(stock, `/serials?tenantId=${tenantB}`)).toHaveLength(3); // ignored for tenant users
  expect(await get(root, '/plans')).toBeDefined(); // non-warehouse reads unchanged
});

it('names the serial, reel and creator on movements, deliveries and recoveries', async () => {
  await stockMain();
  const moves = await get(stock, '/stock/movements');
  expect(moves.find((m: any) => m.serialId).serial.serialNo).toMatch(/^SN-/);
  expect(moves.find((m: any) => m.reelId).reel.reelNo).toBe('R-1');
  expect(moves[0].createdBy).toEqual({ firstName: expect.any(String), lastName: expect.any(String) });
  expect((await get(stock, '/deliveries'))[0].createdBy.firstName).toEqual(expect.any(String));
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @nexus/api test:e2e -- warehouse`
Expected: FAIL (super admin gets 200, `serial` undefined).

- [ ] **Step 3: Implement.** Add `tenantRead`. In `WarehouseService`, the reads `summary`, `balances`, `movements`, `serials`, `reels`, `deliveries` and `recoveries` take the scope from `tenantRead(user, q.tenantId)` in place of `tenantWhere(user)`. `summary` gets a query param (`StockQuery`); `delivery(id)` and the file routes stay ID-based with `tenantWhere`. Add the `include`s listed above (`createdBy: { select: { firstName: true, lastName: true } }`). In the reference-data controller, the warehouse `GET` routes (units, categories, stock-locations, materials, tools) pass `tenantRead(user, q.tenantId)` as `scope`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm --filter @nexus/api test:e2e -- warehouse tenancy tool-declarations`
Expected: PASS. The existing tests must still pass, because tenant users are unaffected. Fix any existing test where a SUPER_ADMIN reads warehouse data without `tenantId` by adding it.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src apps/api/test/warehouse.e2e-spec.ts
git commit -m "feat(api): super admin names the tenant on warehouse reads; names in movements"
```

---

### Task 3: `POST /serials/lookup`

**Files:**
- Modify: `apps/api/src/warehouse/warehouse.dto.ts`, `warehouse.controller.ts`, `warehouse.service.ts`
- Test: `apps/api/test/warehouse.e2e-spec.ts`

**Interfaces:**
- Consumes: `tenantRead` (Task 2).
- Produces: `POST /serials/lookup`, `@Permission('WAREHOUSE', 'R')`, `@HttpCode(200)`.
  - Body `SerialLookupDto { serialNos?: string[]; macAddresses?: string[]; materialId?: string; locationId?: string; tenantId?: string }`. Each array is `@ArrayMaxSize(2000) @ArrayUnique()`, items `@IsString() @MinLength(1) @MaxLength(100)` and trimmed with `@Transform`. At least one array must be non-empty, otherwise 400.
  - Response `{ found: { id, serialNo, macAddress, materialId, locationId, status }[]; missing: string[] }`.
  - `found` holds serials whose `serialNo` is in `serialNos` (narrowed by `materialId` and `locationId` when given), plus serials whose `macAddress` is in `macAddresses`, with no material or location narrowing because MACs are unique per tenant.
  - `missing` holds the `serialNos` with no match, in the caller's order.

- [ ] **Step 1: Write the failing e2e tests** in `describe('serial lookup', …)`:

```ts
it('matches exactly, by material and location, and reports what is missing in order', async () => {
  await stockMain();
  const r = await post(stock, '/serials/lookup', { serialNos: ['SN-C', 'SN', 'SN-A', 'NOPE'], materialId: modem }).expect(200);
  expect(r.body.found.map((s: any) => s.serialNo).sort()).toEqual(['SN-A', 'SN-C']);
  expect(r.body.missing).toEqual(['SN', 'NOPE']);
  expect((await post(stock, '/serials/lookup', { serialNos: ['SN-A'], locationId: crewLoc }).expect(200)).body.missing).toEqual(['SN-A']);
});

it('returns every material holding the same number, and finds MAC clashes', async () => {
  await stockMain();
  const unit2 = (await prisma.material.findFirstOrThrow({ where: { id: modem } })).unitId;
  const box = await id(post(stock, '/materials', { code: 'BOX-1', description: 'Box', unitId: unit2, kind: 'SERIALIZED' }));
  await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: box, serials: [{ serialNo: 'SN-A' }] }] }).expect(201);
  expect((await post(stock, '/serials/lookup', { serialNos: ['SN-A'] }).expect(200)).body.found).toHaveLength(2);
  expect((await post(stock, '/serials/lookup', { macAddresses: ['AA:01'] }).expect(200)).body.found[0].serialNo).toBe('SN-A');
});

it('stays in the tenant and needs warehouse read', async () => {
  await stockMain();
  expect((await post(adminB, '/serials/lookup', { serialNos: ['SN-A'] }).expect(200)).body.missing).toEqual(['SN-A']);
  await post(stock, '/serials/lookup', {}).expect(400);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @nexus/api test:e2e -- warehouse`
Expected: FAIL with 404 on `/serials/lookup`.

- [ ] **Step 3: Implement `lookupSerials(user: AuthUser, dto: SerialLookupDto)`** in `WarehouseService` as one `findMany` with `OR` over the two lists, scoped by `tenantRead`. Register the route **before** any `serials/:id`-style route (there is none today; keep it that way).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm --filter @nexus/api test:e2e -- warehouse`
Expected: PASS.

- [ ] **Step 5: Commit** with message `feat(api): exact batch serial lookup for scan checks`.

---

### Task 4: Transfers by serial and reel number, structured 409

**Files:**
- Modify: `apps/api/src/warehouse/warehouse.dto.ts` (`TransferItemDto`), `warehouse.service.ts` (`transfer`)
- Test: `apps/api/test/warehouse.e2e-spec.ts`

**Interfaces:**
- Consumes: `TransferRejection`, `TransferRejectReason` from `@nexus/shared` (Task 1).
- Produces:
  - `TransferItemDto` gains `serialNos?: string[]` and `reelNos?: string[]` (`@ArrayUnique() @ArrayMaxSize(2000)` / `500`, trimmed strings 1–100). An item with both `serialIds` and `serialNos`, or both `reelIds` and `reelNos`, is a 400.
  - Every transfer rejection for serials or reels, by ID or by number, throws `new ConflictException({ message, invalid: TransferRejection[] })` listing **all** bad entries of the whole request. `value` is the number when sent by number, the ID when sent by ID. Reasons:
    - `NOT_FOUND`: no such serial or reel of the item's material in the tenant.
    - `WRONG_LOCATION`: it exists but is elsewhere; `locationId` is where it is (null while installed).
    - `NOT_GOOD`: a serial at the source whose status isn't `GOOD`.
  - `message`: `"${n} item(s) are not in stock at the source location"`.

- [ ] **Step 1: Write the failing e2e tests** in `describe('transfers by number', …)`:

```ts
it('moves serials and reels named by number', async () => {
  await stockMain();
  await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'Issue', items: [
    { materialId: modem, serialNos: ['SN-A', 'SN-B'] }, { materialId: cable, reelNos: ['R-1'] },
  ] }).expect(201);
  expect(await balance(modem, crewLoc)).toBe(2);
});

it('rejects the whole transfer and names every bad number with its reason', async () => {
  await stockCrew(); // SN-A, SN-B now at crewLoc
  await prisma.serial.update({ where: { id: await serialId('SN-C') }, data: { status: 'DEFECTIVE' } });
  const r = await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [
    { materialId: modem, serialNos: ['SN-A', 'SN-C', 'NOPE'] },
  ] }).expect(409);
  expect(r.body.invalid).toEqual(expect.arrayContaining([
    { value: 'SN-A', reason: 'WRONG_LOCATION', locationId: crewLoc },
    { value: 'SN-C', reason: 'NOT_GOOD' },
    { value: 'NOPE', reason: 'NOT_FOUND' },
  ]));
  expect(await balance(modem, crewLoc)).toBe(2); // nothing moved
});

it('returns the same body shape on the ID path, and refuses both forms or duplicates in one item', async () => {
  await stockCrew();
  const a = await serialId('SN-A');
  const r = await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialIds: [a] }] }).expect(409);
  expect(r.body.invalid).toEqual([{ value: a, reason: 'WRONG_LOCATION', locationId: crewLoc }]);
  await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialIds: [a], serialNos: ['SN-C'] }] }).expect(400);
  await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialNos: ['SN-C', 'SN-C'] }] }).expect(400);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @nexus/api test:e2e -- warehouse`
Expected: FAIL (400 on unknown property `serialNos`, or a message-only 409).

- [ ] **Step 3: Implement.** Inside the transaction, before any update, resolve every SERIALIZED and REEL item to rows: one `findMany` per item by `materialId` + `serialNo in` / `reelNo in` (or `id in`) in the tenant. Classify each entry into the reasons above, collect them across all items, and throw the structured 409 if any were collected. Then run the existing `updateMany` + `move` loop on the resolved IDs. Keep the `count !== ids.length` guard as the race backstop, throwing the same shape with `NOT_GOOD` for the rows it can't account for (re-read them to classify).

- [ ] **Step 4: Run the whole API suite**

Run: `pnpm --filter @nexus/api test:e2e && pnpm --filter @nexus/api lint`
Expected: PASS, including the existing `transfers` tests (they assert 409, which still holds).

- [ ] **Step 5: Commit** with message `feat(api): transfers by serial and reel number with a structured rejection`.

---

### Task 5: Warehouse web foundation and design direction

**Files:**
- Modify: `apps/web/src/lib/api.ts` (`ApiError` keeps the body)
- Create: `apps/web/src/lib/warehouse.ts`
- Create: `apps/web/src/app/(app)/warehouse/layout.tsx`
- Modify: `apps/web/src/lib/types.ts` only if a shared type belongs there (prefer `lib/warehouse.ts`)

**Interfaces:**
- Produces:
  - `ApiError` gains `readonly body?: unknown`. `api()` passes the parsed JSON as the 4th constructor argument.
  - In `lib/warehouse.ts`:
    - Types: `Material`, `StockLocation`, `Unit`, `Category`, `Tool`, `Serial`, `Reel`, `Movement`, `Delivery`, `DeliveryDetail`, `Recovery`, `SummaryRow`, `Balance`, mirroring the API responses (Task 2's additions included).
    - `useWarehouseQuery<T>(path: string, params?: Record<string, string | number | boolean | null | undefined>, enabled?: boolean)`: a `useQuery` that adds `tenantId` from `useSession()` and keys on `[path, params, tenantId]`.
    - `useRefs()`: `{ materials, locations, units, categories }` as `Map<string, T>` plus arrays, loaded whole once (`includeInactive: true`, so old movements still resolve their names).
    - `rejections(error: unknown): TransferRejection[]`: reads `ApiError.body.invalid`.
  - The layout renders the `PageHeader`-compatible tab bar: Stock `/warehouse`, Deliveries `/warehouse/deliveries`, Movements `/warehouse/movements`, Serials & reels `/warehouse/serials`, Recoveries `/warehouse/recoveries` (only if `can(me,'TERMINATED_SUBSCRIBERS','R')`), Setup `/warehouse/setup`. The active tab comes from `usePathname()` (prefix match, Stock exact) with `aria-current="page"`. When `me.role === 'SUPER_ADMIN'` and `useSession().tenantId` is null, it renders an empty state "Pick a tenant in the sidebar to see its warehouse." in place of `children`.

- [ ] **Step 1: Design direction.** Run impeccable for this surface: run `impeccable context --target apps/web/src/app/(app)/warehouse` (it now finds `apps/web/PRODUCT.md`), follow `reference/new-work.md` for an *extension* of the incumbent world (Operate mode, code-first), and read `reference/craft-floor.md`. Write the resulting surface brief where impeccable says. Keep the decisions it records (tab bar style, KPI card treatment without deltas, table density, scan list styling) for Tasks 6–11.

- [ ] **Step 2: Implement** the `ApiError.body` change, `lib/warehouse.ts` and the layout. Read the Next 16 layout docs in `node_modules/next/dist/docs/` first.

- [ ] **Step 3: Verify**

Run: `pnpm --filter @nexus/web lint && pnpm --filter @nexus/web typecheck`
Expected: PASS. Then `pnpm --filter @nexus/api start:dev` and `pnpm --filter @nexus/web dev`, sign in as an INVENTORY_STAFF user and open `/warehouse`: the tab bar shows with Stock active (the page body may still be the placeholder). Sign in as SUPER_ADMIN with no tenant picked: the empty state shows.

- [ ] **Step 4: Commit** with message `feat(web): warehouse layout, tab bar and data hooks`.

---

### Task 6: Stock page and adjust dialog

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/page.tsx`
- Create: `apps/web/src/components/warehouse/adjust-dialog.tsx`

**Interfaces:**
- Consumes: `useWarehouseQuery`, `useRefs`, the types (Task 5).
- Produces: `AdjustDialog({ open, onOpenChange, materialId?, locationId? })`. It offers BULK materials only and takes a signed integer `quantityDelta` ≠ 0 and a reason of 1–500 characters. It POSTs `/stock-adjustments` (with `tenantId` for SUPER_ADMIN), shows a confirm step that states the change ("Remove 5 pc of FC-1 from Main?"), invalidates `/stock/summary`, `/stock/balances` and `/stock/movements` on success, and shows the API message in a toast on error.

- [ ] **Step 1: Build the page** per the spec's Stock section:
  - Header actions: New delivery (link), New transfer (link), each shown with `can(me,'WAREHOUSE','C')`; Adjust stock shown with `can(me,'WAREHOUSE','U')`.
  - KPI cards from `/stock/summary`, SERIALIZED rows only.
  - Table from the summary, with client-side search on code and description and filters for kind and category. Units come from `useRefs().units`.
  - A 360 px side panel (a sheet below 1024 px, `useIsLarge`): recent movements when nothing is selected; the selected material's `/stock/balances?materialId` and its last 10 movements, with "View all →" linking to `/warehouse/movements?materialId=…`.
  - Skeletons while loading, and an empty state ("No materials yet" plus a link to Setup when the role can create).
- [ ] **Step 2: Verify**

Run: `pnpm --filter @nexus/web lint && pnpm --filter @nexus/web typecheck`
Expected: PASS. In the browser with seeded data (create a unit, two locations, one material of each kind, and a delivery through the API or the Task 8 form): the KPIs equal the summary's SERIALIZED totals; selecting a row shows its balances; an adjustment of −1 on a BULK material updates the row; a VIEWER sees no action buttons; at 375 px the table scrolls inside its card and the panel opens as a sheet.
- [ ] **Step 3: Commit** with message `feat(web): warehouse stock overview and stock adjustments`.

---

### Task 7: Movements and Serials & reels pages

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/movements/page.tsx`, `apps/web/src/app/(app)/warehouse/serials/page.tsx`

**Interfaces:**
- Consumes: `useWarehouseQuery`, `useRefs`, `useCursor`/`CursorPager`/`PAGE_SIZE`, `AdjustDialog` (Task 6), the labels and tones (Task 1).

- [ ] **Step 1: Movements:**
  - Filters for material and location, read from and written to the URL search params (`useSearchParams` / `router.replace`); `cursor.reset()` when a filter changes.
  - Columns per the spec. Quantity is signed with the material's unit; the source links to `/warehouse/deliveries?open=<sourceId>` when `sourceType === 'DELIVERY'`, otherwise shows the movement type label. Times use `dateTime(…, me.tenant?.timezone)`.
  - The Adjust stock button follows the same rule as Task 6.
- [ ] **Step 2: Serials & reels:** shadcn `Tabs`.
  - **Serials:** debounced (`useDeferredValue`) search on `serialNo`, filters for status, material and location, `CursorPager`, a status badge with `SERIAL_STATUS_TONE`, and the location name, or "Installed" when the location is null.
  - **Reels:** filters for material and location; whole list paged in the browser at 25 rows; meters remaining.
- [ ] **Step 3: Verify:** lint and typecheck PASS. In the browser: filtering movements by material survives a reload (URL); "View all →" from Stock lands pre-filtered; Next/Previous work past 25 rows; searching `SN-` narrows serials.
- [ ] **Step 4: Commit** with message `feat(web): warehouse movements ledger, serials and reels`.

---

### Task 8: Serial entry component, deliveries list, detail and new delivery

**Files:**
- Create: `apps/web/src/components/warehouse/serial-entry.tsx`
- Create: `apps/web/src/app/(app)/warehouse/deliveries/page.tsx`, `apps/web/src/components/warehouse/delivery-sheet.tsx`
- Create: `apps/web/src/app/(app)/warehouse/deliveries/new/page.tsx`

**Interfaces:**
- Consumes: `parseSerialLines` (Task 1), `POST /serials/lookup` (Task 3), `useWarehouseQuery`/`useRefs` (Task 5).
- Produces: `SerialEntry` and `SerialRow`:

```ts
export interface SerialRow { serialNo: string; macAddress?: string; problem?: string; serialId?: string }
export function SerialEntry(props: {
  rows: SerialRow[];
  onChange: (rows: SerialRow[]) => void;
  withMac?: boolean;            // deliveries: show and accept MAC addresses
  label: string;                // e.g. "ONU-1 serials"
}): JSX.Element;
```

The component owns entry only: a scan input (Enter adds the trimmed value and keeps focus), a paste textarea with an "Add" button (runs `parseSerialLines`), and duplicate flagging within `rows` (the problem text is "Scanned twice"; the duplicate isn't added a second time). It shows a count and offers per-row removal. The caller fills `problem` and `serialId` from its own lookups, and the component renders rows with a `problem` in the danger tone, with the text.

- [ ] **Step 1: Deliveries list and sheet:**
  - The list (`/deliveries`, location filter, `CursorPager`) shows date, location, MRF no., shipping no. and created by.
  - `?open=<id>` opens `DeliverySheet` for `/deliveries/:id`. The sheet shows the header fields, its movements as items (material, serial/reel no., quantity), and documents:
    - upload with `can(me,'WAREHOUSE','C')`, as `FormData` to `/deliveries/:id/files`; the accepted types are the API's, and the API's message is shown on refusal
    - download through `downloadFile`
    - delete with `can(me,'WAREHOUSE','U')` and a confirm step
  - The sheet says "Deliveries can't be edited. Correct a mistake with a transfer or an adjustment."
- [ ] **Step 2: New delivery page:**
  - Header fields: location select (WAREHOUSE type first), delivery date (default today in the tenant's timezone), MRF no., shipping no., remarks.
  - An items list with an "Add material" picker; each item renders by kind:
    - SERIALIZED: `SerialEntry withMac`. Debounced 400 ms, the item calls `/serials/lookup` with `{ serialNos, macAddresses, materialId }` and marks rows "Already in stock records" (serial hit) or "MAC already used by <serialNo>" (MAC hit).
    - REEL: rows of reel no., meters (default 2000) and an optional serial.
    - BULK: quantity.
  - Submit is disabled while any row has a problem. It POSTs `/deliveries` (with `tenantId` for SUPER_ADMIN), then navigates to `/warehouse/deliveries?open=<id>` with a toast "Delivery saved. Attach its documents here." On error it shows the API message and keeps every input.
- [ ] **Step 3: Verify:** lint and typecheck PASS. In the browser:
  - Paste `SN-1\tAA:01\nSN-2\n\nSN-1` → 2 rows, plus one "Scanned twice" notice.
  - Scan with Enter adds and keeps focus.
  - Re-delivering an existing serial of the same material is flagged before submit; the same number under a different material is not.
  - The saved delivery opens with its items; a PDF uploads and downloads.
  - At 375 px the form is usable without horizontal page scroll.
- [ ] **Step 4: Commit** with message `feat(web): deliveries with scan and paste entry, documents`.

---

### Task 9: New transfer

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/transfers/new/page.tsx`

**Interfaces:**
- Consumes: `SerialEntry`/`SerialRow` (Task 8), `/serials/lookup` (Task 3), the transfer-by-number API and `rejections()` (Tasks 4, 5), `/reels`, `/stock/balances`.

- [ ] **Step 1: Build the form** per the spec's New transfer section:
  - From and to selects; "to" lists CREW locations first when "from" is a WAREHOUSE, and the same location can't be picked for both. Remarks are required.
  - SERIALIZED items:
    - Each item has a material. When the user scans before picking one, the first scan's lookup decides it only if all matches share one material; otherwise the row says "Pick the material: this number exists under X and Y".
    - Lookup with `{ serialNos, materialId, locationId: from }` (debounced 400 ms) plus one without `locationId` for the misses, to name where they are. Row problems: "Not found", "At <location name>", "Installed", "<status label>, not good".
  - REEL items: pick from the source's `/reels?locationId=from`, or scan a reel no. matched against that list.
  - BULK items: quantity, with "Available: N <unit>" from `/stock/balances?materialId&locationId=from`, warning when the quantity is above it.
  - Submit sends `serialNos` / `reelNos` (never IDs), with remarks.
    - On a 409, `rejections(error)` marks each matching row with the reason text, and nothing is cleared.
    - On success, a toast "Transfer saved", then navigate to `/warehouse/movements`.
- [ ] **Step 2: Verify:** lint and typecheck PASS. In the browser with two tabs:
  - Tab 1 scans `SN-A` (OK). Tab 2 transfers `SN-A` away. Tab 1 submits: the `SN-A` row shows "At <crew location>", and other rows keep their state.
  - A number under two materials asks for the material.
  - A BULK quantity over the available amount warns, and the server refusal shows as a toast.
- [ ] **Step 3: Commit** with message `feat(web): stock transfers by scanned serial number`.

---

### Task 10: Recoveries

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/recoveries/page.tsx`

**Interfaces:**
- Consumes: `/terminated-subscriber-recoveries` (GET, POST), `/customers?q=` search, `/serials/lookup`, `fullName`, `fromLocalInput`/`nowLocalInput` from `lib/format.ts`.

- [ ] **Step 1: Build the page:**
  - The list shows customer (name, account no.), serial, location, pulled-out date, crew, NAP code and created by, with a location filter and `CursorPager`.
  - "Record recovery" is shown with `can(me,'TERMINATED_SUBSCRIBERS','C')` and opens a dialog with:
    - customer search (debounced, `/customers?q=`, pick one)
    - serial no.: lookup must find exactly one serial with status `INSTALLED`; otherwise "Not installed (<status label>)" or "Not found"
    - receiving location, pulled-out date-time (default now), crew name, NAP code, remarks
  - The server's 409, raised when that serial was already recovered, shows as a toast.
- [ ] **Step 2: Verify:** lint and typecheck PASS. In the browser as INVENTORY_STAFF: record a recovery of an installed serial (install one via the API usage route in a seeded JO, or set `status` in the dev DB through the API's usage flow); the row appears; the serial now shows "Terminated" on Serials. As DISPATCH: no Recoveries tab.
- [ ] **Step 3: Commit** with message `feat(web): terminated-subscriber recoveries`.

---

### Task 11: Setup

**Files:**
- Create: `apps/web/src/app/(app)/warehouse/setup/page.tsx`

**Interfaces:**
- Consumes: `GET/POST/PATCH` `/units`, `/categories`, `/stock-locations`, `/materials`, `/tools`. Field names come from `CreateNamedDto`, `CreateStockLocationDto`, `CreateMaterialDto` and the tools DTO in `apps/api/src/reference-data/reference-data.dto.ts`; read them, don't guess.

- [ ] **Step 1: Build the page:**
  - Sub-tabs Materials, Units, Categories, Locations and Tools. Tools is hidden when `!can(me,'TECHNICIAN_PORTAL','R')`.
  - Each tab is a whole-list table paged in the browser, with a "Show inactive" toggle (`includeInactive`).
  - Create (C) and edit (U) dialogs; the active switch is part of edit. Material kind is set at create and read-only on edit. A location shows its type.
  - Saving invalidates the list and `useRefs()`, and a duplicate name or code shows the API's message.
- [ ] **Step 2: Verify:** lint and typecheck PASS. In the browser: create a unit, category, location and material; the material appears in the Stock table with zeros; deactivate it and it disappears from pickers but its old movements still show its name.
- [ ] **Step 3: Commit** with message `feat(web): warehouse setup lists`.

---

### Task 12: Finish: design review, docs, full checks

**Files:**
- Modify: `docs/plan/WEB-UI.md` (§ 4 UI-4 and UI-3), `docs/plan/MIGRATION-PLAN.md` (§ Phase 4 status), `docs/design/DESIGN-SYSTEM.md` (§ 9)

- [ ] **Step 1: Impeccable checks.** Run `impeccable detect --json apps/web/src/app/(app)/warehouse apps/web/src/components/warehouse` once and fix what it finds. Then dispatch the `impeccable:impeccable-finish-reviewer` agent against the warehouse screens and the spec, and apply its material fixes.
- [ ] **Step 2: Docs.**
  - `WEB-UI.md` UI-4: mark built and move the usage, pull-out receipt and tool-declaration rows to UI-3.
  - `MIGRATION-PLAN.md` Phase 4 status: add "2026-11-23: web UI built (UI-4); usage encoding, pull-out receipt and technician declarations come with UI-3", and list the new API routes (`POST /serials/lookup`, transfers by number, `tenantId` on warehouse reads).
  - `DESIGN-SYSTEM.md` § 9: add the row "KPI deltas and cost / price / value columns (inventory mockup) → not shown; Nexus stores no history or prices".
- [ ] **Step 3: Full checks**

Run: `pnpm --filter @nexus/shared build && pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`
Expected: all PASS.

- [ ] **Step 4: Commit** with message `docs: UI-4 warehouse built`.
