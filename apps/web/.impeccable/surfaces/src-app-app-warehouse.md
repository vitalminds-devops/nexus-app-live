---
version: 1
slug: "src-app-app-warehouse"
primary_target: "src/app/(app)/warehouse"
related_targets: []
---

# Warehouse surface

Scope: `apps/web/src/app/(app)/warehouse` (Stock, Deliveries, New delivery, New transfer, Movements, Serials & reels, Recoveries, Setup). Mode: Operate. An extension of the incumbent shell and `docs/design/DESIGN-SYSTEM.md`; no new visual language. Product truth lives in `apps/web/PRODUCT.md`, screen content in `docs/superpowers/specs/2026-11-23-ui-4-warehouse-design.md`, and the concrete component decisions for the builders in `.superpowers/sdd/2026-11-23-ui-4-warehouse/design-direction.md`.

Audience and job: inventory staff at a desktop all day receive deliveries of hundreds of serials by scanner or paste, issue stock to crews, and find where any unit is. Dispatch and viewers read only.

## Direction contract

THESIS: The warehouse is a ledger you can scan, not a storefront. Every number on screen traces to a stored record, in its own unit. It refuses the inventory-template arrangement of value columns, trend deltas, stock-health donuts and "Showing 1–8 of 1,283".

OWN-WORLD: The Nexus shell as it stands: gray-50 canvas, white rounded-xl cards with one gray-200 border, near-black navy sidebar, tenant `--primary` only on primary buttons and the active tab underline, Geist with tabular numerals, Geist Mono only for serial numbers, MACs and reel numbers. Colour appears only in status badges from `packages/shared`.

STORY: Staff open Stock, see how many units sit in warehouses and with crews, pick a material to see where it is, then scan a delivery or a transfer and see each bad number named before and after the server answers.

FIRST VIEWPORT: Underline tab bar at the top of the content column; below it the page title with New delivery / New transfer / Adjust stock on the right; a row of four plain-count KPI cards; the toolbar and the materials table; a 360 px panel on the right with recent movements.

FORM: Extension of the incumbent app shell. seed: none (pinned) — "No new visual language. This extends the existing shell and DESIGN-SYSTEM.md." and "Run impeccable on this as an extension of the incumbent look, in its Operate mode" (UI-4 spec).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

SCAN GATING (controller ruling, 2026-11-23): New delivery keeps Save disabled while any row is flagged by the lookup (its 409 names no rows), unlike New transfer, where Save stays enabled and the server's 409 rejections are mapped back onto rows; OK rows in the delivery list show no "New" badge.

## Unresolved

None. Activity lists show the tenant date-time from `lib/format.ts` (`dateTime`); no relative-time formatter is added.
