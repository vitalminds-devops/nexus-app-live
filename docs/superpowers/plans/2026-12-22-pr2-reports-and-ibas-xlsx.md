# PR 2: Reports and IBAS XLSX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal** — Export inventory summary and tool declarations to Excel, accept XLSX for IBAS uploads with the same all-or-nothing rules as CSV, and take the three legacy reports through an owner sign-off gate instead of guessing their columns.

**Architecture** — New definitions are entries in `REPORTS` (`apps/api/src/reports/definitions.ts`); the existing worker, job and download flow, and the web Reports screen need no change. IBAS gets one header-alias path, `parseIbasGrid(string[][])`, fed by `parseCsv` or by a new streaming XLSX reader in `ibas-xlsx.ts`.

**Tech stack** — NestJS, Prisma raw SQL, PostgreSQL, exceljs 4.4.0 (already installed), Vitest, Supertest, Playwright.

**Spec** — [`2026-12-22-legacy-parity-gaps-design.md`](../specs/2026-12-22-legacy-parity-gaps-design.md), "PR 2: Reports and IBAS XLSX" and "Settled after the builder check". Order in the spec: PR 1, PR 3, then this PR. Base checked: `b43e9cb`.

## Spec conflicts (found in the repo)

1. **`access.ts` has no type-to-module map.** It exports only `readScope(prisma, user, module)`. A report's module and own-scope rule are fields on its definition (`module`, `ownable`), used by `ReportsService.allowed()`. New types therefore touch `definitions.ts` only; `access.ts` stays unchanged and a test pins the role matrix.
2. **F15 gives no export columns.** `FEATURES.md` F15 (lines 147-153) and `API-INTEGRATIONS.md` (lines 93-94) name `/manage/tech-declaration-logs/export` and `/manage/tech-declarations/export-summary` and nothing else. The only column evidence is `DATABASE.md` 2.4 (lines 80-82). Task 6 states per column which line it comes from; the legacy grouping of the summary is UNKNOWN, so its shape is ours and goes to the owner.
3. **The sniffer does not "detect XLSX" by itself.** `sniff()` returns XLSX for any ZIP that contains `[Content_Types].xml` and has the extension `.xlsx`. A `.docx` renamed `.xlsx` passes, so the reader must fail cleanly when there is no worksheet. A CSV named `.xlsx` is rejected by `sniff`.
4. **"Before the sheet is materialized" needs more than the size cap.** Multer holds the whole upload in memory (`uploadInterceptor`, 20 MB). A 20 MB ZIP can inflate far more, so the reader streams (`ExcelJS.stream.xlsx.WorkbookReader`), stops at the row limit, and checks declared uncompressed size first.
5. **`serials.deleted_at` arrives with PR 1.** It is absent at `b43e9cb`. `inventory_summary` must follow whatever `WarehouseService.summary()` filters at implementation time; a parity test enforces it.
6. **"Attendance" is ambiguous.** The Inventory audit lists `technical-team-attendance` (`API-INTEGRATIONS.md:151`); the spec's `sales_agent_attendance` is a CRM `exportType` (`crm/FEATURES.md:206`). Task 7 treats only the CRM one as in scope.
7. **Existing tests break on the change.** `reports.e2e-spec.ts` asserts that an admin sees exactly the `workbookExpectations` keys, and special-cases `stock_balances` for the snapshot file name. Web e2e selects `IBAS CSV file` and `Import CSV` (`collections.spec.ts:74,75,132`, `collections-reporting-ux.spec.ts:108,110`). Both are updated in this plan.
8. **Report count.** Docs say "15 report types". After this PR (3 new types) it is 18.

## Global constraints

Copied from `CLAUDE.md` and the spec:

- Every endpoint guarded; tenant scoping on the server; business rules on the server; files private; ESM relative imports end in `.js`; **no new dependency**; no change to `apps/web/src/components/ui/*`; `pnpm test:governance` stays green; schema changes only through `prisma migrate` (this PR needs none).
- Report queries filter `tenant_id = ${c.tenantId}::uuid` in every table they read (see `definitions.ts`); values go through Prisma parameters, only constant column names through `Prisma.raw`.
- IBAS: all or nothing, `MAX_IBAS_ROWS = 50_000`, `MAX_IBAS_UPLOAD_BYTES = 20 * 1024 * 1024`; numeric and date cells become the strings a CSV would hold; background processing stays deferred.
- **Report columns are never guessed.** A legacy report whose columns the audits cannot confirm is not built and is returned to the owner as an open question (spec anti-goal).
- Evidence: a generated workbook per new type read back in an API e2e test, with denial and tenant isolation; Playwright for the UI copy change, light and dark, keyboard and focus, screenshots inspected; `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:governance`, `pnpm test:e2e`, `pnpm test:browser` before merge; independent fresh-context review.

## Review focus

1. **XLSX cells read differently from CSV** (number as `1.5E+3`, float noise, date as serial, formula object, rich text). Pinned by `ibas-xlsx.spec.ts` (Task 2) and the CSV-versus-XLSX equality test (Task 3).
2. **A bad or unreadable workbook leaves a partial import or a 500.** Pinned by Task 3: zero `ibasImport`, `ibasAuditRow` and `file` rows after a bad amount, a corrupt ZIP and a `.docx` named `.xlsx`.
3. **Limits applied after the work.** Pinned by Task 2 (reader aborts at `maxRows`, rejects declared inflation) and one real 50,001-row upload in Task 3.
4. **`inventory_summary` drifts from `GET /stock/summary`** (inactive materials, crew balances, non-GOOD serials, other tenants). Pinned by the parity test in Task 5.
5. **A declaration export leaks across roles or tenants** (viewer, technician own scope, other tenant, soft-deleted declaration). Pinned by the denial and two-tenant tests in Task 6.

## File structure

