# UI-4 Warehouse: design

Date: 2026-11-23. Status: draft for approval.

## Intent

The Phase 4 warehouse API is built (MIGRATION-PLAN § Phase 4). What's missing is the web UI: `/warehouse` shows the "built in UI-4" placeholder. This work builds the warehouse screens in `apps/web` so the inventory team can run their daily work in Nexus. Warehouse goes live with Cutover A or right after it (Q0012-2), so the screens must hold up under real daily use, not just a demo.

**Users, most to least frequent:**
- Inventory staff at a desktop, all day: deliveries, transfers to crews, adjustments.
- Dispatch, checking crew stock (read only).
- Managers and viewers, glancing at the overview (read only).

Technicians on phones matter to the business, but their screens come with UI-3 (below).

## Goals

- Inventory staff can receive a delivery of hundreds of serials by **barcode scanner or by pasting** from the supplier's sheet, and see bad or duplicate entries before they submit.
- Staff can issue stock to a crew by **scanning or pasting serial numbers**. The server confirms each one is in stock at the source location, and the form names every number that isn't.
- Staff can find any serial, reel, movement, delivery or recovery, and see where the stock is, by location.
- Staff can maintain the reference lists the warehouse runs on: materials, units, categories, locations and tools.
- Read-only roles (DISPATCH, VIEWER) see every warehouse screen their permissions allow, and are offered no actions. DISPATCH has no recoveries access, so the Recoveries tab is hidden for DISPATCH; VIEWER doesn't see Tools.

## Non-goals (deferred, with where they go)

| Not now | Goes with | Why |
|---|---|---|
| Usage encoding and reversal on a job order | UI-3 job-order detail | Lives on a screen that doesn't exist yet. User's pick: warehouse-only now. |
| Modem pull-out receipt | UI-3 job-order detail | Same |
| Technician tool declarations; "my crew's stock" for technicians | UI-3 Today (field layout) | Technicians have no Warehouse access (`permissions.ts`); the user chose to wait for Today rather than add a stopgap screen |
| Excel export of the summary | Phase 7 reports UI (UI-8) | API builds reports as background jobs |
| Low-stock thresholds and badges | Not planned | No threshold in the data model; the user chose "what the API has" |

## Anti-goals

- **No invented numbers.** The inventory mockup's unit cost, unit price, stock value, "↑ 3.8 % from last month" and "Showing 1–8 of 1,283" have no data behind them in Nexus. They are not shown (PRODUCT.md principle 3).
- **Never add up different units.** Reels are in meters, BULK materials in their own unit, serialized items in pieces. No card or total may sum across units.
- **No browser-side check standing in for the server.** The form may warn early, but the server's answer is the one shown.
- **No new visual language.** This extends the existing shell and DESIGN-SYSTEM.md.

## Constraints

