# Phase 04G coverage ledger

This ledger covers UX-07 and UX-11, one WCAG 2.5.3 label (C5), with UX-03, UX-08 and UX-09 checked, on Collections (Payments, IBAS imports, Daily reconciliation), Dashboard, Reports and Settings → Activation targets. It also covers gap G14. All results are Chromium only:
- **Spec:** an automated Playwright spec (`collections-reporting-ux` unless named).
- **Script:** `explore.spec.ts before|after`, with screenshots inspected.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Unless a row says otherwise, scripted and MCP "after" results ran on `69d0b87` and specs on `82c4955`. Before and after use the same synthetic seed: the warehouse demo seed plus the Cash, Check (bank required) and BDO payment options. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| G01 | Save reconciliation, attach evidence and Verify: one request each for three submits or clicks | BC Officer 1440 | **Baseline:** 3 PUTs; 3 POSTs and 3 stored files; Verify 409/200/409 (**Script**). **Final:** 1 each with one file, verified by API read-back (**Spec**, **Script**). Mutation run with the guard removed: 3 requests, so the spec catches it. |
| G02 | Approve and Reopen: one request each, no false error after success | Admin 1440 | **Baseline:** 200/409/409 each, then "The day is not verified, or already approved" or "The day is not signed off" shown after the success (**Script**). **Final:** one 200 each, no alert (**Spec** for Approve, **Script** for both) |
| G03 | IBAS import and Generate Excel: one request each | BC Officer, Admin 1440 | **Baseline:** 3 imports (the status said "Imported 0 · Skipped 1 duplicate"); 3 report jobs (**Script**). **Final:** 1 import ("Imported 1 · Skipped 0 duplicates"), 1 job, verified by API read-back (**Spec**, **Script**) |
| G04 | Approve asks for confirmation (DESIGN-SYSTEM §6) | Admin 1440 | **Baseline:** no confirmation (**Script**). **Final:** `alertdialog`. Cancel sends nothing and returns focus to Approve. Confirming ×3 sends one POST, and focus goes to the Sign-off heading (**Spec**, **Script**). A day approved concurrently by another user: the confirmation closes, the page shows "already approved" once, no second POST, focus on the Sign-off heading (**Spec**, found by the reviewer's probe, RED first). |
| G05 | Evidence removal confirmation and focus | BC Officer 1440 and 390; Super Admin 1440 | **Baseline:** a generic `dialog`, 3 DELETEs (204/404/404), focus to `BODY` after confirming (**Script**, **MCP** at 390). **Final:** `alertdialog`. Escape and Cancel return to Remove. Confirming sends one DELETE, and focus goes to Evidence file, including after the last file is removed (**Spec**, **Script**, **MCP** keyboard at 390). The Super Administrator's DELETE still carries `tenantId` (**MCP**). |
| G06 | Failed payment options read | BC Officer 1440 | **Baseline:** message only, no Retry (**Script**). **Final:** alert with Retry. Retry lists the payment types, and focus stays in the dialog (**Spec**, **Script**). |
| G07 | Retry focus: collection day, dashboard, report types, report requests, activation targets | BC Officer, Admin 1440 | **Baseline:** `BODY` on all five (**Script**). **Final:** Collection day, the dashboard tab panel, and the report-type, report-request and targets regions (**Spec** for the first two, **Script** for all five). Payments and IBAS lists already kept focus (4F). |
| G08 | Focus after Verify, Reopen, Save reconciliation and Attach evidence | BC Officer, Admin 1440 | **Baseline:** `BODY` after each (**Script**; Save and Attach found by the reviewer's probes). **Final:** the Sign-off heading after Verify and Reopen, Manual total after Save, Evidence file after Attach, and Evidence file after a refused upload (400) (**Spec**, RED first for Save, Attach and the refused upload; **Script** for Verify and Reopen) |
| G09 | Report Download accessible name (WCAG 2.5.3) | Admin 1440 | **Baseline:** axe `label-content-name-mismatch` ×3 (**Axe**). **Final:** "Download Stock balances (now) Excel", and the axe rule no longer reports (**Spec**, **Axe**). The existing `reporting` name match still passes. |
| G10 | Target editor with a failed plans read | Admin 1440 | **Baseline:** Retry and disabled Save already present, but the picker said "No plan families available" (**MCP**). **Final:** "Plan families could not be loaded" (**MCP**). The scripted probe was defeated by a cached query in both runs. |
| G11 | Reflow on all 6 routes | Admin 320, 360, 390 | Page overflow 0 before and after (**Script**) |
| G12 | Matched screenshots and axe on all 6 routes | Admin 1440 Light and Dark, 390 Light | No new violations. The pre-existing `region` ×3 (shell, 1440) and `scrollable-region-focusable` (IBAS and Dashboard tables at 390) are unchanged (**Script**, **Axe**). Dialogs inspected in Dark (**MCP**). |
| G13 | Existing behavior: payment net preview, bank requirement, IBAS duplicates, separate verifier and approver, approved-day lock, private evidence download, Viewer read-only and Dispatch denied; dashboard tenant days and module tabs, Sales Agent own scope; report queue, download, worker failure and platform tenant filter; target create and admin-only edit | BC Officer, Admin, Viewer, Dispatch, Sales Agent, Sales Support, Super Admin per their specs | `collections` (Approve now confirmed in the dialog), `reporting` |
| G14 | Shared consumers of `LoadError` and the Business Center components | Per their specs | `business-center-ux`, `warehouse-ux`, `recoveries`, `component-compliance`, `foundation-recovery` |
| G15 | Tenant and role scope | API E2E | 237 passed. No permission, query or API change. |

**Not covered.**
- Screen readers, real touch devices, Firefox and Safari, and tablet widths.
- A branded tenant on these screens. Branding is unchanged and covered by `tenant-logo` and `theme` in the hosted suite.
- Business acceptance of the workbook contents. No report definition changed (see [Reporting cutover](../../REPORTING-CUTOVER.md)).
