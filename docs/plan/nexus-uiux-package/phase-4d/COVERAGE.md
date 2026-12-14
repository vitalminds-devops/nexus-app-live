# Phase 04D coverage ledger

This ledger covers UX-05 (blocked), UX-07, UX-09–11 and the field 44 px rule for Today, Tools, the job sheet and the SAR, with gap G17. All results are Chromium only:
- **Spec:** an automated Playwright spec.
- **Script:** `explore.mjs` (before) or `explore-after.mjs` (after), with screenshots inspected.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic seed. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| T01 | Declare tools: three submits give one POST and one declaration; focus returns to Declare tools | Technician 390 | **Baseline:** 3 POSTs and 3 cards (**Script**). **Final:** **Spec** (API read-back) and a mutation run |
| T02 | Declare dialog with a failed tools read: Alert, Retry, no "Every tool…" | Technician 390, Light | **Spec**, **Script** and **Axe** (zero) |
| T03 | Field target sizes on Tools and the dialog | Technician 390 | **Spec** and **Script** (44 px). The dialog Close is 28 px (primitive, §9). |
| T04 | Declaration files read failure and Retry | Technician 390 | **Spec** and **Script** |
| T05 | Withdraw: confirmation, Cancel, confirm, focus, read-back | Technician 390, Light | **Spec**, **Script** and **Axe** (zero). `technician.spec` updated. |
| T06 | Job sheet full width on phones; the desktop width unchanged | Technician 390; Dispatch 1440 | **Spec** and **Script** |
| T07 | SAR read failure and Retry | Technician 390, Light | **Spec**, **Script** and **Axe** (zero) |
| T08 | SAR form focus on open, on Cancel and after a save | Technician 390 | **Baseline:** sheet container (**Script**). **Final:** **Spec**, **Script** and **MCP** |
| T09 | Signature canvas: focusable, described, keys draw nothing, no submit | Technician 390 | **Spec** and **MCP**. UX-05 keyboard signing is BLOCKED. |
| T10 | SAR control sizes, Native Select and the material Combobox | Technician 390 and 320, Light and Dark | **Spec**, **Script** and **Axe** (zero) |
| T11 | Material catalog failure, Retry, pick and Change | Technician 390 | **Spec** |
| T12 | SAR: three submits give one PUT; a changed choice clears both signatures | Technician 390 | **Baseline:** 3 PUTs, 200/409/409 (**Script**). **Final:** **Spec** and a mutation run |
| T13 | Signed submit, correction with fresh signatures, private PDF, staff read-only, Encode materials prefill | Technician 375; Dispatch 1440 | `sar.spec` |
| T14 | Field photos (upload only), no staff actions, Today ordering | Technician 375 | `technician.spec` |
| T15 | Staff tool declarations, evidence download, Viewer denied | Inventory, Viewer | `tool-declarations.spec` |
| T16 | Shared consumers: phone warehouse, job-order records, job orders and dispatch, Business Center, usage | Per their specs | 73 passed on `070d263` |
| T17 | Staff SAR review | Dispatch 1440, Light and Dark | **Script** and **Axe** (zero). Download PDF is 44 px tall. |
| T18 | Unassigned crew and foreign tenant SAR denial | API | API E2E, 237 passed |

**Not covered.**
- Screen readers, real touch devices, Firefox and Safari, and tablet widths.
- A browser replay of the unassigned crew (API E2E only).
- A branded tenant on these screens. Branding is unchanged and covered by `tenant-logo` and `theme` in the hosted suite.
- Matched before axe scans for states other than the Phase 0 SAR sample.
