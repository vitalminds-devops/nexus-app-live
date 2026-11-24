# UI-4 Warehouse: manual tests

Hands-on checks for the warehouse screens (spec: `docs/superpowers/specs/2026-11-23-ui-4-warehouse-design.md`). They run against the **test database** (`nexus_test`), so the dev database is never touched.

Automated by `pnpm test:browser` (apps/web/e2e); use this list for a manual pass.

## 1. Start the app

From the repo root, in Git Bash, three terminals:

```bash
# Terminal 1: API on the test DB, port 3100
cd apps/api && set -a && . ./.env && set +a && \
  DATABASE_URL="$TEST_DATABASE_URL" PORT=3100 WEB_ORIGIN=http://localhost:3101 pnpm start:dev

# Terminal 2: seed sample data (once the API is up; safe to re-run; refuses any DB but nexus_test)
set -a && . apps/api/.env && set +a && API_URL=http://localhost:3100 \
  node apps/api/scripts/seed-warehouse-demo.mjs

# Terminal 3: web on port 3101, pointed at that API
cd apps/web && NEXT_PUBLIC_API_URL=http://localhost:3100 pnpm exec next dev -p 3101
```

If another `next dev` already runs in `apps/web`, stop it, or use `pnpm exec next build && pnpm exec next start -p 3101` (rebuild after each change).

`pnpm test:e2e` truncates `nexus_test`: re-run the seed after it.

If an API is already running on port 3100 locally, the tests reuse it and skip clearing apps/api/.e2e-uploads and rebuilding the API.

Open http://localhost:3101. Password for every user: `Correct-horse-9`.

| Username | Role |
|---|---|
| `inventory` | Inventory staff (main tester) |
| `viewer` | Viewer (read-only) |
| `dispatch` | Dispatch (read-only, no Recoveries) |
| `admin` | Admin |
| `root` | Super admin (pick "Demo MSP" in the sidebar) |
| `tech` | Technician (leader of Crew Alpha; not used in these checks) |
| `sales` | Sales role (cannot open the warehouse) |

Sample data (tenant "Demo MSP"):
- Materials: ONU-HG8145 (serialized, pc), FDC-1C (reel, m), FC-SC-APC (bulk, pc).
- Locations: Main warehouse (warehouse), Crew Alpha (crew).
- One delivery into Main warehouse: 30 ONU serials `HWTC5A3C1000` to `HWTC5A3C101D` with MACs, reel `R-0001` of 2,000 m, 500 connectors.
- One transfer of the first 5 serials (`HWTC5A3C1000` to `HWTC5A3C1004`) to Crew Alpha, and 20 connectors to Crew Alpha.
- Three repair job orders done by Crew Alpha, each with usage encoded (1 ONU + 2 connectors):
  - **Maria Dela Cruz**: modem `HWTC5A3C1000`, installed.
  - **Jose Rizal**: modem `HWTC5A3C1001`, installed.
  - **Lena Bautista**: usage already undone, reason "Encoded on the wrong job order".

The seed only adds what is missing, so re-running it is safe. After `pnpm test:e2e` (which wipes the test database) just run it again.

## 2. As `inventory`

### Stock (landing page)
- [ ] The cards show ONU-HG8145: 25 in warehouses, 3 with crews.
- [ ] Clicking a material opens the side panel: balance per location and latest movements; for ONU also installed, defective and pulled out.
- [ ] Adjust stock → FC-SC-APC, Main warehouse, `-1`, a reason → Confirm. Stock drops to 479.

### New delivery (Deliveries → New delivery)
- [ ] With no location picked, the line next to Save reads "Pick a location to save." Pick Main warehouse.
- [ ] Add ONU-HG8145, paste these lines, click Add:
  ```
  NEW-001	AA:00:00:00:00:01
  NEW-002
  NEW-001
  ```
  Result: 2 rows and a "Scanned twice" notice.
- [ ] Type `HWTC5A3C1010` and press Enter: flagged "Already in stock records", the field keeps focus, Save is disabled with "Remove the flagged serials to save."
- [ ] Remove that row, save. The delivery opens in its detail panel.
- [ ] Upload a PDF in the panel, download it, delete it.