| File | Responsibility |
| --- | --- |
| `apps/api/src/collections/ibas-csv.ts` | `parseCsv(text, maxRows)`, `parseIbasGrid`, `parseIbasCsv` (thin), unchanged `netAmount` |
| `apps/api/src/collections/ibas-xlsx.ts` (new) | `normalizeCell`, `readXlsxGrid`, `parseIbasUpload` |
| `apps/api/src/collections/ibas-xlsx.spec.ts` (new), `ibas-csv.spec.ts` | Unit tests |
| `apps/api/src/files/files.service.ts` | `IBAS_EXPORT: [CSV, XLSX]` |
| `apps/api/src/collections/collections.service.ts` | `importIbas` parses by sniffed type |
| `apps/api/test/collections.e2e-spec.ts` | XLSX import cases |
| `apps/web/src/app/(app)/collections/ibas/page.tsx` | Accept `.xlsx`, new copy |
| `apps/web/e2e/collections.spec.ts`, `collections-reporting-ux.spec.ts`, `apps/web/e2e/fixtures/ibas.xlsx` (new) | Updated selectors and an XLSX case |
| `apps/api/src/reports/definitions.ts` | `inventory_summary`, `tool_declarations`, `declaration_summary`, later the signed-off legacy reports |
| `apps/api/test/report-workbook-fixture.ts`, `reports.e2e-spec.ts` | Fixtures, expectations, readback, denial, isolation |
| `docs/plan/LEGACY-REPORT-SPECS.md` (new) | Column specification per legacy report, for owner sign-off |
| `docs/plan/LEGACY-PARITY.md`, `PROGRESS-REPORT.md`, `REPORTING-CUTOVER.md`, `COLLECTIONS-CUTOVER.md`, `docs/decisions/0006-file-storage.md` | Status updates |

The web Reports screen (`apps/web/src/app/(app)/reports/page.tsx`) lists types from `GET /reports/types` and downloads `${job.type}-${suffix}.xlsx`, so new types appear with no screen change. Verified by reading it; Task 5 confirms it in the browser.

Run commands (from the repo root): unit `pnpm --filter @nexus/api test <path>`; e2e `pnpm --filter @nexus/api test:e2e test/<file>` (truncates `TEST_DATABASE_URL`, use a disposable database); browser `pnpm --filter @nexus/web test:browser <spec>`.

---

## Task 1 — One header-alias path for CSV and grids

**Files:** `apps/api/src/collections/ibas-csv.ts`, `ibas-csv.spec.ts`

**Interfaces**
- Consumes: existing `parseCsv(text)`, `IbasRow`, `MAX_IBAS_ROWS`.
- Produces:
  - `parseCsv(text: string, maxRows?: number): string[][]` throws `IbasCsvError` once more than `maxRows` non-blank rows are read (stops parsing there).
  - `parseIbasGrid(grid: string[][]): IbasRow[]` the whole current body of `parseIbasCsv` after `parseCsv`.
  - `parseIbasCsv(text: string): IbasRow[]` is `parseIbasGrid(parseCsv(text, MAX_IBAS_ROWS + 1))`.

- [ ] Add failing tests to `ibas-csv.spec.ts`.

```ts
it('parseIbasGrid gives the same rows and hashes as parseIbasCsv', () => {
  const text = 'AcctNo,Receipt No,Cash\n1001,OR-1,"1,500.50"\n';
  expect(parseIbasGrid(parseCsv(text))).toEqual(parseIbasCsv(text));
});
it('parseCsv stops at maxRows', () => {
  expect(() => parseCsv('a\n1\n2\n3\n', 3)).toThrow(/At most 2 rows per import/);
  expect(parseCsv('a\n1\n2\n', 3)).toHaveLength(3);
});
it('keeps the row-limit message for parseIbasCsv', () => {
  const rows = Array.from({ length: MAX_IBAS_ROWS + 1 }, () => '1').join('\n');
  expect(() => parseIbasCsv(`Cash\n${rows}\n`)).toThrow(`At most ${MAX_IBAS_ROWS} rows per import`);
});
```

- [ ] Run `pnpm --filter @nexus/api test src/collections/ibas-csv.spec.ts`. Expected: the first two fail (`parseIbasGrid` not exported, `maxRows` ignored); the existing tests pass.
- [ ] Implement: move `class IbasCsvError` above `parseCsv`; in `parseCsv`'s `endRow`, after pushing a non-blank row, `if (rows.length > maxRows) throw new IbasCsvError(\`At most ${maxRows - 1} rows per import\`)`; rename the body of `parseIbasCsv` to `parseIbasGrid(grid)` using `const [header, ...lines] = grid` and keep its own `lines.length > MAX_IBAS_ROWS` check (grids from XLSX are bounded by their reader but the check stays as the single source of the message); add the thin `parseIbasCsv`. Existing hashing, trimming and `MONEY` code stay byte-for-byte, so stored `rowHash` values do not change.
- [ ] Run the spec again. Expected: all pass.
- [ ] Commit: `refactor(api): share one IBAS header-alias path between CSV and grids`.

## Task 2 — XLSX reader with normalized cells and early limits

**Files:** `apps/api/src/collections/ibas-xlsx.ts` (new), `ibas-xlsx.spec.ts` (new)

**Interfaces**
- Consumes: `IbasCsvError`, `MAX_IBAS_ROWS`, `parseIbasGrid`, `parseCsv`, `IbasRow` from `./ibas-csv.js`; `XLSX` from `../files/sniff.js`; `ExcelJS` (default import, as in `reports.worker.ts`); `Prisma` from `../generated/prisma/client.js`.
- Produces:
  - `export const MAX_XLSX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024; export const MAX_IBAS_COLUMNS = 100;`
  - `export function normalizeCell(value: ExcelJS.CellValue): string`
  - `export async function readXlsxGrid(bytes: Buffer, limits?: { maxRows?: number; maxUncompressedBytes?: number }): Promise<string[][]>` first worksheet only, blank rows dropped (as `parseCsv` does), header row included, throws `IbasCsvError` for: no worksheet, unreadable file, declared uncompressed size over the limit, more than `maxRows` data rows, more than `MAX_IBAS_COLUMNS` columns.
  - `export async function parseIbasUpload(bytes: Buffer, mimeType: string): Promise<IbasRow[]>`: `mimeType === XLSX` goes through `readXlsxGrid`, anything else through `parseCsv(bytes.toString('utf8'), MAX_IBAS_ROWS + 1)`; both end in `parseIbasGrid`.

Normalization rules (each pinned below): string as is; number to a plain decimal string without exponent after `Number(n.toPrecision(15))` (removes float noise such as `19.990000000000002`); `Date` to `YYYY-MM-DD` when the UTC time is midnight, else `YYYY-MM-DD HH:mm:ss`; boolean to `TRUE`/`FALSE`; formula to its cached `result` normalized the same way (no cached result: empty string, so an amount column then fails `MONEY` and the whole file is rejected); rich text to the joined run text; hyperlink to its text; error cell to its code (`#N/A`); null/undefined to empty string.

