# UI-4 Warehouse: manual tests

Hands-on checks for the warehouse screens (spec: `docs/superpowers/specs/2026-11-23-ui-4-warehouse-design.md`). They run against the **test database** (`nexus_test`), so the dev database is never touched.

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

Open http://localhost:3101. Password for every user: `Correct-horse-9`.

| Username | Role |
|---|---|
| `inventory` | Inventory staff (main tester) |
| `viewer` | Viewer (read-only) |
| `dispatch` | Dispatch (read-only, no Recoveries) |
| `admin` | Admin |
| `root` | Super admin (pick "Demo MSP" in the sidebar) |

Sample data (tenant "Demo MSP"):
- Materials: ONU-HG8145 (serialized, pc), FDC-1C (reel, m), FC-SC-APC (bulk, pc).
- Locations: Main warehouse (warehouse), Crew Alpha (crew).
- One delivery into Main warehouse: 30 ONU serials `HWTC5A3C1000` to `HWTC5A3C101D` with MACs, reel `R-0001` of 2,000 m, 500 connectors.
- One transfer of the first 5 serials (`HWTC5A3C1000` to `HWTC5A3C1004`) to Crew Alpha.

## 2. As `inventory`

### Stock (landing page)
- [ ] The cards show ONU-HG8145: 25 in warehouses, 5 with crews.
- [ ] Clicking a material opens the side panel: balance per location and latest movements; for ONU also installed, defective and pulled out.
- [ ] Adjust stock → FC-SC-APC, Main warehouse, `-1`, a reason → Confirm. Stock drops to 499.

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
- [ ] Scan `HWTC5A3C1006`: OK. Scan `HWTC5A3C1001`: "At Crew Alpha". Scan `hwtc5a3c1007` (lowercase): matches.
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

### Recoveries
- [ ] The list loads.
- [ ] Recording one needs a serial that is **installed** (usage encoded on a job order). The seed has none, so test this on data with an installed unit: pick the customer, type the serial, pick the receiving location, save. The row appears, and the serial shows "Terminated" on Serials & reels.

### Usage
The seed has no job orders. To get usages, with the API on 3100, from a small Node script (log in with `POST /auth/login`, `{ login, password }`):
1. As `admin`: `POST /users` a `TECHNICIAN`; as `dispatch`: `POST /crews` `{ name: "Crew Alpha", leaderId, memberIds: [leaderId], stockLocationId: <Crew Alpha location> }`.
2. As `inventory`: transfer some FC-SC-APC to Crew Alpha (`POST /transfers`, `remarks` required).
3. Per usage: as `admin` `POST /customers`; as `dispatch` `POST /job-orders` `{ type: "REPAIR", customerId }`, then `POST /job-orders/:id/transitions` `{ to: "DISPATCHED", crewId }` and `{ to: "RESOLVED", accountNumber: <unique>, completedAt: <a minute from now> }`; then `POST /job-orders/:id/usage` `{ items: [{ materialId: ONU, serialId: <HWTC5A3C1000's id from GET /serials?serialNo=> }, { materialId: FC-SC-APC, quantity: 2 }] }`.
4. Make three; reverse one with `POST /job-orders/:id/usage/reverse` `{ reason: "Encoded on the wrong job order" }`.

Login is rate-limited: reuse tokens, and wait if you get 429.

- [ ] The tab sits between Movements and Recoveries. Rows show date, JO number with "Repair" below, customer with account no., crew, "2 materials · 1 serial", encoded by.
- [ ] Pick FC-SC-APC and search `hwtc5a3c1000` (lowercase): one row, an extra "FC-SC-APC" column reading "2 pc". Reload: both filters survive.
- [ ] Clicking the JO number opens the job order sheet in place.
- [ ] Clicking the date opens the side panel: one line per material (serial in mono, unsigned quantity with unit), crew, remarks, encoded by and when.
- [ ] "Show reversed": the reversed usage appears with a "Reversed" badge in a Status column; its panel reads "Reversed by … on …: <reason>" and has no Undo button.
- [ ] Undo usage on a live one: the dialog reads "Return 2 materials to Crew Alpha and reopen <JO> for encoding?", focus is on that sentence, the confirm stays disabled with "A reason is required." until a reason is typed. Confirm: toast "Usage undone. Items returned to Crew Alpha.", the panel stays open showing Reversed with your name and reason.
- [ ] Error: open Undo on a live usage, reverse it through the API meanwhile, then confirm: the dialog shows "No encoded materials to reverse" and keeps the reason.
- [ ] `dispatch` sees the Usage tab; `viewer` sees it without the Undo button.
- [ ] 375 px: Date, Job order, Customer, Used stay (Crew, Encoded by, Status hidden); the panel opens full width with its own Close button.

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