- Stack and rules: `CLAUDE.md`. The web talks to the API over HTTP only; permissions come from `packages/shared` (`canRead` / module scope as in `lib/nav.ts`). The server enforces everything.
- Warehouse permissions (`packages/shared/src/permissions.ts`): `WAREHOUSE` is RCU for SUPER_ADMIN, ADMIN and INVENTORY_STAFF, and R for DISPATCH and VIEWER. Deliveries, transfers and reference-data creates need C; adjustments, reference-data edits and deleting a delivery document need U. Recoveries use `TERMINATED_SUBSCRIBERS`; tools use `TECHNICIAN_PORTAL`. VIEWER has no `TECHNICIAN_PORTAL`, so the Tools sub-tab is hidden for VIEWER (my call).
- **SUPER_ADMIN follows the tenant switcher** (user's answer). Creates already take `tenantId` (`tenantForCreate`). Reads don't, so `tenantWhere` would sum every tenant; see API change 4.
- The API has no edit or delete routes for stock documents. A mistake is corrected by another document: a transfer back or an adjustment. The UI says so where staff would look for "edit".
- Keyset paging, no totals (`WEB-UI.md § 5`): Previous / Next with the existing `cursor-pager` for movements, serials, deliveries and recoveries. Reference lists and reels come back whole and are paged in the browser.
- Material and location names in movements are joined in the browser from the reference lists, which are loaded once. Serial no., reel no. and creator name come from the API (API change 5). They can't be joined in the browser, and warehouse roles can't read other users.
- Serial status, movement type, material kind and location type exist today only in Prisma and in API DTO consts. They move to `packages/shared` (enums, plus labels and tones in `labels.ts`, checked by `shared-enums.spec.ts`), and the API DTOs import them (DESIGN-SYSTEM § 7).
- Every screen works at phone width (tables scroll inside their card, per DESIGN-SYSTEM § 5.1) without being designed phone-first.

## Approaches considered

**Turning scanned serial numbers into what a transfer needs.** `POST /transfers` takes serial *IDs*. The serials search only does a partial match ("contains") and returns at most 500 per request.

- **A. Small API addition (picked).** Transfers accept serial and reel numbers, and a batch exact-match lookup lets the form flag bad scans as they come in. The server stays the judge, it takes one request, and staff see exactly which numbers are wrong. Cost: about a day of API work and tests.
- **B. UI only.** Download every in-stock serial at the source location, 500 at a time, and match in the browser. No backend work, but many requests per form on a large warehouse, a list that goes stale while someone scans, and partial-match pitfalls (`ABC1` vs `ABC12`). Rejected.

The user asked for a recommendation and went with A.

**Page structure.** Real sub-routes under `/warehouse` with a tab bar, picked over in-page tabs like Sales. Six sections, each with its own forms, are too many for one page, and staff need bookmarks, shareable links and a working back button. This was my call; the user didn't object.

## API changes

1. **`POST /serials/lookup`**, `WAREHOUSE` R. Body: `{ serialNos?: string[], macAddresses?: string[] (each 1–2000, trimmed, unique), materialId?: uuid, locationId?: uuid }`.
   - Returns `{ found: Serial[] (with materialId, locationId, status, macAddress), missing: string[] }`.
   - Exact match only, tenant scoped. `missing` keeps the caller's order.
   - Serial numbers are unique per **material**, not per tenant (0008). One number can therefore return several serials, so callers pass `materialId` when they know it. MAC addresses are unique per tenant, so any MAC hit is a clash.
   - **Delivery form:** a number already exists if it matches the same material and serial no., or any MAC.
   - **Transfer form:** flags numbers that are missing, at the wrong location, or not `GOOD`. The material is inferred from a scan only when the scan matches exactly one material.
   - **Recovery form:** the serial must be `INSTALLED`.
2. **`POST /transfers` items** accept `serialNos?: string[]` and `reelNos?: string[]` as alternatives to `serialIds` / `reelIds`.
   - Sending both forms for one item is a 400.
   - Numbers resolve within the item's material, inside the same transaction as the transfer, in the caller's tenant.
   - Any number that is unknown, at another location, or not movable fails the whole transfer with a **409**, the status the ID path already uses.
   - The error body is structured and lists every bad item: `{ message, invalid: [{ value, reason: 'NOT_FOUND' | 'WRONG_LOCATION' | 'NOT_GOOD', locationId? }] }`. The ID path returns the same shape, so the form maps both onto rows (my call).
3. **`TERMINATED_SUBSCRIBERS` gains `INVENTORY_STAFF: 'RC'`** (user's answer: the unit physically arrives at the warehouse). Edit `permissions.ts`, its spec, and decision 0003's matrix with a dated note.
4. **SUPER_ADMIN tenant on reads.** The warehouse and warehouse reference-data reads take `tenantId?: uuid`:
   - routes: summary, balances, movements, serials, reels, lookup, deliveries, recoveries, units, categories, locations, materials, tools
   - SUPER_ADMIN must send it (400 without it), and it filters the results.
   - Everyone else: it is ignored, and their own tenant applies.
   - One helper next to `tenantWhere` in `common/tenant-scope.ts`. The web sends `useSession().tenantId`.
5. **Names in reads** (my call, the smallest fix): movements include `serial.serialNo`, `reel.reelNo` and the creator's name; deliveries and recoveries include the creator's name. This is a Prisma `include`/`select` only.
6. **Tests (Vitest e2e, like the existing warehouse e2e):**
   - lookup: exact vs partial, the same number under two materials, a MAC clash, another tenant's serial
   - transfer by numbers: happy path, unknown, wrong location, not GOOD, both forms in one item, the structured 409 body on both paths
   - recoveries: INVENTORY_STAFF can list and create
   - SUPER_ADMIN: reads without `tenantId` → 400; with it, only that tenant's rows
   - tenant isolation for every touched route

Nothing else changes in the API. The existing routes cover the rest (`warehouse.controller.ts`, `reference-data.controller.ts`).

## Screens

All under the Warehouse nav item, behind a tab bar: **Stock · Deliveries · Movements · Serials & reels · Recoveries · Setup**. Action buttons appear only when the role has the permission.

### Stock (`/warehouse`): landing for INVENTORY_STAFF

Based on the inventory mockup layout: header with actions, KPI row, toolbar, table, 360 px side panel.

- **Actions:** New delivery, New transfer (C); Adjust stock (U).
- **KPI cards** come from `GET /stock/summary`, serialized materials only so the units are the same: in warehouses, with crews, defective, pulled out. Plain counts with no deltas, because there's no history to compare against. Impeccable's design pass may pick a different set, within the anti-goals.
- **Table:** one row per active material from the summary.
  - Code and description (initials tile, no photos), plus kind.
  - Usable stock in warehouses, with crews and elsewhere, each with its unit.
  - For serialized materials: installed, defective, pulled out.
  - Filter by kind and category; search by code or description, done in the browser because the summary returns every material.
- **Side panel:**
  - With no row selected: recent movements across the tenant (`/stock/movements?limit=10`).
  - With a material selected: its balance at each location (`/stock/balances?materialId`) and its recent movements, with "View all →" to Movements filtered to that material.

### Deliveries (`/warehouse/deliveries`)

- **List:** date, location, MRF no., shipping no. and created by, with Previous / Next. Filter by location (the API filters by location only). A row opens a detail sheet: the header fields, items (from the delivery's movements via `sourceId`), and documents (upload, download, delete through `/deliveries/:id/files`, using the types the API allows).
- **New delivery (`/warehouse/deliveries/new`)**, a full page because the form is long:
  - Header fields: location (warehouse type first), delivery date, MRF no., shipping no., remarks.
  - Items: pick a material, and the entry adapts to its kind.
    - **SERIALIZED:** a **scan field** (Enter adds a row and keeps focus) and a **paste box**. Paste accepts one serial per line, optionally followed by a MAC address separated by a tab, comma or spaces. Both feed one list showing a count. Duplicates within the delivery are flagged right away. Serials that already exist in the tenant are flagged through `/serials/lookup`, debounced. Rows can be removed one by one.
    - **REEL:** rows of reel no., meters (default 2000, editable) and an optional serial.
    - **BULK:** quantity.
  - Documents can be attached after the delivery is saved, on its detail sheet, because the upload route needs the delivery ID.
  - On submit, the server's error is shown as is, and nothing is cleared.

### New transfer (`/warehouse/transfers/new`)

- From location, to location (crews offered first when "from" is a warehouse), and remarks (required by the API).
- Items by kind:
  - **SERIALIZED:** the same scan field and paste box. Each number is checked through `/serials/lookup` with `locationId = from`. Rows are marked OK, not found, at another location (named), wrong status, or a different material than the line. The material can be inferred from the first good scan.
  - **REEL:** scan or pick from the reels at the source (`/reels?locationId`, the whole list).
  - **BULK:** quantity, with the available amount at the source shown (`/stock/balances`).
- Submit sends numbers (API change 2). If the server rejects it, its list of bad numbers is mapped back onto the rows.

### Movements (`/warehouse/movements`)

- The ledger, newest first, with Previous / Next.
- Filters: material and location (what the API supports); the URL carries them so the "View all" links work.
- Columns: when, type (badge), material, location, quantity (signed, with unit), serial or reel no., source (a link when it's a delivery; the type name otherwise), and who.
- **Adjust stock** dialog: BULK materials only (API rule). Fields: material, location, signed quantity, reason. Shown on Stock and Movements to roles with U, with a confirm step.

### Serials & reels (`/warehouse/serials`)

- **Serials tab:** search by serial number (the API's partial match is right here), filters for status, material and location, Previous / Next. Status badge per DESIGN-SYSTEM § 7.
- **Reels tab:** filters for material and location, the whole list, meters remaining.

### Recoveries (`/warehouse/recoveries`)

- **List:** customer (name and account no.), serial, location, pulled-out date, crew, NAP code, with Previous / Next and a location filter.
- **Record recovery** (`TERMINATED_SUBSCRIBERS` C: admins, BC officers and, after API change 3, inventory staff), in a dialog or sheet:
  - Customer search (the existing `/customers` search).
  - Serial number, checked through `/serials/lookup`; it must be `INSTALLED`.
  - Receiving location, pulled-out date and time, crew name, NAP code, remarks.

### Setup (`/warehouse/setup`)

- Sub-tabs: **Materials, Units, Categories, Locations, Tools.**
- Each is a whole-list table with create and edit dialogs (C / U) and an active/inactive toggle. Inactive rows are hidden by default and shown with a filter.
- Material kind is chosen at creation. Locations have a type (warehouse, crew, other). Which crew holds a crew location is set on the crew (`Crew.stockLocationId`, `DISPATCH` C/U) on the UI-3 Crews screen, not here (my call: inventory staff lack `DISPATCH` write, and the field lives on the crew).

## How it gets designed

- Run impeccable on this as an extension of the incumbent look, in its Operate mode: precision and restraint, with patterns staff already know.
- Sources of truth: `apps/web/PRODUCT.md` (drafted in this round, to be confirmed with this doc), `docs/design/DESIGN-SYSTEM.md`, `globals.css`, and the existing UI-2 screens.
- No image generation is available, so the build is code-first. Impeccable's craft floor is read before any UI edit, and its detector runs once over the finished screens. The finish reviewer checks them against this doc.
- Verify by looking at the screens in a browser at desktop and phone widths, with an INVENTORY_STAFF user and a VIEWER user.

## Docs to update when done

- `WEB-UI.md § 4 UI-4`: what's built and what moved to UI-3.
- `MIGRATION-PLAN.md § Phase 4` status: web UI built, with the deferrals listed.
- Decision 0003 matrix: INVENTORY_STAFF gets RC on terminated subscribers (API change 3). This departs from legacy, where only Admin and BC Officer could (Inventory audit FEATURES F13), so it gets a dated amendment note in 0003 **before** code.
- Decision 0004 says "SUPER_ADMIN: no tenant filter". Add a dated amendment **before** code: on warehouse reads a SUPER_ADMIN names the tenant (`tenantId`, required), as collection days already do (`collections.controller.ts`).
- `DESIGN-SYSTEM.md § 9`: warehouse KPI cards carry no delta line (no history to compare against), and there are no cost, price or value columns.
- The new API routes, wherever the existing routes are documented.
- Delete `/warehouse` from the placeholder's reach. The `[...slug]` catch-all stays for the other modules.

## Left to the builder

- Exact KPI choice and layout details within the anti-goals; component split; file names.
- Where the paste parser lives. My call: `packages/shared`, with a Vitest spec, because `apps/web` has no test runner. The parser handles separators, blank lines and duplicates.
- Debounce timing and batching of lookup calls while scanning.
- Whether "Record recovery" is a dialog or a sheet.