- [ ] Write the failing unit tests. Build workbooks with ExcelJS in the test (`book.xlsx.writeBuffer()`), no fixture files.

```ts
it.each([
  [1500.5, '1500.5'], [0.1 + 0.2, '0.3'], [1e21, '1000000000000000000000'], [100, '100'],
  ['00123', '00123'], [true, 'TRUE'], [null, ''],
  [new Date('2026-11-01T00:00:00Z'), '2026-11-01'], [new Date('2026-11-01T08:30:15Z'), '2026-11-01 08:30:15'],
  [{ formula: 'A1*2', result: 3001 }, '3001'], [{ formula: 'A1*2' }, ''],
  [{ richText: [{ text: '10' }, { text: '0.50' }] }, '100.50'],
  [{ text: 'Cruz', hyperlink: 'mailto:c@x.test' }, 'Cruz'], [{ error: '#N/A' }, '#N/A'],
])('normalizes %j to %j', (value, expected) => expect(normalizeCell(value as ExcelJS.CellValue)).toBe(expected));

it('reads the first worksheet, drops blank rows, pads short rows', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('IBAS').addRows([['AcctNo', 'Cash'], [1001, 1500.5], [], ['1002']]);
  book.addWorksheet('Other').addRows([['Nope']]);
  expect(await readXlsxGrid(Buffer.from(await book.xlsx.writeBuffer()))).toEqual([['AcctNo', 'Cash'], ['1001', '1500.5'], ['1002', '']]);
});
it('gives the same parsed rows as the CSV of the same text cells', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('s').addRows([['AcctNo', 'Receipt No', 'Cash'], ['1001', 'OR-1', '1,500.50']]);
  const xlsx = await parseIbasUpload(Buffer.from(await book.xlsx.writeBuffer()), XLSX);
  expect(xlsx).toEqual(parseIbasCsv('AcctNo,Receipt No,Cash\n1001,OR-1,"1,500.50"\n'));
});
it('stops at maxRows', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('s').addRows([['Cash'], ...[1, 2, 3, 4].map((n) => [n])]);
  await expect(readXlsxGrid(Buffer.from(await book.xlsx.writeBuffer()), { maxRows: 3 })).rejects.toThrow('At most 3 rows per import');
});
it('rejects inflation over the limit, a workbook without a worksheet, and a corrupt file', async () => {
  const good = Buffer.from(await (() => { const b = new ExcelJS.Workbook(); b.addWorksheet('s').addRows([['Cash'], [1]]); return b.xlsx.writeBuffer(); })());
  await expect(readXlsxGrid(good, { maxUncompressedBytes: 10 })).rejects.toThrow(/too large when unpacked/);
  await expect(readXlsxGrid(good.subarray(0, 200))).rejects.toThrow('The Excel file could not be read');
  await expect(readXlsxGrid(Buffer.from('PK\u0003\u0004 not a zip'))).rejects.toThrow('The Excel file could not be read');
});
it('a docx-like zip without a worksheet is a clean error', async () => {
  // JSZip is not a dependency: build the zip with ExcelJS and remove the sheet by writing an empty workbook.
  const empty = Buffer.from(await new ExcelJS.Workbook().xlsx.writeBuffer());
  await expect(readXlsxGrid(empty)).rejects.toThrow('The workbook has no worksheet');
});
```

- [ ] Run `pnpm --filter @nexus/api test src/collections/ibas-xlsx.spec.ts`. Expected: fails, module not found.
- [ ] Implement `readXlsxGrid` with this algorithm (body needed because the library choice decides the limits):
  1. `declaredUncompressedBytes(bytes)`: find the End Of Central Directory record (`0x06054b50`, scanning back at most 65,557 bytes), read entry count and central directory offset, then sum the 32-bit uncompressed-size field of each central entry (`0x02014b50`, size at offset 24, next entry at `46 + nameLen + extraLen + commentLen`). A missing EOCD or an offset outside the buffer is "The Excel file could not be read". Over `maxUncompressedBytes` throws `Excel file is too large when unpacked`. Code comment: `shortcut: declared sizes can lie; the unzip stream still stops at maxRows, upgrade if untrusted uploaders appear`.
  2. `new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([bytes]), { worksheets: 'emit', sharedStrings: 'cache', styles: 'cache', hyperlinks: 'ignore' })`. `styles: 'cache'` is required or date cells come back as numbers; `sharedStrings: 'cache'` is required or text cells come back empty.
  3. `for await (const sheet of reader)`: for the first sheet only, `for await (const row of sheet)`; `row.values` is 1-based and sparse: map `1..min(row.cellCount?, MAX_IBAS_COLUMNS + 1)` through `normalizeCell`, trim the trailing empties, skip a row whose cells are all `''`, push, and when the pushed count exceeds `maxRows + 1` throw `IbasCsvError('At most ${maxRows} rows per import')` (breaking out of both loops ends the unzip stream). A row with more than `MAX_IBAS_COLUMNS` non-empty cells throws `At most 100 columns per import`. Return after the first sheet; no sheet emitted throws `The workbook has no worksheet`.
  4. Wrap in `try/catch`: rethrow `IbasCsvError`, convert anything else to `new IbasCsvError('The Excel file could not be read')` (never a 500, never the library message).
- [ ] Run the spec. Expected: all pass. If the two-sheet test shows the reader emitting `sheet2` first, read `workbookRels` order instead of zip order before continuing; do not silently take whichever sheet comes first.
- [ ] Commit: `feat(api): streaming XLSX reader for IBAS grids`.

## Task 3 — Accept XLSX for IBAS uploads

**Files:** `apps/api/src/files/files.service.ts`, `apps/api/src/collections/collections.service.ts`, `docs/decisions/0006-file-storage.md`, `apps/api/test/collections.e2e-spec.ts`

**Interfaces**
- Consumes: `FilesService.check(upload, 'IBAS_EXPORT'): string` (returns the sniffed type), `parseIbasUpload` (Task 2).
- Produces: `ALLOWED.IBAS_EXPORT = [CSV, XLSX]` (export `CSV` from `sniff.ts` next to `CSV_ONLY`, or use `[...CSV_ONLY, XLSX]`); `importIbas` unchanged in signature.

