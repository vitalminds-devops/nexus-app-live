# Phase 04E coverage ledger

This ledger covers UX-04, UX-07 and UX-11 (with UX-09 checked) on the warehouse screens, and gap G12. All results are Chromium only:
- **Spec:** an automated Playwright spec.
- **Script:** `explore.mjs before|after`, with screenshots inspected.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic seed. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| E01 | Adjust stock: three confirms give one POST, balance +1 | Admin 1440 | **Baseline:** 3 POSTs, +3 (**Script**). **Final:** **Spec** (API read-back), **Script**, mutation run |
| E02 | New delivery: three submits give one delivery; a refused save can be resubmitted | Admin 1440 | **Baseline:** 3 deliveries (**Script**). **Final:** **Spec** (API read-back), **Script**, mutation run |
| E03 | New transfer: three submits give one transfer | Admin 1440 | **Baseline:** 3 (**Script**). **Final:** **Spec**, **Script**, mutation run |
| E04 | Setup at 320: no page overflow; Tools reachable and on screen | Admin and Inventory 320; 360 and 390 | **Baseline:** 36 px overflow (**Script**, **MCP**). **Final:** **Spec**, **Script**, **MCP** |
| E05 | Reflow on all 10 warehouse routes | Admin 320, 360, 390 | **Script** before and after. `phone.spec` (Inventory 375). |
| E06 | Failed reference read: New delivery, New transfer, Adjust, Setup form, Serials, Stock | Admin 1440 | **Baseline:** empty pickers, no message (**Script**). **Final:** **Spec** (New delivery, Adjust) and **Script** (all six) |
| E07 | Stock panel balances and movements failure; Retry | Admin 1440 | **Spec** and **Script** |
| E08 | Tool declarations technician read failure; Retry | Admin 1440 | **Spec** and **Script** |
| E09 | Focus after closing the Stock, Usage, Tool declarations and Delivery details; focus on open; fallbacks (row hidden by search, `?open=` link); focus after Retry | Admin 1440 and 390 | **Baseline:** `BODY` (**Script**). **Final:** **Spec**, **Script**, **MCP** (Stock 390). The reviewer's probes reproduced the fallback cases before the fix. |
| E10 | Delivery document: upload, confirm, Cancel, remove once, read-back | Admin 1440 | **Spec**, **Script**, **Axe** (zero). `deliveries.spec` updated. |
| E11 | Setup create, Undo usage and Record recovery: one request per triple submit | Admin 1440 | **Spec** (Setup, Undo) and **Script** (all three) |
| E12 | Existing warehouse behavior: KPIs, adjust, setup and deactivation, serial search and paging, receipts and flagged serials, transfers and rejections, movements URL filter, usage filters and reversal, recoveries and role denials, tool declarations and Viewer denial | Admin, Inventory, Dispatch, Viewer and Technician per their specs | 94 related and shared-consumer tests, then `deliveries` 6 of 6 |
| E13 | Shared consumers: Business Center recoveries, JO materials and records, component compliance | Per their specs | Included in E12 |
| E14 | Matched screenshots and axe on all 10 routes | Admin 1440 Light and Dark, 390 Light | **Script** and **Axe**: identical before and after (see the report, §6) |
| E15 | Tenant and role scope | API E2E | 237 passed. No permission or query changes. |

**Not covered.**
- Screen readers, real touch devices, Firefox and Safari, and tablet widths.
- A branded tenant on these screens. Branding is unchanged and covered by `tenant-logo` and `theme` in the hosted suite.
- A Super Administrator with a selected tenant on the new error states. `useRefs` sends the selected tenant as before.
