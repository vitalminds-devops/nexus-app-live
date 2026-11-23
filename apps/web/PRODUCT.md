# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Staff of an internet service provider (an "MSP" in Nexus terms), working inside one tenant:

- **Inventory staff**, at a desktop most of the day: receiving supplier deliveries (often hundreds of modems at once, by barcode scanner or pasted from the supplier's sheet), issuing stock to field crews, correcting counts.
- **Sales support and sales agents**: leads, close deals, verification and confirmation queues.
- **Dispatch**: assigning job orders to crews and checking what each crew is carrying.
- **BC officers**: customer care, communication logs, collections.
- **Technicians**: in the field, on phones (their own field layout).
- **Administrators and viewers**: glancing at summaries, managing users and settings.
- **Super administrators**: run the platform across all tenants.

## Product Purpose

Nexus is a multi-tenant, white-label operations platform for MSPs. It replaces two legacy systems (the CRM and the Inventory system) with one system of record: one user table, one central job order shared by sales, dispatch, business center and warehouse, and an append-only stock ledger. Success is the business running its daily work in Nexus after cutover, with fewer double entries and fewer counts that don't add up.

## Positioning

One job order moves from sale to installation to the materials it consumed, in one place, for any MSP that rents the platform. The tenant's name, logo and colour are data, never code.

## Operating Context

- All-day work screens used in an office, plus phones in the field for technicians.
- Philippine MSPs: pesos, PSGC addresses, the tenant's timezone.
- Legacy habits carry over: MRF and shipping numbers on deliveries, reels of fiber in meters, modems tracked by serial and MAC.
- Go-live is staged (decision 0012): Phases 1–3 at Cutover A, later modules one by one.

## Capabilities and Constraints

- Nine fixed roles; what a role may read or change comes from one permission matrix in `packages/shared`, minus per-tenant restrictions. The server enforces every rule; the UI only hides.
- Lists page by cursor without totals.
- Stock changes only through documents (delivery, transfer, usage, adjustment, recovery); nothing is edited or deleted, a mistake is corrected by another document.
- Uploaded files are private and downloaded through authenticated routes.

## Brand Commitments

- White label: the tenant's logo and primary colour come from tenant data; the Nexus logo is the default before login and when a tenant has none.
- "Made by Vitalminds" credit on the login screen and in the sidebar.
- Visual language is set in `docs/design/DESIGN-SYSTEM.md`.

## Evidence on Hand

- Mockups in `docs/ui-mockup/` (login, dashboard, customers, inventory): they set the style, not the content.
- Logos in `docs/logo/`.
- No customer testimonials, photos of materials or profile photos exist; do not invent them.

## Product Principles

1. The server decides; the screen never relies on hiding alone.
2. Dense but readable: these are all-day work screens.
3. Show real data only; a number the system does not store is not shown.
4. One record, many teams: every module looks at the same job order and the same ledger.

## Accessibility & Inclusion

WCAG 2.1 AA, full keyboard use, status never shown by colour alone (DESIGN-SYSTEM § 11).