- [ ] Add failing e2e tests to `collections.e2e-spec.ts`. Helper: `const importFile = (auth, bytes: Buffer, name: string, collectedOn = DAY) => http().post('/ibas-imports').set('Authorization', auth).field('collectedOn', collectedOn).attach('file', bytes, name)` and `const xlsx = async (rows: unknown[][]) => { const b = new ExcelJS.Workbook(); b.addWorksheet('IBAS').addRows(rows); return Buffer.from(await b.xlsx.writeBuffer()); }`.

```ts
it('imports an XLSX like its CSV: same rows, same hashes, private download, re-import skips all', async () => {
  const bytes = await xlsx([['AcctNo', 'Receipt No', 'Cash', 'Subscriber Name'], ['1001', 'OR-9', '1,000.00', 'Cruz'], ['1002', 'OR-10', '100.50', 'Reyes']]);
  const imp = (await importFile(bc.auth, bytes, 'trail.xlsx').expect(201)).body;
  expect(imp).toMatchObject({ rowCount: 2, skippedCount: 0 });
  const xlsxRows = await prisma.ibasAuditRow.findMany({ where: { tenantId: tenantA }, orderBy: { receiptNumber: 'asc' } });
  await resetIbasRows(); // delete the rows and the import receipt in the test body, then:
  await importCsv(bc.auth, IBAS_CSV).expect(201);
  const csvRows = await prisma.ibasAuditRow.findMany({ where: { tenantId: tenantA }, orderBy: { receiptNumber: 'asc' } });
  expect(xlsxRows.map((r) => [r.rowHash, r.amount.toFixed(2)])).toEqual(csvRows.map((r) => [r.rowHash, r.amount.toFixed(2)]));
  await importFile(bc.auth, bytes, 'trail.xlsx').expect(201).expect((r) => expect(r.body).toMatchObject({ rowCount: 0, skippedCount: 2 }));
  const dl = await get(bc.auth, `/ibas-imports/${imp.id}/file`).expect(200);
  expect(dl.headers['content-type']).toContain('spreadsheetml.sheet');
  await get(adminB, `/ibas-imports/${imp.id}/file`).expect(404);
});
it('reads numeric and date cells like a CSV would hold them', async () => {
  const bytes = await xlsx([['AcctNo', 'Cash', 'Date'], [1001, 1500.5, new Date('2026-11-01T00:00:00Z')]]);
  await importFile(bc.auth, bytes, 'n.xlsx').expect(201);
  const [row] = await prisma.ibasAuditRow.findMany({ where: { tenantId: tenantA } });
  expect(row).toMatchObject({ accountNumber: '1001', raw: { acctno: '1001', cash: '1500.5', date: '2026-11-01' } });
  expect(row.amount.toFixed(2)).toBe('1500.50');
});
it.each([
  ['a bad amount on row 3', () => xlsx([['Cash'], ['10'], ['abc']]), 'x.xlsx', /Invalid amount on line 3/],
  ['no amount column', () => xlsx([['AcctNo'], ['1']]), 'x.xlsx', /No amount column/],
  ['a corrupt workbook', async () => (await xlsx([['Cash'], ['1']])).subarray(0, 300), 'x.xlsx', /could not be read|not accepted/],
  ['an empty workbook', async () => Buffer.from(await new ExcelJS.Workbook().xlsx.writeBuffer()), 'x.xlsx', /no worksheet/],
  ['CSV text named .xlsx', async () => Buffer.from(IBAS_CSV), 'x.xlsx', /not accepted/],
])('rejects %s and writes nothing', async (_n, make, name, message) => {
  const res = await importFile(bc.auth, await make(), name).expect(400);
  expect(res.body.message).toMatch(message);
  expect(await prisma.ibasImport.count()).toBe(0);
  expect(await prisma.ibasAuditRow.count()).toBe(0);
  expect(await prisma.file.count({ where: { kind: 'IBAS_EXPORT' } })).toBe(0);
});
it('enforces the row limit on a real 50,001-row sheet and the byte limit on upload', async () => {
  const rows = [['Cash'], ...Array.from({ length: MAX_IBAS_ROWS + 1 }, (_, i) => [i + 1])];
  await importFile(bc.auth, await xlsx(rows), 'big.xlsx').expect(400).expect((r) => expect(r.body.message).toBe(`At most ${MAX_IBAS_ROWS} rows per import`));
  expect(await prisma.ibasAuditRow.count()).toBe(0);
  const oversized = Buffer.concat([await xlsx([['Cash'], ['1']]), Buffer.alloc(MAX_IBAS_UPLOAD_BYTES)]);
  await importFile(bc.auth, oversized, 'huge.xlsx').expect(413);
}, 60_000);
it('keeps the role and tenant rules for XLSX', async () => {
  const bytes = await xlsx([['Cash'], ['1']]);
  await importFile(viewerAuth, bytes, 'v.xlsx').expect(403);
  await importFile(bc.auth, bytes, 'ok.xlsx').expect(201);
  expect((await get(adminB, `/ibas-rows?collectedOn=${DAY}`).expect(200)).body).toEqual([]);
});
```

  Use the suite's existing role handles for `viewerAuth` (the CSV test at line ~333 already has a denial; reuse its viewer). If `413` is not what Nest returns for multer `LIMIT_FILE_SIZE` on this stack, change the assertion to the observed status at the red step, and assert nothing was stored.
- [ ] Run `pnpm --filter @nexus/api test:e2e test/collections.e2e-spec.ts`. Expected: the new cases fail with 400 `File type not accepted`; the existing cases pass.
- [ ] Implement: in `files.service.ts` set `IBAS_EXPORT: [...CSV_ONLY, XLSX]`. In `importIbas` replace the parse block with `const mimeType = this.files.check(upload, 'IBAS_EXPORT'); rows = await parseIbasUpload(upload!.buffer, mimeType);` inside the same `try` that maps `IbasCsvError` to `BadRequestException`. Nothing else in `importIbas` changes (hash dedupe via `skipDuplicates`, one transaction, `writeDayUpload`). Add one line to `docs/decisions/0006-file-storage.md` where the per-kind allow-list is described: IBAS exports accept CSV and XLSX, read as a first-worksheet grid.
- [ ] Dedupe note for the PR description and Task 11: a re-import of the same file always skips every row; a CSV and an XLSX of the same text cells hash equal; an XLSX whose cells are numbers can differ from its CSV (`100.5` against `100.50`), so cross-format re-imports may not dedupe. This is intentional: changing the CSV hash would orphan stored `row_hash` values. Open question for Finance: do they re-import across formats?
- [ ] Run the e2e file and `pnpm --filter @nexus/api test`. Expected: pass.
- [ ] Commit: `feat(api): accept XLSX for IBAS audit-trail imports`.

