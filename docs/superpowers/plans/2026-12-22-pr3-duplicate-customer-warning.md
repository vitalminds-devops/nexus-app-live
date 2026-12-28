# PR 3: Duplicate-customer warning, implementation plan

> **For agentic workers:** use `superpowers:subagent-driven-development` or `superpowers:executing-plans`. Steps use checkboxes. Test first, run it red, then implement.

**Goal:** Creating a customer or a new-prospect lead first asks the API whether the same person already exists in the tenant. If so, an alert dialog offers "Use this customer" or "Save as new anyway". The warning never blocks and the check never writes.

**Architecture:** One pure normalizer in `packages/shared` decides identity (name + birthday + mobile). `POST /customers/duplicate-check` loads the tenant's non-deleted customers with that birthday and compares in code with the same function. The web calls it from submit in `CustomerForm` and in the sales `LeadDialog`; a failed check falls through to save.

**Tech stack:** NestJS + Prisma (no schema change), Vitest (shared unit, API e2e on PostgreSQL), Next.js + official shadcn `alert-dialog` (already installed), Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-22-legacy-parity-gaps-design.md`](../specs/2026-12-22-legacy-parity-gaps-design.md) § PR 3. Rule source: [0007](../../decisions/0007-customer-identity.md).

## Spec conflicts (found in the code)

1. **"Use this customer" can fail for a Sales Agent.** The spec makes matches tenant-wide, but `CustomersService.scope()` limits a `SALES_AGENT` (`JOB_ORDERS` `R:own`) to customers they created, so `GET /customers/:id` is 404 and `POST /leads` says "Unknown customer" for someone else's match. This plan does not widen read access. The web fetches the chosen customer, and on a failure shows "Could not open that customer. You may not have access to it." and keeps the form. **Owner question:** should an agent be allowed to attach a lead to any tenant customer?
2. **Edit is not covered.** The spec names the new-customer and new-lead forms only. The endpoint takes `excludeId` (tested), but the edit form does not call it.
3. **Permission.** The spec says "roles that may create customers and leads". Customer create is `@Permission('JOB_ORDERS', 'C')`, lead create `@Permission('SALES', 'C')`, prospect `@Permission('SALES', 'C', { module: 'JOB_ORDERS', action: 'C' })`. All three allow the same six roles (SUPER_ADMIN, ADMIN, SALES_SUPPORT, SALES_AGENT, DISPATCH, BC_OFFICER), so the check uses `@Permission('JOB_ORDERS', 'C')`; Task 2 pins the role set.
4. **Retry hazard not in the spec.** The lead form's lost-response retry (`submission.current`) would match the customer its own earlier save created. The check is skipped once a submission exists.

## Global constraints

- Rule (0007): name + birthday + mobile all present and equal after normalization, within the caller's tenant, `deleted_at IS NULL`. Any of the three missing: no match. Warns, never blocks, never writes.
- Normalizer: name lower-cased, accents and punctuation removed, whitespace collapsed; mobile = last ten digits; birthday compared as a date.
- Response: at most 5 matches, each `{ id, name, accountNumber, status, mobileLast4 }` and nothing else. POST so personal data stays out of URLs.
- No schema change, no migration, no new dependency, no edit to `apps/web/src/components/ui/*`, no `ui-governance.json` exception, no native controls (use `Button`, `AlertDialog*`).
- Every endpoint guarded; tenant from the caller (`tenantForCreate`), never trusted from the client except SUPER_ADMIN naming one. ESM: relative imports end in `.js`.
- Evidence: Vitest on PostgreSQL for denial, tenant isolation, soft-delete; Playwright in light and dark with keyboard and focus. Final gate: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:governance && pnpm test:e2e && pnpm test:browser`, then a fresh-context review.
- Do not set the 0007 status line. Q0007-1 and Q0007-2 stay open.

## Review focus (each has a pinning test)

1. **Variants and gaps.** `0917…`, `+63917…`, `63917…`, accents (`MARÍA`), `O'Neil`, double spaces, birthday as `Date` or ISO string, and a missing birthday or mobile must behave per the rule. Task 1 (units), Task 2.
2. **Leaks.** Another tenant's customer, a soft-deleted customer, the customer being edited (`excludeId`), and extra fields in a match. Task 2.
3. **A failed check must not block saving.** Network abort, 403 and 500 fall through to save, with no duplicate message. Tasks 3 and 4.
4. **Retry self-match.** The lead form retry after a lost response must not warn about its own committed customer. Task 4.
5. **Double submit and focus.** Enter twice sends one check and one save; after the dialog closes focus is inside the form, never `BODY`. Tasks 3 and 4.

## File structure

| File | Change |
| --- | --- |
| `packages/shared/src/customer-identity.ts` | New: normalizers, `identityKey`, `DuplicateMatch`. |
| `packages/shared/src/customer-identity.spec.ts` | New unit tests. |
| `packages/shared/src/index.ts` | Export the new module. |
| `apps/api/src/customers/customers.dto.ts` | Add `DuplicateCheckDto`. |
| `apps/api/src/customers/customers.service.ts` | Add `duplicateCheck`. |
| `apps/api/src/customers/customers.controller.ts` | Add `POST duplicate-check`, declared before `:id` routes. |
| `apps/api/test/customer-duplicates.e2e-spec.ts` | New API e2e. |
| `apps/web/src/lib/duplicate-check.ts` | New: `checkDuplicates`, never throws. |
| `apps/web/src/components/duplicate-customer-dialog.tsx` | New: the alert dialog. |
| `apps/web/src/components/customer-form.tsx` | Check on create submit; `onUseExisting`. |
| `apps/web/src/app/(app)/customers/page.tsx` | Pass `onUseExisting={setSelected}` (line 232). |
| `apps/web/src/app/(app)/sales/page.tsx` | `LeadDialog.submit` checks new prospects. |
| `apps/web/e2e/duplicate-customer.spec.ts` | New Playwright spec. |
| `docs/decisions/0007-customer-identity.md`, `docs/plan/LEGACY-PARITY.md`, `docs/plan/PROGRESS-REPORT.md` | Docs, Task 6. |

---

## Task 1: Shared normalizer

**Files:** create `packages/shared/src/customer-identity.ts`, `packages/shared/src/customer-identity.spec.ts`; edit `packages/shared/src/index.ts`.

**Produces:**
```ts
export interface IdentityProbe { firstName?: string | null; lastName?: string | null; birthday?: string | Date | null; mobileNumber?: string | null }
export interface DuplicateMatch { id: string; name: string; accountNumber: string | null; status: CustomerStatus; mobileLast4: string }
export function normalizeName(firstName: string | null | undefined, lastName: string | null | undefined): string | null
export function normalizeMobile(value: string | null | undefined): string | null   // last ten digits, null if fewer than ten
export function normalizeBirthday(value: string | Date | null | undefined): string | null // 'YYYY-MM-DD'
export function identityKey(p: IdentityProbe): string | null   // null if any part is missing
```
Middle name is ignored (it is often omitted); this is a call to confirm with the owner.

- [ ] **Step 1: failing test** `customer-identity.spec.ts`
```ts
import { describe, expect, it } from 'vitest';
import { identityKey, normalizeBirthday, normalizeMobile, normalizeName } from './customer-identity.js';

describe('customer identity', () => {
  it('agrees across mobile forms', () => {
    for (const m of ['09171234567', '+639171234567', '639171234567', '+63 917-123 4567', '(0917) 123 4567'])
      expect(normalizeMobile(m)).toBe('9171234567');
  });
  it('needs ten digits', () => {
    expect(normalizeMobile('12345')).toBeNull();
    expect(normalizeMobile('')).toBeNull();
    expect(normalizeMobile(null)).toBeNull();
  });
  it('folds accents, case, punctuation and spaces in names', () => {
    expect(normalizeName('  MARÍA  ', 'de la Cruz')).toBe('maria de la cruz');
    expect(normalizeName('Joe', "O'Neil.")).toBe('joe oneil');
    expect(normalizeName('Ana-Liza', 'Reyes')).toBe('ana liza reyes');
    expect(normalizeName('Ñoño', 'Peña')).toBe('nono pena');
  });
  it('treats a blank name part as missing', () => {
    expect(normalizeName('Ana', ' ')).toBeNull();
    expect(normalizeName(null, 'Reyes')).toBeNull();
  });
  it('reads a birthday from a date string, an ISO instant or a Date', () => {
    expect(normalizeBirthday('1990-05-17')).toBe('1990-05-17');
    expect(normalizeBirthday('1990-05-17T00:00:00.000Z')).toBe('1990-05-17');
    expect(normalizeBirthday(new Date('1990-05-17T00:00:00Z'))).toBe('1990-05-17');
    expect(normalizeBirthday('17/05/1990')).toBeNull();
    expect(normalizeBirthday(null)).toBeNull();
  });
  it('matches only when name, birthday and mobile are all present and equal', () => {
    const a = { firstName: 'Maria', lastName: 'Santos', birthday: '1990-05-17', mobileNumber: '09171234567' };
    expect(identityKey(a)).toBe(identityKey({ ...a, firstName: 'MARÍA', mobileNumber: '+63 917 123 4567', birthday: new Date('1990-05-17') }));
    expect(identityKey({ ...a, birthday: '1990-05-18' })).not.toBe(identityKey(a));
    expect(identityKey({ ...a, mobileNumber: '09171234568' })).not.toBe(identityKey(a));
    expect(identityKey({ ...a, birthday: null })).toBeNull();
    expect(identityKey({ ...a, mobileNumber: undefined })).toBeNull();
    expect(identityKey({ ...a, lastName: '' })).toBeNull();
  });
});
```
- [ ] **Step 2:** `pnpm --filter @nexus/shared test` fails (module missing).
- [ ] **Step 3: implement** `customer-identity.ts`
```ts
import type { CustomerStatus } from './business-center.js';

const clean = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function normalizeName(firstName: string | null | undefined, lastName: string | null | undefined) {
  const [f, l] = [clean(firstName ?? ''), clean(lastName ?? '')];
  return f && l ? `${f} ${l}` : null;
}
export function normalizeMobile(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}
export function normalizeBirthday(value: string | Date | null | undefined) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(value ?? '') ? value!.slice(0, 10) : null;
}
export function identityKey(p: IdentityProbe) {
  const parts = [normalizeName(p.firstName, p.lastName), normalizeBirthday(p.birthday), normalizeMobile(p.mobileNumber)];
  return parts.every((x) => x !== null) ? parts.join('|') : null;
}
// plus the two interfaces from "Produces"
```
Add `export * from './customer-identity.js';` to `index.ts`.
- [ ] **Step 4:** `pnpm --filter @nexus/shared test` passes, then `pnpm --filter @nexus/shared --filter @nexus/verifi-shared build` (api and web read the built package).
- [ ] **Step 5:** `git add packages/shared && git commit -m "feat(shared): customer identity normalizer"`

---

## Task 2: `POST /customers/duplicate-check`

**Files:** create `apps/api/test/customer-duplicates.e2e-spec.ts`; edit `customers.dto.ts`, `customers.service.ts`, `customers.controller.ts` (all under `apps/api/src/customers/`).

**Consumes:** `identityKey`, `normalizeBirthday`, `DuplicateMatch` (Task 1); `tenantForCreate` from `../common/tenant-scope.js`.
**Produces:** `POST /customers/duplicate-check` body `{ firstName, lastName, birthday?, mobileNumber?, excludeId?, tenantId? }` returns `DuplicateMatch[]` with status 200.

- [ ] **Step 1: failing e2e.** Follow `apps/api/test/sales.e2e-spec.ts` setup (`createApp`, `resetDb`, `createSuperAdmin`, `createTenant`, `createUser`, `bearer`). Users in tenant A: agent (`SALES_AGENT`), other agent, support, admin, dispatch, bc, tech, inventory, viewer; admin of tenant B; super admin. Seed with `post(agent, '/customers', …)` and `prisma.customer.update({ data: { deletedAt: new Date() } })`.
```ts
const base = { firstName: 'Maria', lastName: 'Santos', birthday: '1990-05-17', mobileNumber: '09171234567' };
const check = (auth: string, body: object) => post(auth, '/customers/duplicate-check', body);

it('matches across name, mobile and birthday forms and returns only the limited fields', async () => {
  const c = (await post(agent, '/customers', { ...base, accountNumber: 'A-1' }).expect(201)).body;
  const res = await check(support, { ...base, firstName: 'MARÍA', mobileNumber: '+63 917 123 4567' }).expect(200);
  expect(res.body).toEqual([{ id: c.id, name: 'Maria Santos', accountNumber: 'A-1', status: 'PROSPECT', mobileLast4: '4567' }]);
});
it('shows an agent matches created by someone else (tenant-wide)', async () => {
  await post(otherAgent, '/customers', base).expect(201);
  expect((await check(agent, base).expect(200)).body).toHaveLength(1);
});
it.each([['birthday'], ['mobileNumber']])('returns no match when %s is missing', async (k) => {
  await post(agent, '/customers', base).expect(201);
  expect((await check(agent, { ...base, [k]: undefined }).expect(200)).body).toEqual([]);
});
it('does not match a stored customer that lacks a birthday or mobile', async () => {
  await post(agent, '/customers', { firstName: 'Maria', lastName: 'Santos' }).expect(201);
  expect((await check(agent, base).expect(200)).body).toEqual([]);
});
it('does not match a different mobile or birthday', async () => { /* seed base; check {...base, mobileNumber:'09171234568'} and {...base, birthday:'1990-05-18'} -> [] */ });
it('never returns another tenant customer, even for SUPER_ADMIN naming tenant B', async () => {
  await post(adminB, '/customers', base).expect(201);
  expect((await check(agent, base).expect(200)).body).toEqual([]);
  expect((await check(root, { ...base, tenantId: tenantA }).expect(200)).body).toEqual([]);
  expect((await check(root, { ...base, tenantId: tenantBId }).expect(200)).body).toHaveLength(1);
  await check(root, base).expect(400); // SUPER_ADMIN must name a tenant
});
it('excludes soft-deleted customers', async () => {
  const c = (await post(agent, '/customers', base).expect(201)).body;
  await prisma.customer.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
  expect((await check(agent, base).expect(200)).body).toEqual([]);
});
it('excludes the customer being edited', async () => {
  const c = (await post(agent, '/customers', base).expect(201)).body;
  expect((await check(admin, { ...base, excludeId: c.id }).expect(200)).body).toEqual([]);
});
it('returns at most five matches', async () => { /* 6 customers with identical identity; expect length 5 */ });
it('never writes', async () => {
  await post(agent, '/customers', base).expect(201);
  const before = await prisma.customer.count();
  await check(agent, base).expect(200); await check(agent, { ...base, mobileNumber: '09999999999' }).expect(200);
  expect(await prisma.customer.count()).toBe(before);
});
it('allows the roles that may create customers and leads, and denies the rest', async () => {
  for (const t of [agent, support, dispatch, bc, admin]) await check(t, base).expect(200);
  for (const t of [tech, inventory, viewer]) await check(t, base).expect(403);
  await http().post('/customers/duplicate-check').send(base).expect(401);
});
it('validates the body', async () => {
  await check(agent, { ...base, firstName: '' }).expect(400);
  await check(agent, { ...base, birthday: 'nope' }).expect(400);
  await check(agent, { ...base, excludeId: 'x' }).expect(400);
});
```
- [ ] **Step 2:** `pnpm --filter @nexus/api test:e2e customer-duplicates` fails (404 on the route). Use a disposable `TEST_DATABASE_URL`.
- [ ] **Step 3: implement.**

`customers.dto.ts`:
```ts
export class DuplicateCheckDto {
  @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  @IsOptional() @IsDateString({ strict: true }) birthday?: string | null;
  @IsOptional() @IsString() @MaxLength(30) mobileNumber?: string | null;
  @IsOptional() @IsUUID() excludeId?: string;
  // SUPER_ADMIN only (0004).
  @IsOptional() @IsUUID() tenantId?: string;
}
```
`customers.service.ts` (import `identityKey`, `normalizeBirthday`, `type DuplicateMatch` from `@nexus/shared`):
```ts
/** 0007: same normalized name + birthday + mobile in the caller's tenant. Tenant-wide on purpose (owner's call), so a SALES_AGENT sees others' customers, with limited fields. */
async duplicateCheck(user: AuthUser, dto: DuplicateCheckDto): Promise<DuplicateMatch[]> {
  const tenantId = tenantForCreate(user, dto.tenantId);
  const key = identityKey(dto);
  const birthday = normalizeBirthday(dto.birthday);
  if (!key || !birthday) return [];
  // shortcut: no birthday index; (tenant, birthday) is a small set. Add an index if a tenant outgrows it.
  const rows = await this.prisma.customer.findMany({
    where: { tenantId, deletedAt: null, birthday: new Date(birthday), ...(dto.excludeId && { id: { not: dto.excludeId } }) },
    orderBy: { id: 'desc' },
    take: 500,
  });
  return rows
    .filter((c) => identityKey(c) === key)
    .slice(0, 5)
    .map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`, accountNumber: c.accountNumber, status: c.status, mobileLast4: c.mobileNumber!.replace(/\D/g, '').slice(-4) }));
}
```
`customers.controller.ts`, above `@Get()`:
```ts
@Permission('JOB_ORDERS', 'C') // the roles allowed to create customers and leads (same six)
@HttpCode(200)
@Post('duplicate-check')
duplicateCheck(@CurrentUser() user: AuthUser, @Body() dto: DuplicateCheckDto) {
  return this.customers.duplicateCheck(user, dto);
}
```
Add `HttpCode` to the `@nestjs/common` import.
- [ ] **Step 4:** the e2e passes; `pnpm --filter @nexus/api typecheck && pnpm --filter @nexus/api lint`.
- [ ] **Step 5:** `git add apps/api && git commit -m "feat(api): customer duplicate check"`

---

## Task 3: Alert dialog and the new-customer form

**Files:** create `apps/web/src/lib/duplicate-check.ts`, `apps/web/src/components/duplicate-customer-dialog.tsx`, `apps/web/e2e/duplicate-customer.spec.ts`; edit `customer-form.tsx`, `apps/web/src/app/(app)/customers/page.tsx`.

**Produces:**
```ts
// lib/duplicate-check.ts
export async function checkDuplicates(probe: { firstName: string; lastName: string; birthday?: string; mobileNumber?: string; tenantId?: string | null; excludeId?: string }): Promise<DuplicateMatch[]>
// Skips the request when identityKey(probe) is null. Any error returns [] (never throws, never shown).

// components/duplicate-customer-dialog.tsx
export function DuplicateCustomerDialog(p: { matches: DuplicateMatch[] | null; onUse: (m: DuplicateMatch) => void; onSaveAnyway: () => void; onBack: () => void }): JSX.Element
// AlertDialog open={matches !== null}. Title "Possible existing customer". One row per match: name, account number (or "No account yet"), status badge via CUSTOMER_STATUS_LABEL, "ends in 4567", Button "Use this customer" (aria-label `Use this customer: ${name}`). Footer: AlertDialogCancel "Back to form" (onBack, also Escape), AlertDialogAction "Save as new anyway". Content spreads useReturnFocus() from "@/lib/focus".

// CustomerForm gains: onUseExisting?: (c: Customer) => void
```
`CustomerForm.submit` (create only; edit unchanged): `if (busy.current) return;` set `busy.current = true` and `checking` state (disables Save, label "Checking…"); build `body` as today (extract into `buildBody(form)`); `const found = await checkDuplicates({ ...pick(body), tenantId })`; if `found.length` set `pending = { body, found }` and release `busy`; else `save.mutate(body)`. `busy` is released in `save.onSettled`. Dialog callbacks: `onSaveAnyway` -> `save.mutate(pending.body)`; `onBack` -> clear `pending`; `onUse(m)` -> `api<Customer>('GET', '/customers/' + m.id)` then `onUseExisting?.(c); onOpenChange(false)`, on failure `setError('Could not open that customer. You may not have access to it.')`. The `AlertDialog` renders as a sibling of the form `Dialog` inside a fragment.

- [ ] **Step 1: failing Playwright** `apps/web/e2e/duplicate-customer.spec.ts` (house header: `captureFailures(); test.use({ actionTimeout: 10_000 }); resetAndSeed()` in `beforeEach`; `signIn(browser, "admin")`). Helper `fillCustomer(dialog, { first, last, mobile, day })` fills "First name", "Last name", "Mobile number" and uses `pickDay(page, "Birthday", day)`; use a day about 40 days ago so the picker pages at most two months (the rule is date-only). Helper `createCustomer(page, …)` opens "New customer", fills, clicks `Save`, waits for "Customer created". Loop `for (const scheme of ["light", "dark"] as const)` with `page.emulateMedia({ colorScheme: scheme })`.
```ts
test(`New customer warns on a probable duplicate and can be resolved by keyboard (${scheme})`, async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("/customers");
  await createCustomer(page, { first: "Maria", last: "Santos", mobile: "09171234567", day });   // no match: saves
  await page.getByRole("button", { name: "New customer" }).click();
  const form = page.getByRole("dialog", { name: "New customer" });
  await fillCustomer(form, { first: "MARÍA", last: "Santos", mobile: "+63 917 123 4567", day });
  await form.getByRole("button", { name: "Save", exact: true }).click();
  const warn = page.getByRole("alertdialog", { name: "Possible existing customer" });
  await expect(warn).toContainText("Maria Santos");
  await expect(warn).toContainText("4567");
  await expect(warn).not.toContainText("0917");                 // only the last four digits
  await page.screenshot({ path: test.info().outputPath(`duplicate-${scheme}.png`) });
  // Escape returns to the form: nothing saved, focus inside the form
  await page.keyboard.press("Escape");
  await expect(warn).toBeHidden();
  await expect(form.locator(":focus")).toHaveCount(1);
  expect(await customerCount(page, "Santos")).toBe(1);
  // Save as new anyway
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Save as new anyway" }).click();
  await expect(page.getByText("Customer created")).toBeVisible();
  expect(await customerCount(page, "Santos")).toBe(2);
});
test(`Use this customer opens the existing customer by keyboard (${scheme})`, …);  // Tab to "Use this customer: Maria Santos", Enter; the detail heading "Maria Santos" is visible; count stays 1
test("a failed check does not block saving", …);  // page.route('**/customers/duplicate-check', r => r.abort('failed')) then Save -> "Customer created", no alertdialog; repeat with r.fulfill({ status: 403 })
test("no request and no warning without a mobile or birthday", …);  // count duplicate-check requests = 0, save succeeds
test("double submit sends one check and one save", …);  // delay the check 500 ms, press Enter twice; expect 1 check request, 1 POST /customers, count 1 new
```
`customerCount` calls `GET ${API}/customers?q=…` with the page's bearer, as `sales.spec.ts` does (`route` captures `authorization`).
- [ ] **Step 2:** `pnpm --filter @nexus/web test:browser duplicate-customer` fails (no dialog).
- [ ] **Step 3:** implement `duplicate-check.ts`, `duplicate-customer-dialog.tsx`, the `CustomerForm` changes and `onUseExisting={setSelected}` on `customers/page.tsx:232`. Use only `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle`, `Badge`, `Button` from `components/ui`.
- [ ] **Step 4:** the spec passes; `pnpm --filter @nexus/web typecheck lint`, `pnpm test:governance`; open both screenshots and check contrast, the list layout and the focus ring.
- [ ] **Step 5:** `git add apps/web && git commit -m "feat(web): duplicate warning in the new-customer form"`

---

## Task 4: The new-lead form

**Files:** edit `apps/web/src/app/(app)/sales/page.tsx` (`LeadDialog.submit`, lines 456-463) and `apps/web/e2e/duplicate-customer.spec.ts`.

**Consumes:** `checkDuplicates`, `DuplicateCustomerDialog` (Task 3). Only the new-prospect branch (`!lead && !customer && newProspect`) checks, and only while `submission.current === null`.

Change: in `submit`, read `const form = new FormData(e.currentTarget)` first (`currentTarget` is null after an await). If a check applies: `saving.current = true`, `await checkDuplicates({ firstName, lastName, birthday, mobileNumber, tenantId })`; on matches set `duplicates` state and `saving.current = false`; else `save.mutate(form)`. Dialog actions: `onSaveAnyway` -> `saving.current = true; save.mutate(pendingForm)`; `onBack` -> clear; `onUse(m)` -> `api<Customer>('GET', '/customers/' + m.id)`, then `selectCustomer(c); setNewProspect(false)`, on failure `setError('Could not open that customer. You may not have access to it.')`. Render `<DuplicateCustomerDialog …/>` next to the form `Dialog`. The Save button also disables while the check runs.

- [ ] **Step 1: failing Playwright** (append, same light and dark loop; sign in as `sales-support` for the happy path and `sales` for the agent case):
```ts
test(`New lead prospect warns, Use this customer selects it (${scheme})`, …);
// Support creates Maria Santos on /customers. On /sales: "New lead" > "Add a new prospect", fill, Save.
// alertdialog "Possible existing customer" > "Use this customer: Maria Santos". Dialog closes, "Add a new prospect" form is gone,
// the customer chip "Maria Santos" is shown, Save creates the lead on that customer (POST /leads, not /leads/prospect), customers count stays 1.
test("Save as new anyway creates a second customer through /leads/prospect", …);
test("a retry after a lost response does not warn about its own save", …);
// First check: no match. Route POST /leads/prospect: fetch (commits), then abort. Save again ("Retry"): expect zero further
// duplicate-check requests and no alertdialog; the recovery path completes with one customer.
test("a failed check falls through to save", …);   // abort the duplicate-check; lead saved
test("Sales Agent cannot use another agent's match and keeps the form", …);
// Admin created the customer. Agent gets the alertdialog (tenant-wide), clicks Use this customer: the alert in the lead
// form reads "Could not open that customer. You may not have access to it.", the typed first and last name remain,
// focus is inside the dialog, nothing was created.
test("double Enter sends one check", …);
```
- [ ] **Step 2:** run `pnpm --filter @nexus/web test:browser duplicate-customer`, the new tests fail.
- [ ] **Step 3:** implement as above.
- [ ] **Step 4:** whole spec passes; re-run `pipeline.spec.ts` and `sales.spec.ts` (the quick-add retry flow must be unchanged: their prospects have no birthday or mobile, so no check runs); typecheck, lint, governance.
- [ ] **Step 5:** `git add apps/web && git commit -m "feat(web): duplicate warning in the new-lead form"`

---

## Task 5: Full gate and independent review

- [ ] Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:governance && pnpm test:e2e && pnpm test:browser`. Record the real counts and any failure.
- [ ] Request a fresh-context review (`superpowers:requesting-code-review`) focused on the five review-focus items. Fix findings, re-run.

## Task 6: Docs

**Files:** edit `docs/decisions/0007-customer-identity.md`, `docs/plan/LEGACY-PARITY.md`, `docs/plan/PROGRESS-REPORT.md`.

- [ ] `0007`: replace the bullet "Duplicate detection runs on normalized name + birthday + mobile number…" with the exact rule: name (first and last; middle ignored) lower-cased, accents and punctuation removed, whitespace collapsed; mobile compared by its last ten digits; birthday as a date; all three must be present and equal; within the tenant; soft-deleted rows excluded; matches are tenant-wide and show id, name, account number, status and the last four digits of the mobile; at most five; `POST /customers/duplicate-check`; checked on create of a customer and of a prospect lead, never on edit; it warns, never blocks and never writes; a failed check does not stop the save. **Leave the status line untouched**; Q0007-1 and Q0007-2 stay open.
- [ ] `LEGACY-PARITY.md`: change row "F1 Duplicate-client check" to BUILT with the endpoint and test names; tick the "Implement the duplicate-client warning…" decision only if the owner has answered. Record the agent "Use this customer" limit as an open item.
- [ ] `PROGRESS-REPORT.md`: update the status date, add a short PR 3 entry (what shipped, the verified commands and counts from Task 5, remaining launch work). Record only results actually seen. Hosted checks and the merge go into a docs-only follow-up PR.
- [ ] `git add docs && git commit -m "docs: duplicate-customer warning (decision 0007, parity, progress)"`. Do not merge.
