# CRM + Warehouse UI redesign: locked design spec

Status: every board below is approved by the owner and locked. This file records the rules in words so a session without the conversation can build them. The visual source is the Claude Design artifact (read-only reference, owner: the repo owner):
https://claude.ai/artifact/EfMRHYbX6wBrXQXdJZ15FN (slug `6ea1a639-b09d-457e-b6ee-5e9052d77c71`). Board files are `project/<Name>.dc.html`; read one with the artifact `read_file` tool before building its page. Mock data in the boards is invented.

Branch: `ui/crm-warehouse-redesign`. Official shadcn Radix Nova only (CLAUDE.md "UI and verification policy"): never edit `components/ui/*`, no exceptions in `ui-governance.json`, no native controls.

## Global rules (apply to every page)

1. **Layout.** Dark sidebar, inset rounded content panel, page title 28px bold, a line `N total <things>` under it (cursor-paged lists say `N <things> on this page`), then a one-line description. Tenant accent stays white-label; primary action colour is ink (`#111827` light, `#E5E7EB` dark) unless the owner decides otherwise (open question 1).
2. **KPI strip.** One card, four cells separated by hairlines, each cell: icon, UPPERCASE label, mono value (+unit), one-line note. Replaces the old separate cards. Values that mix units are never added: one cell per unit or a count.
3. **Filters.** A search box (when the list is searchable) then dashed pill facets (`Kind`, `Status`, `Crew`, `Date` ...), multi-option list with check boxes and "Clear filter". Replaces every native select, "Show reversed/inactive" checkbox and date-picker pair. Date uses presets (Today, Last 7 days, This month) unless a page says otherwise.
4. **Table.** Tinted header row, one-line rows, no bloat. Row click (including the main column) opens the record's detail page: there is no side card and no "View details" menu item.
5. **Row actions.** The actions column shows the one primary action as an outlined 32px pill, then a `⋯` menu holding the remaining actions. Rules: the primary is not repeated in the menu; destructive items are red and last; if a row has neither a primary nor menu items, show nothing; a row with menu items but no primary shows only `⋯`; if the menu would be empty, hide `⋯`; the primary pill's accessible name is `<label> <row name>` so it is unique per row; if a page has no row actions at all (Transfers, Movements, Recoveries, Tool declarations) there is no actions column.
6. **Status.** Never generic badges. Each status has its own glyph shape plus text (check, triangle, return-arrow, circle-dash ...). Colour is secondary.
7. **Pager.** Cursor pager only: `Page N` and pill Previous/Next. No totals, no "Rows per page". Setup pages 25 rows client-side with the same control.
8. **Buttons.** Filled pill = the page's single primary action (36px page level, 32px in a row). Outlined pill = secondary. Disabled primary is grey, not faded.
9. **Detail pages** (`/<area>/<id>`): shadcn Breadcrumb (`Area › Record`, `Customers › Name › JO-…` when reached from a customer), header (title, status glyph, meta), page-level actions (one filled or outlined pill + `⋯`), KPI strip, tabs, content cards. A "back" crumb keeps list filters.
10. **Forms.** Long creates are pages with tabs (Details, Items ...), each field marked required/optional, the next/save pill grey until required fields are valid. Short forms stay shadcn Dialogs (Setup, Adjust stock, Reverse, Undo usage, Fix serial, Record recovery).
11. **Server rules unchanged.** The UI hides, the API enforces. New KPIs need summary endpoints (tenant-scoped, role-guarded, covered by Vitest + PostgreSQL tests).

## Pages and decisions

| Area | Boards | Notes |
|---|---|---|
| Job orders | Main, Page (new), JobOrderDetail | 5-stage tracker (Verify, Confirm, Dispatch, Field, Live); primary row pill per next move (`allowedMoves` from API); New job order opens `/job-orders/new` (already built). Detail: filled Dispatch + outlined Return + `⋯` (Put on hold toggles "On hold: <reason>", red Cancel). |
| Customers | Customers, CustomerDetail | Status facet; row primary "New job order" -> `/job-orders/new?customerId=`; detail tabs Overview / Job orders / KYC. |
| Sales | Sales, RecordDetails | Tabs Leads / Verification / Validation / Confirmation; Close deal dialog (plan chips + KYC upload, button grey until valid); lead detail page. |
| Dispatch | Dispatch, RecordDetails | Board (day nav, Crew facet, municipality groups, run order) and Crews tab; crew detail page. |
| Business center | BusinessCenter, RecordDetails | Six sub-pages (Communication logs, ADS/PDS call-outs, Surveys, CX logs, Inquiries, Recoveries); every record type reuses the communication-log detail layout. |
| Warehouse (all) | Stock ... Setup | A 10-tab sub-nav under the page header (Setup, Overview, Stock, Serials & reels, Deliveries, Transfers, Movements, Usage, Recoveries, Tool declarations; same permission rules as today). |
| Stock | Stock, StockDetail | KPI per serialized unit only; no persistent movements panel; detail `/warehouse/stock/<materialId>` tabs Overview / Movements / Serials. Row pill "Adjust stock". |
| Serials & reels | SerialsReels, SerialDetail | Serials / Reels tabs with counts; pills "Fix serial" and "Set remaining"; menu Write off (Good only, red) / Restore (Defective only). Details: unit facts + history (needs a history query, open question 4). |
| Deliveries | Deliveries, DeliveryDetail, NewDelivery | Row pill "Upload"; menu Reverse (red); reversed rows show only the glyph + "Undone/Reversed", no actions. Detail tabs Items / Documents / History. New page tabs Details, Items. |
| Transfers | Transfers, TransferDetail, NewTransfer | No row actions. Detail tabs Items / Serials / History. New page tabs Route, Items; save grey until From != To and an item exists. |
| Movements | Movements | Read-only ledger; Type/Material/Location facets (Type is a new API filter); Source links go to the delivery / transfer / job order detail page, not `?open=`. |
| Usage | Usage, UsageDetail | Row pill "Undo usage" (red outline, hidden when undone); detail tabs Lines / History. |
| Recoveries | Recoveries | Header "Record recovery" (dialog); row click opens the serial detail page. |
| Tool declarations | ToolDeclarations, ToolDeclarationDetail | Read-only; detail tabs Tools / Files. |
| Overview | Overview | Period pill (presets), KPI strip, four cards each with a "View ..." link; Open exceptions card only with Reports access. |
| Setup | Setup | Five tabs with counts; Status facet; row pill "Edit", menu Deactivate/Reactivate; New/Edit dialog with locked fields after create. |

## Open questions (owner has not answered; keep the stated default)

1. Primary action colour: ink (default) vs tenant accent.
2. Technician portal tool-declaration form: not designed.
3. Custom date ranges on Usage, Recoveries, Overview: presets only for now.
4. Serial and reel History card needs movement history filtered by serial/reel.
5. Reel/serial entry areas on New delivery and New transfer: only quantity steppers are designed; the existing serial/reel entry components stay and are restyled.
6. Business center KPI wording and the KYC document list.
