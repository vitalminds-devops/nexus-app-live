# Phase 04C coverage ledger

This ledger covers UX-06 and UX-09–11 for job orders and Dispatch, with gap G11 and the 4B handover. All results are Chromium only:
- **Spec:** an automated Playwright spec.
- **Script:** `explore.mjs`, with screenshots inspected by the agent.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic fixture. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| J01 | Edit crew with a failed technicians read: no cleared leader or driver, Retry, focus back to the row menu | Dispatch 1440 | **Baseline:** **MCP**, leader and driver cleared on save. **Final:** **Spec**, **MCP**, and **Axe** (zero, both themes) |
| J02 | Crews read failure and Retry | Dispatch 1440, Light and Dark | **Spec**, **MCP** and **Axe** (`region`, shell) |
| J03 | Row menu transitions read failure, Retry, focus inside the menu | Dispatch 1440, Light and Dark | **Spec** and **MCP**. **Axe** has the same set as a normal open menu. |
| J04 | Dispatch dialog with failed or pending crews: submit disabled, Retry | Dispatch 1440 | **Spec** and **MCP** |
| J05 | Keyboard reorder focus, including the group edge | Dispatch 1440 | **Baseline:** `BODY` (**MCP**). **Final:** **Spec** and **MCP** |
| J06 | Focus return: Group dialog, Edit crew, a move out of a filtered list, Cancel on unfiltered `/job-orders`, the sheet's Move or hold | Dispatch 1440 | **Baseline:** `BODY` for Group, Crew and move-out (**MCP**). **Final:** **Spec** and **MCP** |
| J07 | Refused reorder (row moved to another day) reloads the board | Dispatch 1440 | **Spec**. The 400 is read back. |
| J08 | Transition: one POST, no dismissal while saving, refusal focused, history read back | Dispatch 1440 | **Baseline:** 3 POSTs, Escape closed the dialog, focus outside (**MCP**). **Final:** **Spec** plus a mutation run |
| J09 | Committed move closes within 2 s while list reads hang; status read back | Dispatch 1440 | **Spec** |
| J10 | Attachment removal: confirmation, Cancel, Remove, focus, read-back | Dispatch 1440, Light and Dark | **Spec**. **Axe** zero. Existing `job-order-records` updated. |
| J11 | New job order with a failed KYC read: no "missing" label | Dispatch 1440 | **Spec** |
| J12 | Stale outcome form (409, values kept, captured attempt id) and the replacement-crew flow | Dispatch, technicians, Viewer | `dispatch.spec` (3) |
| J13 | `?status` URL reload, keyset Next, Viewer read-only tabs, materials | Dispatch, Viewer | **MCP** (G11). `job-order-records` and `job-order-materials` |
| J14 | Shared consumers: Pipeline, Today and phone, Business Center, usage, SAR, recoveries, roles and denied Dispatch, shell | Per their specs | 71 plus 41 targeted runs passed |
| J15 | Visual matrix: board, crews, list, sheet | 1440 and 390 in Light and Dark, 320 Light | **Script**. Overflow 0 everywhere. |
| J17 | Crew dialog keeps Leader edits when a background reload of the technicians fails | Dispatch 1440 | **Spec** (clock-driven stale reload), RED on `a3f5319` |
| J18 | Refused reorder: focus on the remaining row's controls after the reload | Dispatch 1440 | **Spec**, RED on `a3f5319` |
| J19 | Attachment removal refusal: focus in the confirmation, one DELETE, file kept | Dispatch 1440 | **Spec**, RED on `a3f5319` |
| J20 | Stale outcome form refused again on retry, same captured attempt id, status unchanged | Dispatch 1440 | **Spec** |
| J16 | Interaction timings | Dispatch, same host | **Script**, single samples, two after samples (report §6) |

**Not covered.**
- Screen readers, real devices, Firefox and Safari, tablet widths and zoom beyond 320 CSS px reflow.
- A complete local full browser suite: stopped by host memory pressure after 110 passing tests. The hosted job is the full run.
- A branded tenant on these pages. Branding is unchanged and covered by `tenant-logo` and `theme` in the hosted suite.
- Roles other than Dispatch and Viewer for the new states. They share the same components and permission checks, and `roles` passed.
