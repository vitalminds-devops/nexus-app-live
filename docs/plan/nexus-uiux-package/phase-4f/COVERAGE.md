# Phase 04F coverage ledger

This ledger covers UX-07 and UX-11 (with UX-09 and UX-10 checked) on the Business Center and Outages screens, and gap G13. All results are Chromium only:
- **Spec:** an automated Playwright spec (`business-center-ux` unless named).
- **Script:** `explore.spec.ts before|after`, with screenshots inspected.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic seed: the warehouse demo seed plus the `business-center.spec` log options, one open outage and one communication log. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| F01 | FOR_JO communication log: three submits give one log and one job order | BC Officer 1440 and 390 | **Baseline:** 3 POSTs, 3 logs, 3 job orders (**Script**). **Final:** **Spec** (API read-back by type and customer), **Script**, **MCP** (Enter ×3 at 390), mutation run |
| F02 | Outbound call, survey, CX, inquiry, new outage, outage edit: one request per triple submit | BC Officer 1440 | **Baseline:** 3 rows each, 3 PATCHes, and survey 201/409/409 (**Script**). **Final:** 1 each, survey 201 only (**Script**). Outage covered by **Spec**. |
| F03 | Refused save (400) corrected and resubmitted with exactly one more request | BC Officer 1440 | **Spec**, mutation run |
| F04 | A save finishing after its dialog was dismissed does not close the next dialog | BC Officer 1440 | Found by the reviewer's probe. **Spec**, RED before the fix. |
| F05 | Failed `/log-options` read in the communication-log and CX dialogs: Retry, a Retry that fails again, recovery, CX Save disabled | BC Officer 1440 | **Baseline:** message only, no Retry (**Script**, screenshots). **Final:** **Spec**, **Script**, screenshots |
| F06 | Failed list reads (logs, subscribers, eligible surveys, outages, inquiries): Retry, focus after Retry | BC Officer 1440 | **Baseline:** Retry present, focus to `BODY` (**Script**). **Final:** focus in the list region (**Spec** for inquiries, **Script** for four lists) |
| F07 | Focus after Escape on every Business Center and Outages dialog, plus Cancel and Save | BC Officer 1440 and 390 | **Baseline:** `BODY` in all 22 probes (**Script**, **MCP**). **Final:** the opener in all 22 (**Script**); **Spec** for four dialogs and Cancel; **MCP** at 390 |
| F08 | A saved row leaving its filtered list (resolved outage under Open, recorded survey) | BC Officer 1440 and 390 | **Baseline:** `BODY`. **Final:** the Outage status and Survey type filters (**Spec** with an 800 ms delayed list read, **Script**) |
| F09 | BC Record recovery: focus on close; failed locations read | BC Officer 1440 and 390 | **Baseline:** `BODY` (**MCP**); the locations failure already showed Retry with submit disabled (**MCP**, not a defect). **Final:** **Spec**, **MCP** |
| F10 | JO sheet opened from a log's job-order link: focus on close | BC Officer 1440 | Returns to the link on the baseline (**MCP**). Unchanged, 4C. |
| F11 | Reflow on all 7 routes; longest dialogs at 320 | Admin 320, 360, 390; BC Officer 320 | Page overflow 0 before and after (**Script**). Dialogs: 38 and 8 px sideways scroll before (**MCP**), 0 after (**Spec**). |
| F12 | Matched screenshots and axe on all 7 routes and the outage dialog | Admin 1440 Light and Dark, 390 Light | Identical before and after on the matched fixture (**Script**, **Axe**). See the report, §6. |
| F13 | Existing Business Center behavior: FOR_JO forcing and action filtering, stale callback 409, ADS/PDS call-outs, survey eligibility and nine ratings, CX and both inquiry types, outage resolution, Dispatch and Viewer read-only paths, BC and Warehouse recoveries and role denials | BC Officer, Dispatch, Viewer, Admin, Inventory per their specs | `business-center`, `business-center-recoveries`, `recoveries`, `foundation-recovery` |
| F14 | Shared consumers: Collections payments, reconciliation and IBAS; Reporting activation targets; Warehouse recoveries; component compliance | Per their specs | `collections`, `reporting`, `warehouse-ux`, `recoveries`, `component-compliance` |
| F15 | Tenant and role scope | API E2E | 237 passed. No permission, query or API change. |

**Not covered.**
- Screen readers, real touch devices, Firefox and Safari, and tablet widths.
- A branded tenant on these screens. Branding is unchanged and covered by `tenant-logo` and `theme` in the hosted suite.
- A Super Administrator with a selected tenant on the new error states. `useLogOptions` sends the selected tenant as before.
