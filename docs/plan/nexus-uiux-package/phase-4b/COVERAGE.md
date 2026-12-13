# Phase 04B coverage ledger

This ledger covers UX-01, UX-07 and UX-09–11 for Customers and Pipeline, with gaps G08, G11, G18 and G24. All results are Chromium only:
- **Spec:** an automated Playwright spec.
- **Script:** `explore.mjs`, with screenshots and measurements inspected by the agent.
- **MCP:** interactive Playwright MCP.
- **Axe:** axe-core 4.14.1.

Before and after use the same synthetic fixture. See the [verification report](VERIFICATION-REPORT.md).

| Case | Scope | Roles and viewports | Evidence and result |
| --- | --- | --- | --- |
| P01 | Queue row opens the job order by keyboard. Escape returns focus to the row. | Admin 1440 and 390, Viewer 1440 | **Baseline:** **MCP** and **Script**, no Open control. **Final:** **Spec** and **Script**. The pointer path also returns focus to the row button. |
| P02 | "View job order" and Close deal from a lead's menu. Focus after closing. | Admin 1440 | **Baseline:** `BODY` at about 300 ms (**Script**) and 800 ms (**MCP**). The `b82b593` candidate was still `BODY` at 3 s. **Final:** **Spec** passes, and **Script** sees the trigger at 300 ms and 3 s. On the baseline the spec is timing-dependent (it failed once and passed once). |
| P03 | Focus after a successful close deal, and after a move takes the row out of its queue | Admin 1440 | **Spec**: the Lead status filter, and the next queue row. |
| P04 | Read failure and Retry on Leads and a queue. Empty only on success. Focus after Retry. | Admin 1440 Light and Dark | **Spec**, **Script** and screenshots. **Axe**: `region` only (shell, pre-existing). |
| P05 | Customer detail Job orders tab: read failure, Retry, focus | Admin 1440 | **Spec** and **Script** |
| P06 | Close deal with a failed KYC read: no false "missing", submit disabled, Retry | Admin 1440 | **Spec** and **Script** |
| P07 | Close deal address errors at their fields, first empty level only, focus | Admin 390 | **Spec**, **Script** and **Axe** (zero violations). `sales.spec` checks the Province description. |
| P08 | Close deal lost response, then retry and 409. Lists refresh. One job order read back through the API. | Admin 1440 | **Spec** and **Script** |
| P09 | Close deal repeated submits: Cancel disabled, Escape blocked, one POST | Admin 1440 | **Spec** (three `requestSubmit` calls without a render between them) |
| P10 | KYC removal: confirmation, Cancel with focus, API refusal shown, removal read back, focus to Upload | Admin 1440 | **Spec**, **Script** and **Axe** (zero violations on the confirmation) |
| P11 | Customers list keyboard, focus, overlap, Retry and Empty (Phase 02 regressions) | Admin 320, 360 and 390, Viewer 1440 | `component-compliance` passed in every run |
| P12 | KYC-gated lead through all queues to activation, quick-add recovery, distinct submission, platform-admin references, external attribution | Sales Agent, Sales Support, BC Officer, Admin, Super Admin | `sales.spec` (6) passed |
| P13 | Sales Agent own scope | Sales Agent 1440 | **Script**: only the agent's three leads are visible |
| P14 | Keyset paging and the `?tab=` URL | Admin 1440 | **Script** (Next shows page 2). `sales.spec` covers the queue tab URL and counts. |
| P15 | Visual matrix: Leads and the three queues | 1440 and 390 in Light and Dark, 320 Light | **Script** screenshots. Overflow was 0 at every width. |
| P16 | Shared consumers: `/job-orders`, New job order, job order records and materials, Dispatch | Per their specs | `new-job-order`, `job-order-records`, `job-order-materials`, `dispatch`, plus the full browser suite |
| P17 | Role landing and denied routes | All nine roles | `roles` and the full suite |
| P18 | Interaction timings (G24) | Admin, same host | **Script**, single samples, no regression (see report §6) |

**Not covered.**
- Screen readers, real devices, Firefox and Safari, browser zoom beyond 320 CSS px reflow, and tablet widths for Pipeline.
- A branded tenant in Pipeline. Tenant branding is unchanged by this slice and is covered by the existing `tenant-logo` and `theme` specs in the full suite.
- The KYC removal pending state ("Removing…") is not separately asserted.