## Task 4 — IBAS upload screen

**Files:** `apps/web/src/app/(app)/collections/ibas/page.tsx`, `apps/web/e2e/collections.spec.ts`, `apps/web/e2e/collections-reporting-ux.spec.ts`, `apps/web/e2e/fixtures/ibas.xlsx` (new)

**Interfaces:** consumes `POST /ibas-imports` (unchanged). Produces: label `IBAS file (CSV or Excel)`, button `Import file` (busy text `Importing…`), input `accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"`.

- [ ] Update the existing specs first (they fail on the new copy until the page changes): replace `IBAS CSV file` with `IBAS file (CSV or Excel)` and `Import CSV` with `Import file` at the four lines listed above; grep `apps/web/e2e` for any other occurrence (`cross-module-accessibility.spec.ts` matched `ibas`; check it).
- [ ] Add a case to `collections.spec.ts` next to the CSV one: `setInputFiles(path.join(import.meta.dirname, 'fixtures/ibas.xlsx'))`, click `Import file`, expect the status text `Imported 1 · Skipped 0 duplicates` and the row in the `IBAS rows table`; keep the viewer assertion `toHaveCount(0)` on `Import file`. Create the fixture once with a throwaway script in the scratchpad that uses the API package's `exceljs` (header `AcctNo, Receipt No, Cash, SUBSCRIBERNAME`, one row, account `4002`, receipt `OR-X1`, cash `250`); commit the 6 KB binary. No dependency is added to `apps/web`.
- [ ] Run `pnpm --filter @nexus/web test:browser e2e/collections.spec.ts e2e/collections-reporting-ux.spec.ts`. Expected: the old selectors fail before the page edit, all pass after it.
- [ ] Implement the copy and `accept` change in `page.tsx` only. Evidence: follow the theme and focus checks already in `collections-reporting-ux.spec.ts` for this form (light and dark screenshots, Tab order to file input then button, triple submit sends one request); inspect the screenshots and record them in the PR.
- [ ] Commit: `feat(web): IBAS upload accepts Excel files`.

## Task 5 — `inventory_summary` report

**Files:** `apps/api/src/reports/definitions.ts`, `apps/api/test/report-workbook-fixture.ts`, `apps/api/test/reports.e2e-spec.ts`

**Interfaces**
- Consumes: `ReportDefinition`, `ReportContext`, helpers in `definitions.ts`; `WarehouseService.summary(user, q)` output shape for the parity check; `GET /stock/summary` (route used by `warehouse.controller.ts:176`; confirm the exact path in that file before writing the URL).
- Produces: `REPORTS.inventory_summary` with `module: 'WAREHOUSE'`, `range: false`, `ownable: false`. Roles that may run it follow `readScope(WAREHOUSE)`: SUPER_ADMIN, ADMIN, DISPATCH, INVENTORY_STAFF, VIEWER, minus tenant restrictions. `access.ts` is not edited (Spec conflict 1).
- Columns, from the existing `summary()` method and its doc comment (`warehouse.service.ts:532-556`; legacy columns UNKNOWN there too, so this is "same data as `GET /stock/summary`" per the spec): `Material code`, `Description`, `Kind`, `Usable: warehouses`, `Usable: crews`, `Usable: other`, `Installed`, `Defective`, `Pulled out`, `Terminated` (keys `code, description, kind, warehouse, crew, other, installed, defective, pulled_out, terminated`, all numbers after `kind`).

- [ ] Extend `seedReportWorkbooks` for both tenants (same events, different tag): a `CREW` location `${tag} Crew Stock`; a serialized material `${tag}-MODEM` with balance 3 at that location, one `INSTALLED` and two `DEFECTIVE` serials; an inactive material `${tag}-OLD` with a balance of 5 at the warehouse. Update the existing `stock_balances` expectation with its new row (`Local-MODEM`, location `Local Crew Stock`, `CREW`, 3, null price) and keep every other expectation intact.
- [ ] Add failing expectations and tests. In `workbookExpectations`:

```ts
inventory_summary: {
  sheet: 'Inventory summary (now)',
  headers: 'Material code|Description|Kind|Usable: warehouses|Usable: crews|Usable: other|Installed|Defective|Pulled out|Terminated',
  rows: [['Local-FDC', 'Drop cable', 'REEL', 8, 0, 0, 0, 0, 0, 0], ['Local-MODEM', 'Modem', 'SERIALIZED', 0, 3, 0, 1, 2, 0, 0]],
},
```

  (Use the real `kind` enum value and description you give the seeded modem material.) In `reports.e2e-spec.ts`: treat every `range: false` type like `stock_balances` for the request dates and the file-name assertion (`['stock_balances', 'inventory_summary'].includes(type)`), then add:

```ts
it('inventory_summary matches GET /stock/summary and is scoped', async () => {
  const id = await queue(inventory, 'inventory_summary', {});
  const { rows } = await readWorkbook(inventory, id, 'inventory_summary', 2);
  const api = (await get(inventory, '/stock/summary').expect(200)).body as Summary[];
  expect(rows.map((r) => [r[0], r[3], r[4], r[5], r[6], r[7], r[8], r[9]])).toEqual(
    api.map((m) => [m.code, m.usable.warehouse, m.usable.crew, m.usable.other, m.serials.installed, m.serials.defective, m.serials.pulledOut, m.serials.terminated]));
  expect(rows.some((r) => String(r[0]).startsWith('Foreign'))).toBe(false);
  expect(rows.some((r) => r[0] === 'Local-OLD')).toBe(false);
});
it('inventory_summary access follows the Warehouse module', async () => {
  expect(await typesFor(viewer)).toContain('inventory_summary');
  expect(await typesFor(agent.auth)).not.toContain('inventory_summary');
  await post(agent.auth, '/reports', { type: 'inventory_summary' }).expect(403);
  await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'INVENTORY_STAFF', module: 'WAREHOUSE', restricted: true }).expect(200);
  await post(inventory, '/reports', { type: 'inventory_summary' }).expect(403);
  const foreign = await queue(adminB, 'inventory_summary', {});
  const { rows } = await readWorkbook(adminB, foreign, 'inventory_summary', 0);
  expect(rows).toEqual([]); // tenant B has no seeded stock in this test
});
```

  Add a `viewer` user in `beforeEach` (`VIEWER`) and a `typesFor(auth)` helper (`get(auth, '/reports/types')` mapped to `type`); the existing test at line ~531 that asserts the agent's three types stays unchanged and must still pass.