### New transfer (Stock → New transfer)
- [ ] Main warehouse → Crew Alpha, a remark, add ONU.
- [ ] Scan `HWTC5A3C1006`: OK. Scan `HWTC5A3C1003`: "At Crew Alpha". Scan `hwtc5a3c1007` (lowercase): matches.
- [ ] Remove the bad row, save. You land on Movements with the new rows.
- [ ] Race: open New transfer in two tabs, scan the same serial in both. Save tab 2, then tab 1. Tab 1 marks only that row; other rows keep their state.
- [ ] Bulk: add FC-SC-APC with a quantity above "Available". A warning shows; the server's refusal shows as a toast.

### Movements
- [ ] Filter by material, reload: the filter survives.
- [ ] Quantities show `+` in green for stock in and `−` for stock out.
- [ ] Delivery rows link to their delivery. "View all" from the Stock panel lands pre-filtered.

### Serials & reels
- [ ] Search `hwtc5a3c10` (lowercase): finds the serials.
- [ ] Filter by status and location. Next / Previous works past 25 rows.
- [ ] The Reels tab shows R-0001.

### Setup
- [ ] Create a unit, category, location and material. The material shows on Stock with zeros.
- [ ] Deactivate it: gone from Stock and pickers; "Show inactive" brings it back.
- [ ] A duplicate name shows the API's error message.

### Usage
Do these before Recoveries (the recovery check changes Maria's modem).
- [ ] The Usage tab sits between Movements and Recoveries. Two rows: Maria Dela Cruz and Jose Rizal, each "Repair" under the JO number, account no. under the name, crew "Crew Alpha", "2 materials · 1 serial", encoded by Dina Cruz.
- [ ] Pick FC-SC-APC and search `hwtc5a3c1000` (lowercase): only Maria's row, with an extra "FC-SC-APC" column reading "2 pc". Reload: both filters survive. Clear them.
- [ ] Click a JO number: the job order opens in a panel, without leaving the page.
- [ ] Click a date: the side panel lists the ONU with its serial and "1 pc", the connectors with "2 pc", then encoded by and when.
- [ ] Tick "Show reversed": Lena Bautista's row appears with a "Reversed" badge; her panel reads "Reversed by Dina Cruz on …: Encoded on the wrong job order" and has no Undo button.
- [ ] Open Jose Rizal's panel → **Undo usage**. The dialog reads "Return 2 materials to Crew Alpha and reopen <JO> for encoding?". The confirm stays disabled with "A reason is required." until you type a reason. Confirm: toast "Usage undone. Items returned to Crew Alpha.", the panel now shows Reversed with your name and reason. On Serials & reels, `HWTC5A3C1001` is back to Good at Crew Alpha.
- [ ] `dispatch` sees the Usage tab and the Undo button; `viewer` sees the tab without the Undo button.
- [ ] 375 px: Date, Job order, Customer and Used stay; Crew, Encoded by and Status are hidden; the panel opens full width with its own Close button.

### Recoveries
Uses Maria Dela Cruz's installed modem `HWTC5A3C1000`.
- [ ] Recoveries → **Record recovery**: search "Maria" and pick Maria Dela Cruz; serial `HWTC5A3C1000` (accepted, no warning); receiving location Main warehouse; save. The recovery is listed; on Serials & reels the serial is now **Terminated** at Main warehouse.
- [ ] Record the same serial again: refused.
- [ ] Serial `HWTC5A3C1010` (still in the warehouse): "Not installed (Good)".
- [ ] Back on Usage, try **Undo usage** on Maria's row: refused with "An installed serial has changed since; reverse by hand", and nothing changes.
- [ ] `dispatch` has no Recoveries tab; `viewer` sees the list without the Record button.

To start over with fresh job orders: `pnpm test:e2e` wipes the test database, then run the seed again.

## 3. Roles

- [ ] `viewer`: every tab except Setup → Tools; no action buttons.
- [ ] `dispatch`: no Recoveries tab; no action buttons.
- [ ] `root`: with no tenant picked, "Pick a tenant in the sidebar to see its warehouse."; after picking Demo MSP, the same data as `inventory`.
- [ ] A sales role opening `/warehouse`: "This page does not exist, or your role cannot open it."

## 4. Phone width (375 px, browser device toolbar)

- [ ] The tab bar scrolls sideways.
- [ ] KPI cards sit 2×2, labels on one line.
- [ ] Tables scroll inside their card; the page never scrolls sideways.
- [ ] Clicking a material opens a full-width panel with its own Close button.

## 5. Done

Stop the three terminals. Restart your normal API on port 3000 if you use it (`pnpm --filter @nexus/api start:dev`).