- [ ] Run `pnpm --filter @nexus/api test:e2e test/reports.e2e-spec.ts`. Expected: fails (`type must be one of`, 400).
- [ ] Implement in `definitions.ts` (title `'Inventory summary (now)'`; subqueries avoid fan-out between balances and serials; every subquery repeats `tenant_id`):

```ts
inventory_summary: {
  title: 'Inventory summary (now)', module: 'WAREHOUSE', range: false, ownable: false,
  columns: [ /* as listed above; width 16 / 30 for code / description */ ],
  query: (c) => Prisma.sql`
    SELECT m.code, m.description, m.kind,
      ${usable(c, 'WAREHOUSE')} AS warehouse, ${usable(c, 'CREW')} AS crew, ${usable(c, 'OTHER')} AS other,
      ${serials(c, 'INSTALLED')} AS installed, ${serials(c, 'DEFECTIVE')} AS defective,
      ${serials(c, 'PULLED_OUT')} AS pulled_out, ${serials(c, 'TERMINATED')} AS terminated
    FROM materials m WHERE m.tenant_id = ${c.tenantId}::uuid AND m.is_active ORDER BY m.code`,
},
```

  with two small local helpers returning `Prisma.Sql`: `usable` is `(SELECT coalesce(sum(b.quantity), 0)::int FROM stock_balances b JOIN stock_locations l ON l.id = b.location_id WHERE b.material_id = m.id AND b.tenant_id = ${c.tenantId}::uuid AND l.type = ${type}::"LocationType")`-style (check the real enum name in `schema.prisma`; `stock_balances` report compares nothing on `l.type`, so use the enum's name from the schema), and `serials` is `(SELECT count(*)::int FROM serials s WHERE s.material_id = m.id AND s.tenant_id = ${c.tenantId}::uuid AND s.status = ... [AND s.deleted_at IS NULL if PR 1 is merged])`. The filter set must equal what `WarehouseService.summary()` applies at that commit; the parity test is the proof.
- [ ] Run the e2e file. Expected: pass, including the unchanged agent-types assertion.
- [ ] Browser check: with the isolated test API, open Reports as an inventory user, select `Inventory summary (now)`, confirm no date fields appear (`range: false` hides `DateRangeFields`), generate and see Ready and the download button. No screen code changes; add nothing to `apps/web` unless this fails.
- [ ] Commit: `feat(api): inventory summary Excel report`.

## Task 6 — `tool_declarations` and `declaration_summary` reports

**Files:** `apps/api/src/reports/definitions.ts`, `apps/api/test/report-workbook-fixture.ts`, `apps/api/test/reports.e2e-spec.ts`

**Interfaces**
- Consumes: tables `tool_declarations`, `tool_declaration_items`, `tools`, `users`, `files` (`schema.prisma:1425-1485`, `files` has `owner_type`, `owner_id`, `kind`, `deleted_at`); helpers `local`, `inRange`, `person`.
- Produces two definitions, both `module: 'TECHNICIAN_PORTAL'`, `range: true`, `ownable: false`. Who may run them follows the matrix (`permissions.ts:93-99`): SUPER_ADMIN, ADMIN, DISPATCH, INVENTORY_STAFF. A TECHNICIAN has `R:own`, and `ownable: false` makes `allowed()` refuse it, so a technician can never export colleagues' declarations. The module matches the staff declarations screen and `ToolDeclarationsController`, so a report shows no more than the screen.

Column provenance (audit lines):

| Report | Column | Derived from |
| --- | --- | --- |
| `tool_declarations` | Created | `inventory/DATABASE.md:80` `declared_date`, stored in Nexus as `created_at` |
| | Technician | `DATABASE.md:80` `technician_id` |
| | Category | `DATABASE.md:80` `category`, enum `DATABASE.md:176` (shown as the stored value, like other reports) |
| | Issue date | `DATABASE.md:80` `issue_date` |
| | Items | `DATABASE.md:81` `tool_id, good, defective, missing, returned`, one cell per declaration |
| | Evidence files | `DATABASE.md:82` `tech_declarations_attachments`, a count (spec: "evidence count") |
| | Remarks | `DATABASE.md:80` `remarks` |
| `declaration_summary` | Tool, Declarations, Good, Defective, Missing, Returned | `DATABASE.md:81` item columns summed per tool; the endpoint name `export-summary` (`FEATURES.md:150`) is the only evidence it exists. **Grouping per tool is our choice; legacy grouping is UNKNOWN. Ask the owner.** |

- [ ] Extend `seedReportWorkbooks` for both tenants: tools `${tag} Crimper` and `${tag} Splicer`; a `TECHNICIAN` user named `${tag} Tech`; declaration A (`created_at = mid`, `OSP`, `issueDate 2026-11-09`, Crimper good 2 defective 1, Splicer good 1, remarks `null`, two `files` rows with `ownerType 'TOOL_DECLARATION'`, `kind 'DECLARATION_EVIDENCE'`, metadata only as in the IBAS fixture); declaration B (`created_at = last`, `SLI_SLR`, no issue date, Crimper good 1, remarks `Spare`, no files); declaration C inside the range but soft-deleted; declaration D at `before` (outside the range).
- [ ] Add failing expectations:

```ts
tool_declarations: {
  sheet: 'Tool declarations',
  headers: 'Created|Technician|Category|Issue date|Items|Evidence files|Remarks',
  rows: [
    [middle, 'Local Tech', 'OSP', '2026-11-09', 'Local Crimper: good 2, defective 1, missing 0, returned 0; Local Splicer: good 1, defective 0, missing 0, returned 0', 2, null],
    [end, 'Local Tech', 'SLI_SLR', null, 'Local Crimper: good 1, defective 0, missing 0, returned 0', 0, 'Spare'],
  ],
},
declaration_summary: {
  sheet: 'Declaration summary',
  headers: 'Tool|Declarations|Good|Defective|Missing|Returned',
  rows: [['Local Crimper', 2, 3, 1, 0, 0], ['Local Splicer', 1, 1, 0, 0, 0]],
},
```

  plus tests:

```ts
it('declaration exports reach only the roles that read the technician portal, and only own tenant, non-deleted rows', async () => {
  for (const type of ['tool_declarations', 'declaration_summary'] as const) {
    expect(await typesFor(admin)).toContain(type);
    expect(await typesFor(inventory)).toContain(type);
    expect(await typesFor(dispatcher)).toContain(type);
    for (const denied of [viewer, agent.auth, bc, technician]) {
      expect(await typesFor(denied)).not.toContain(type);
      await post(denied, '/reports', { type, ...RANGE }).expect(403);
    }
  }
  await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'INVENTORY_STAFF', module: 'TECHNICIAN_PORTAL', restricted: true }).expect(200);
  await post(inventory, '/reports', { type: 'tool_declarations', ...RANGE }).expect(403);
});
it('a platform user picks the tenant, and tenant B sees only its own declarations', async () => {
  const b = await readWorkbook(adminB, await queue(adminB, 'tool_declarations'), 'tool_declarations', 2);
  expect(b.rows.every((r) => String(r[1]).startsWith('Foreign') && String(r[4]).includes('Foreign'))).toBe(true);
});
```

  Add a `technician` user (role `TECHNICIAN`) in `beforeEach`. The existing admin test (`allowed.sort()` equals the expectation keys) now covers both new types through `workbookExpectations`, and the generic loop reads every type back.
- [ ] Run the e2e file. Expected: fails (400 unknown type).
- [ ] Implement (title `'Tool declarations'` and `'Declaration summary'`; both filter `d.tenant_id`, `d.deleted_at IS NULL`, `inRange(c, 'd.created_at')`):

```ts
tool_declarations: {
  /* columns per the table above; widths: Technician 20, Items 60, Remarks 30 */
  query: (c) => Prisma.sql`
    SELECT ${local(c, 'd.created_at')} AS created_at, ${person('t')} AS technician, d.category, to_char(d.issue_date, 'YYYY-MM-DD') AS issue_date,
      (SELECT string_agg(tl.name || ': good ' || i.good || ', defective ' || i.defective || ', missing ' || i.missing || ', returned ' || i.returned, '; ' ORDER BY tl.name)
         FROM tool_declaration_items i JOIN tools tl ON tl.id = i.tool_id WHERE i.declaration_id = d.id AND tl.tenant_id = ${c.tenantId}::uuid) AS items,
      (SELECT count(*)::int FROM files f WHERE f.owner_type = 'TOOL_DECLARATION' AND f.owner_id = d.id AND f.tenant_id = ${c.tenantId}::uuid
         AND f.kind = 'DECLARATION_EVIDENCE' AND f.deleted_at IS NULL) AS evidence_files,
      d.remarks
    FROM tool_declarations d JOIN users t ON t.id = d.technician_id
    WHERE d.tenant_id = ${c.tenantId}::uuid AND d.deleted_at IS NULL AND ${inRange(c, 'd.created_at')}
    ORDER BY d.created_at, d.id`,
},
declaration_summary: {
  query: (c) => Prisma.sql`
    SELECT tl.name AS tool, count(DISTINCT d.id)::int AS declarations, sum(i.good)::int AS good, sum(i.defective)::int AS defective,
           sum(i.missing)::int AS missing, sum(i.returned)::int AS returned
    FROM tool_declaration_items i JOIN tool_declarations d ON d.id = i.declaration_id JOIN tools tl ON tl.id = i.tool_id
    WHERE d.tenant_id = ${c.tenantId}::uuid AND tl.tenant_id = ${c.tenantId}::uuid AND d.deleted_at IS NULL AND ${inRange(c, 'd.created_at')}
    GROUP BY tl.id, tl.name ORDER BY tl.name`,
},
```

- [ ] Run the e2e file and `pnpm --filter @nexus/api test`. Expected: pass.
- [ ] Commit: `feat(api): tool declaration log and summary Excel reports`.

## Task 7 — Legacy report column specification (derivation, owner sign-off gate)

**Files:** `docs/plan/LEGACY-REPORT-SPECS.md` (new). No product code.

**Interfaces:** consumes only the audits. Produces one section per report with a column table (`Column | Audit line | Status: CONFIRMED or UNKNOWN`), a verdict (`BUILD` only if every column is CONFIRMED and the module, date basis and grouping are stated; otherwise `NOT BUILT, open question`), the exact question for the owner, and a header line `Owner sign-off: PENDING`.

- [ ] Read, and cite by file and line: `docs/audit/crm/FEATURES.md` F23 (lines 198-212), `crm/API-INTEGRATIONS.md:106-114`, `crm/TECHNICAL-DEBT.md` (D26 and line 65), `crm/DATABASE.md` (lines 149-153), `inventory/FEATURES.md` F15 and F19 (lines 147-185), `inventory/API-INTEGRATIONS.md` (lines 92-94, 136-152, 272), `inventory/DEPENDENCIES.md:83`, `docs/plan/REPORTING-CUTOVER.md` (lines 9-21).
- [ ] Record what was found when this plan was written, and re-verify each point:
  - **sales_agent_attendance** (`crm/FEATURES.md:206`): listed as one of six `exportType` values for roles SAd and OMD, with source tables given for the group, not for this report. No columns, no definition of "attendance", no date basis. `crm/TECHNICAL-DEBT.md:65` lists the `SalesAgentAttendanceReport` component as dead code. Expected verdict: NOT BUILT. Question: what does the report show (per agent per day? from which table: `technical_logs`, `teams`, `call_card_tracker`?) and is it still used?
  - **liquidation** (`inventory/API-INTEGRATIONS.md:148,272`, `DEPENDENCIES.md:83`): the output is a fill-in of `MANUAL-LIQUIDATION-REPORT-NEW-FORM.xlsx`, "(path) CONFIRMED / deployed UNKNOWN", and the template is not in the repo. The audits give no cell map or column list. Expected verdict: NOT BUILT. Question: supply the template and a redacted sample, plus the source of each cell.
  - **combined workbook** (`crm/FEATURES.md:209`): "`all` = 8 operational sheets", Admin only. The eight sheets are not named anywhere in the audits. Expected verdict: NOT BUILT. Question: which eight, in what order, with which per-sheet columns (the fifteen existing definitions may already cover them: ask the owner to map them).
  - Out of scope here: Inventory `technical-team-attendance`, `full-nap`, `defective-modem`, `terminated-subscriber` (`API-INTEGRATIONS.md:149-152`); list them as further open questions only.
- [ ] Do not fill any column from memory, from the existing `sales_agent_performance` definition, or from the web screens. A column without an audit line is `UNKNOWN`.
- [ ] Commit `docs: legacy report column specification for owner sign-off`, stop, and return the three questions to the owner. Tasks 8-10 run only for a report whose section says `Owner sign-off: SIGNED OFF` and whose verdict is `BUILD`. For every other report, state in the PR description that it is not built and why.

## Task 8 (conditional on sign-off) — `sales_agent_attendance`

**Files:** `apps/api/src/reports/definitions.ts`, `apps/api/test/report-workbook-fixture.ts`, `apps/api/test/reports.e2e-spec.ts`

**Interfaces:** produces `REPORTS.sales_agent_attendance` with `module`, `range`, `ownable` and `columns` **from the signed-off spec**; Nexus roles map from the spec's allow-list to `readScope` (candidate module `SALES`, to be confirmed in the spec; if `ownable: true`, the query must add `ownAgent(c, <agent column>)`).

- [ ] Failing test shape: add `workbookExpectations.sales_agent_attendance` with `sheet`, `headers` and `rows` **from the signed-off spec**, written independently of the SQL, for two tenants seeded with the same events; read the workbook back like every other type; add the denial matrix (every role without the spec's module access gets 403 and does not see the type), a restricted-module case, a Manila boundary case if the spec has a date basis, and a tenant isolation case (tenant B's workbook has no Local rows).
- [ ] Run `pnpm --filter @nexus/api test:e2e test/reports.e2e-spec.ts`. Expected: fails, unknown type.
- [ ] Implement the definition with the signed-off columns, SQL filtered by `tenant_id` in every table, using only fields the spec names. Run again, expect pass. Commit `feat(api): sales agent attendance report`.

## Task 9 (conditional on sign-off) — liquidation report

**Files:** `apps/api/src/reports/definitions.ts`, `apps/api/src/reports/reports.worker.ts`, the template file location named in the sign-off, tests as in Task 8.

**Interfaces:** the definition and any template hook **from the signed-off spec**. The worker today builds every workbook from scratch in `workbook(title, columns, rows)`. If the signed-off output is a filled template, the definition needs an optional template reference and the worker loads it with `ExcelJS.Workbook().xlsx.readFile` (or `load`), writes the signed-off cells, and keeps `storeBytes` and the status transaction unchanged. The template must be supplied by the owner and committed under a path the spec names; it is never fetched at runtime.

- [ ] Failing test shape: generate the report in the e2e suite and read it back, asserting the signed-off sheet name, header or label cells, filled cells and totals; assert a missing template fails the job with the generic `The report failed; try again or contact an administrator` message and leaves no file (reuse the failed-report helpers in `reports.e2e-spec.ts`); denial and tenant isolation as in Task 8.
- [ ] Run, observe the failure, implement from the spec, run to pass. Commit `feat(api): liquidation report from the signed-off template`.

## Task 10 (conditional on sign-off) — combined workbook

**Files:** `apps/api/src/reports/definitions.ts`, `apps/api/src/reports/reports.worker.ts`, tests as in Task 8.

**Interfaces:** from the signed-off spec: which sheets, their order, titles and columns, and whether each sheet reuses an existing definition. The worker builds one sheet per definition today, so a combined workbook needs a definition that lists sheets (candidate shape `sheets: { title: string; columns: Column[]; query: (c) => Prisma.Sql }[]`, to be fixed by the spec), a `MAX_ROWS` check per sheet, and a role rule that is the intersection of the member sheets' module scopes unless the spec says Admin only.

- [ ] Failing test shape: read the workbook back and assert `book.worksheets.map(s => s.name)` equals the signed-off list in order, each sheet's headers and rows against independent expectations, that a role lacking any member sheet's module is refused, tenant isolation, and the row limit error naming the sheet.
- [ ] Run, observe the failure, implement from the spec, run to pass. Commit `feat(api): combined legacy workbook`.

## Task 11 — Docs and progress report

**Files:** `docs/plan/LEGACY-PARITY.md`, `docs/plan/PROGRESS-REPORT.md`, `docs/plan/REPORTING-CUTOVER.md`, `docs/plan/COLLECTIONS-CUTOVER.md`

- [ ] `LEGACY-PARITY.md`: row 42 (F14) from `PARTIAL` to `BUILT` for CSV and XLSX, keep "background processing deferred"; row 51 (F23): `18 report types`, and state per legacy report either `built` or `NOT BUILT, open question in LEGACY-REPORT-SPECS.md`; row 89 (declaration exports) to `BUILT`, with the note that the summary grouping is Nexus-defined; row 91 (inventory summary Excel) to `BUILT`; row 93 per the Task 7 outcome; update the gap list at lines 122-123 (remove IBAS XLSX, inventory summary Excel and declaration exports from the missing lists). Tick the checkbox column only where a human verified it.
- [ ] `PROGRESS-REPORT.md`: update the status date, add a dated section for PR 2 (what changed, what was verified with the real command results, the three legacy-report questions, the cross-format dedupe caveat), update the `Collections` and `Reporting` deferred rows at lines ~333-334. Record only results actually obtained; hosted-check and merge results go in a docs-only follow-up PR.
- [ ] `REPORTING-CUTOVER.md`: "15" to "18" where it counts report types and Excel downloads (lines ~15 and ~57), mention the new fixtures; `COLLECTIONS-CUTOVER.md`: lines 3, 22 and 32 say IBAS CSV; change to CSV or XLSX and add the open question about representative redacted XLSX headers and cross-format re-imports.
- [ ] Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:governance && pnpm test:e2e && pnpm test:browser`. Record the real output. Request an independent fresh-context review.
- [ ] Commit: `docs: record reports and IBAS XLSX in the parity checklist and progress report`.
