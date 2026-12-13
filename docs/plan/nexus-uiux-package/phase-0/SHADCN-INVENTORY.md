# Phase 0 shadcn inventory and compatibility

**Nexus baseline** `3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4`. `apps/web/components.json` selects Radix Nova, neutral base, Lucide, CSS variables, default menu color and subtle menu accent. Its component aliases point to `@/components/ui`, `@/lib/utils`, `@/lib` and `@/hooks`. The web dependency graph contains Radix UI 1.8.1, shadcn CLI 4.23.0, Sonner 2.0.8, `cn`, CVA and Lucide. No competing UI kit was found in the frontend manifest. [Nexus preset](../../../../apps/web/components.json) · [Official sources](https://ui.shadcn.com/docs/official)

## Registry identity and comparison

For subsequent changes and exact generation commands, see the [Phase 01 foundation provenance](../phase-1/VERIFICATION-REPORT.md#registry-provenance).

- Retrieved all 21 official files from `https://ui.shadcn.com/r/styles/radix-nova/<name>.json` on 13 December. The table hashes the downloaded JSON bytes. The style URL can change. For comparison, extracted each TSX file, normalized line endings, known registry aliases and TypeScript printer formatting, and ignored comments. Remaining raw template differences include Lucide binding and preset marker resolution. No historical generated snapshot is committed in Nexus.
- Compared each official Radix base file at the pinned CLI tag `b6d0aca20e446dddc3065892afd99f6229a4b602` and stable candidate tag `4aa9d2c165383958b7a92813103bfeac5923fd0d`. Git blob IDs match for all 21. These are upstream release inputs, and preset transformation and registry dependencies are assessed separately. [4.23.0 upstream](https://github.com/shadcn-ui/ui/tree/b6d0aca20e446dddc3065892afd99f6229a4b602/apps/v4/registry/bases/radix/ui) · [4.24.1 upstream](https://github.com/shadcn-ui/ui/tree/4aa9d2c165383958b7a92813103bfeac5923fd0d/apps/v4/registry/bases/radix/ui)
- Previewed generation on a temporary fixture containing the Nexus manifest, aliases, TS config and CSS. Both CLIs resolved Button, Dialog, Sidebar and Sonner, proposing ten files and the same dependencies (`cn`, `sonner`, `next-themes`). A separate targeted `--view` for **each of the 21** installed families produced identical TSX between both CLI versions. Comparing those bodies to installed source after CRLF, printer and comment normalization yielded **18 matches and 3 substantive deltas** (Sidebar, Sonner and Switch). The hashes cover each extracted generated body joined with LF and without a trailing newline. The generation previews read the same live registry; the tag comparison provides independent historical inputs. [CLI reference](https://ui.shadcn.com/docs/cli)

| Primitive | Registry JSON SHA-256 | Registry dependencies | Installed vs generated | Generated TSX SHA-256 | Observation |
| --- | --- | --- | --- | --- | --- |
| alert | aaa6f7ee84101a00522e70c60518c18a8dd65770f9066ce56b0b8c77804409af | cn | Match | `f253568242c1c69b343f12474002fdbe229f603158171c59e21c491ab79f2e6e` | Matches the raw reference after mechanical normalization. |
| avatar | 488881fc960597b6ed7a3ae8d43107589465baffd18b0659fda0eee62883a666 | cn | Match | `036b8f39d9f42962a9eedd097103c90450d58a50ea55c693896c4cea4b5953a4` | Matches the raw reference after mechanical normalization. |
| badge | 4c7eae206938e55350a0d506c7b35b4c20bfe8b0f51ad2883fd75d6d4a956c27 | cn | Match | `59953420d01d23d172b4e32583426db153ff09226e2d460d53526b9f25282801` | Matches the raw reference after mechanical normalization. |
| button | c07a8feb7b7ed07ad5279023e45ce23ed7b5b94c7dba3de5c08f30a2aa037de3 | cn | Match | `08e5f87833c5db8436e89337ebde0f776bcdbf649d3de69fb89be6441ca2e366` | Matches the raw reference after mechanical normalization. |
| card | acf04c936ab6b613ed761067d8c2963508ba0f009f2accf2565aa5c3aeb4c06a | cn | Match | `8ad3a18d36bda0598dc0e9aa96ea22854944d5443ee4946f1d173815e115375f` | Raw preset heading marker becomes the generated heading utility. |
| checkbox | fe791df77078b10eac5363484b77a7e203be9fa9ff9741a5fced9b2546ae0426 | cn | Match | `822b3036f883e950fe76cf78ac2710cbbca4512e7012c03c346845b7710bd232` | Raw icon placeholder becomes Lucide CheckIcon. |
| dialog | 0cc5aed4d38ed5580c8636d1f406192cbc3c001fc4eb9fb6fab39ce2deaca6f6 | cn, button | Match | `77a618a32ecbd9320bd17920441726c0b9f5c10a94abb820326644b5b2b66113` | Raw icon and heading preset substitutions. |
| dropdown-menu | cf35c272d386e57dc55d91c7982694ae95bca64ef2b0f8dc46771809bb13fddd | cn | Match | `87408de0dcf226dd5dac9ca9535ed2f1ebd4bc5418f8f6fcdcb2884610a6307e` | The official preset resolves menu and RTL markers and Lucide icon placeholders. |
| input | 2a94c176dcab621485ad6f902ec9a8b928b1a380a13c196d467ae46923e49044 | cn | Match | `75418e030b2a54dd017ac0f4588db4bbdbabca7525e88bbc9d84cb3e18bcb905` | Matches the raw reference after mechanical normalization. |
| label | 043f0ce3b7d12e8fcbf4af6aa58bc341894f0a3862af7bc3861d78ef0283361f | cn | Match | `344bde38b8531615dbf8e14af3895517c24d8ef6ce56ddeda7e2e6fe4b5d0c00` | Matches the raw reference after mechanical normalization. |
| select | fabccf9d428ccea4769ac7933315ed4d5a5f34b931f83006d0b65d3ab0ff6d29 | cn | Match | `81ec673cb09a8f7586f6194eceeeb3701228be1c1582e65b094220ab9340f756` | The official preset resolves menu markers and Lucide icon placeholders. |
| separator | 1df209eff67aeefa35ff65002ddf9762044a4202ba217b82d447b2f8b8ffd4f2 | cn | Match | `b5b5460e5337c2d5f361c1512001615b2e5eacb38c7449a4418bb9ddb47c4bba` | Matches the raw reference after mechanical normalization. |
| sheet | 2bd0d9a16075ad5d9179b575d71ea1967ba73b1fb39400018b519dd9989607e2 | cn, button | Match | `9af6a0da7258746624346506c3ff98c9e300ceb10ef17ca079a1c8c5d5090814` | Raw close icon and heading substitutions. Preserve call-site sizing and semantics when replacing. |
| sidebar | dfb6a22c81dc4d34b974b368ceb5001c931ac9c077353f2da4ab2ba874e69bf8 | cn, button, separator, sheet, tooltip, input, use-mobile, skeleton | Delta | `a0ebdc2eecc0ac620d56b77b30bc059d5a1f3c77e614586e45a73dfc31b55851` | 4rem collapsed rail versus upstream 3rem. Git history documents the width edit; raw icon, hook alias and RTL markers also differ. |
| skeleton | f956c1b1a8425265e75f6d3439863bd9a515fceb04bbc2da0474d4b80fb23300 | cn | Match | `4c2af7fa9c645358a0fb188779deab6f0b981733b62befc25e18aaebea1350dc` | Matches the raw reference after mechanical normalization. |
| sonner | 1a2e2eeca1b8dc4bb1ce60d5f13e6ba10cac12b3aa633bca68c4e71ad06137d9 | sonner, next-themes | Delta | `2dd975ad2170ba2570b00e58713dcbda90f26a7fffdaceb1ef7255f450c2d2a6` | Light is hardcoded and useTheme is removed. Restore via approved theme foundation. |
| switch | fee13a8c9978c7af8a87e9a9d72d9e9c033fcd62818a121e8e0f124d72168f24 | cn | Delta | `afd5b6e6b9c2bcd42ee164a39ca18c342b2d7a2dfedd29da3065dc37021090e8` | Local fixed-size styling differs from current size variants and focus classes. Audit prior registry revision before attributing origin. |
| table | 99e6991f093e71db516a0cc88395d862b713d2b40d309d78de6e11d122232da7 | cn | Match | `749b0501e97591f8d7c9ef81366d636e4b47857a15a28e6cf3b87841232e74bf` | Matches the raw reference after mechanical normalization. |
| tabs | b91ac50256d7de55eaee4d443ea35dc19f5977f8d3a221b3fc087fa7278d1edc | cn | Match | `b977274550595594055d850a16775c75761765e1cd76b4827e101c2f432762df` | Matches the raw reference after mechanical normalization. |
| textarea | 940fc16b5a019922c5f3ccf64d765776bf96eb735eeb8685df7b8e1c29ab75ad | cn | Match | `82601c91ffc6c727d924162c78d7cb853114bcced4e2eb922a68ca12d4239c0f` | Matches the raw reference after mechanical normalization. |
| tooltip | c639f7ee0511b6d2a1d12e25624952e07209a0d1ddaca47c52bd1e1183efdb89 | cn | Match | `e94530dd6877132d5eda73f6fb0d217f345477232f140f2ca6e024d790177f6a` | Matches the raw reference after mechanical normalization. |

Common imports referenced by the emitted source include React, Radix UI, Lucide, CVA on applicable variants, and the project aliases. The registry dependency column lists the JSON declaration rather than guessing the complete npm graph. Existing `hooks/use-mobile.ts` is a companion for Sidebar and adds a desktop-detail breakpoint plus `useSyncExternalStore`; treat it as a separate, audited file when pinning Sidebar. [Nexus mobile hook](../../../../apps/web/src/hooks/use-mobile.ts)

### Compatibility and recommendation

Npm `latest` was **4.24.1**. Both CLI manifests declare Node ≥20.18.1 and the browser audit used Node 26.13.1. The candidate ran dry-run generation using the Nexus React 19.3.0, Next 16.4.6 and Tailwind 4.3.3 declaration set and the existing Radix Nova preset. The release manifests move `@shadcn/registry` from 0.2.1 to 0.3.1 and `ts-morph` from `^26.0.0` to `^28.0.0`. Both previews include `next-themes` for official Sonner. No runtime dependency or lockfile diff under the candidate was built and tested. Retain 4.23.0 pending a reviewed frozen install and end-to-end runtime test on the actual upgrade branch. Keep the current Radix preset and limit any dependency additions to the approved design. [Published shadcn package](https://www.npmjs.com/package/shadcn) · [Official releases](https://github.com/shadcn-ui/ui/releases)

For reproduction, download the 21 style JSON responses into a clean directory and compare SHA-256. Compare the corresponding `apps/v4/registry/bases/radix/ui/<name>.tsx` blob IDs at the two tagged SHAs. In an isolated fixture with Nexus's existing `components.json`, run each CLI with `add <name> --view src/components/ui/<name>.tsx`. Capture the generated body and compare using only line endings, printer formatting, comments and known import/preset normalization. Track the approved immutable output and repro commands in a later phase. Never use a live network check in CI to define expected drift.

## Composition review

| Source area | Current implementation and classification | Proposed policy or official pattern |
| --- | --- | --- |
| Auth and account | Login/password forms compose shadcn inputs and alerts. PasswordInput adds a raw, labeled visibility button and positions icons by hand. Field focus and inline recovery are appropriate composition concerns. | Input Group and Button, field labels/errors, accessible alerts. Keep password handling and registration/reset policy. |
| Shared forms and list filters | `customer-form.tsx` exports a feature-shared Field and styling strings for native selects. Native selects appear in address, Sales, Job orders, Dispatch, Warehouse, Business Center, Collections, Reporting, field and Settings files. Related raw radios and checkboxes coexist with official Checkbox. | Field, Native Select or Select, Radio Group and Checkbox as warranted. Keep native select mechanics where the official Native Select fits, including browser keyboard and form submission. |
| Search pickers | `customer-picker.tsx`, the Pipeline picker and `sar-materials-editor.tsx` implement typed queries with native result buttons. The first two are separate flows and the SAR picker owns stock references. | Official async Combobox composition where appropriate. Preserve query limits, role scope, result identity, empty/error states and committed search. |
| Page header, cards, tables and paging | Shared PageHeader is semantic layout. Table primitives support many feature compositions. CursorPager is two official buttons plus keyset state and can be retained as a composition until verified replacement. Some rows lack keyboard entry. Reporting uses semantic tables in cards. | Keep semantics, add supported row buttons and table-region overflow, and change the cursor presentation only where it improves workflow. Avoid unsupported totals or sortable headers. |
| Route links and tabs | Warehouse, Business Center and Collections Link bars navigate distinct URLs and use `aria-current`. Pipeline and Dispatch use Radix Tabs tied to query strings. Settings and Setup share tab primitives with different layouts. | Preserve navigation links for destinations. Standardize shadcn styling/composition and width constraints by page type. |
| Status, error, loading and confirmation | StatusBadge is a parallel span with centralized domain text but manually set styling. Recovery composes Button, Card and Link. Existing Skeleton and Alert coexist with inline messages and blank states. Tenants, users and warehouse mutations use different confirmation dialogs. | Use Badge and semantic tokens, appropriate Alert/Empty/Skeleton, and Alert Dialog for consequential confirmation. Business components retain their server-facing logic. |
| Shell and white label | Sidebar uses official primitives, a local rail width change and call-site overrides. `app-shell.tsx` sets tenant `--primary`, `tenant-logo.tsx` displays the private logo or Nexus fallback, tenant preview swatches set actual tenant data, and UI color validation is mirrored by the API. Dark palette CSS exists, with v1 light-only Toaster. | Theme tokens and provider plus supported Sidebar composition. Keep brand data and contrast validation. Review the platform acting-tenant treatment with the owner. |
| Hardcoded colors and utility overrides | Semantic status text still uses neutral `text-gray-700`, Dispatch board has `hover:bg-gray-50`, the tenant list defaults a swatch with `#111827`, the job order indicator uses `text-white`, and the SAR canvas uses white and `#161616`. Dense screens customize height, spacing and scroll. | Tokenize intentional UI palette roles and distinguish a signature/PDF substrate from general UI styling. Ordinary layout utilities are allowed. |
| Specialized platform and business controls | SAR uses a 600 × 200 canvas with pointer capture and PNG output. File inputs handle client file selection and private upload paths. Tenant branding uses a native color input. Serial entry, PSGC hierarchy, time/date fields, Excel and PDF compose business behaviors. | Keep required platform mechanics within their scope and use official controls around them. Verify focus, keyboard/pointer access and persistent output before any exception approval. |

## JSX call-site census

A TypeScript AST traversal covered the 86 non-primitive TSX files and found UI imports in use or the listed native controls in 73 files. It counts JSX openings, including exported family members in one package column. It excludes runtime repetition and behavior through composed children. The counts include 83 native Select openings, 18 raw Buttons, four radios, two checkboxes, five file inputs, one color input and one canvas. Semantic forms, anchors and navs are recorded for context.

| Path under `apps/web/src/` | shadcn UI family and occurrences | Native controls or semantic elements |
| --- | --- | --- |
| `app/(app)/business-center/cx/page.tsx` | `button` | `select` × 2 |
| `app/(app)/business-center/inquiries/page.tsx` | `button`, `input` | `select` |
| `app/(app)/business-center/layout.tsx` | — | `nav` |
| `app/(app)/business-center/outbound/page.tsx` | `button`, `input` | `select` |
| `app/(app)/business-center/page.tsx` | `button` × 3, `input` | `select` × 8 |
| `app/(app)/business-center/recoveries/page.tsx` | `button` | — |
| `app/(app)/business-center/surveys/page.tsx` | `button` | `select` × 2 |
| `app/(app)/collections/ibas/page.tsx` | `button`, `card`, `input` | `form` |
| `app/(app)/collections/layout.tsx` | — | `nav` |
| `app/(app)/collections/page.tsx` | `button` × 2, `input` × 2 | `select` × 4 |
| `app/(app)/collections/reconciliation/page.tsx` | `button` × 9, `card` × 4, `dialog`, `input` × 2, `skeleton`, `textarea` | `form` × 2 |
| `app/(app)/customers/page.tsx` | `avatar` × 4, `button` × 4, `card` × 2, `input`, `sheet` × 3, `skeleton`, `table` × 21, `tabs` × 8 | `button`, `select` |
| `app/(app)/dashboard/page.tsx` | `button`, `card` × 4, `tabs` × 6 | `form` |
| `app/(app)/dispatch/page.tsx` | `button`, `tabs` × 6 | — |
| `app/(app)/job-orders/page.tsx` | `button` × 2 | `select` × 3 |
| `app/(app)/outages/page.tsx` | `button` × 2, `input` | `select` × 2 |
| `app/(app)/reports/page.tsx` | `badge`, `button` × 2, `card` × 2 | `form`, `select` |
| `app/(app)/sales/page.tsx` | `alert` × 2, `button` × 9, `card`, `checkbox`, `dialog` × 12, `dropdown-menu` × 6, `input` × 8, `label`, `skeleton`, `table` × 25, `tabs` × 6, `textarea` | `button` × 3, `form` × 2, `input[radio]` × 2, `select` × 7 |
| `app/(app)/settings/page.tsx` | `tabs` × 12 | — |
| `app/(app)/tenants/page.tsx` | `alert` × 2, `button` × 6, `card`, `dialog` × 12, `dropdown-menu` × 7, `input` × 2, `skeleton`, `table` × 21 | `form` |
| `app/(app)/today/page.tsx` | `button` × 2, `card` × 2, `skeleton` × 2 | `a`, `button` |
| `app/(app)/tools/page.tsx` | `alert` × 2, `button` × 9, `card` × 2, `dialog` × 6, `input` × 2, `skeleton`, `textarea` | `form`, `input[file]`, `select` × 2 |
| `app/(app)/warehouse/deliveries/new/page.tsx` | `button` × 5, `card` × 2, `input` × 7, `textarea` | `form`, `select` × 2 |
| `app/(app)/warehouse/deliveries/page.tsx` | `button`, `card`, `skeleton`, `table` × 19 | `button`, `select` |
| `app/(app)/warehouse/layout.tsx` | `card` × 2 | `nav` |
| `app/(app)/warehouse/movements/page.tsx` | `button`, `card`, `skeleton`, `table` × 25 | — |
| `app/(app)/warehouse/page.tsx` | `button` × 6, `card` × 7, `input`, `sheet` × 3, `skeleton` × 4, `table` × 21 | `button`, `select` × 2 |
| `app/(app)/warehouse/recoveries/page.tsx` | `button`, `card`, `skeleton`, `table` × 23 | `select` |
| `app/(app)/warehouse/serials/page.tsx` | `card` × 2, `input`, `skeleton`, `table` × 32, `tabs` × 6 | `select` |
| `app/(app)/warehouse/setup/page.tsx` | `button` × 6, `card`, `dialog` × 5, `input`, `skeleton`, `table` × 15, `tabs` × 4 | `form`, `input[checkbox]` × 2, `select` |
| `app/(app)/warehouse/tool-declarations/page.tsx` | `button`, `card` × 2, `sheet` × 3, `skeleton`, `table` × 19 | `button`, `select` |
| `app/(app)/warehouse/transfers/new/page.tsx` | `button` × 5, `card` × 2, `checkbox`, `input` × 2, `skeleton` × 2, `textarea` | `form`, `select` × 4 |
| `app/(app)/warehouse/usage/page.tsx` | `button` × 2, `card` × 2, `checkbox`, `dialog` × 2, `input` × 3, `label`, `sheet` × 3, `skeleton`, `table` × 25 | `button` × 2 |
| `app/(auth)/change-password/page.tsx` | `alert` × 2, `button`, `label` × 3 | `form` |
| `app/(auth)/login/page.tsx` | `alert` × 2, `button`, `input`, `label` × 2 | `form` |
| `app/layout.tsx` | `sonner`, `tooltip` | — |
| `components/address-fields.tsx` | `input` | `select` |
| `components/app-recovery.tsx` | `button`, `card` × 2 | `a` |
| `components/app-shell.tsx` | `alert` × 3, `button`, `sidebar` × 3, `skeleton` × 3 | — |
| `components/app-sidebar.tsx` | `avatar` × 2, `dropdown-menu` × 13, `sidebar` × 18 | — |
| `components/business-center/common.tsx` | `alert` × 2, `button` × 2, `card`, `dialog` × 6, `input`, `skeleton`, `table` × 11, `textarea` | `form`, `select` |
| `components/change-dispatch-crew-dialog.tsx` | `alert` × 2, `button` × 2, `dialog` × 6 | `form`, `select` |
| `components/collections/scope.tsx` | `input` | — |
| `components/crews-panel.tsx` | `alert` × 2, `button` × 4, `card`, `checkbox` × 2, `dialog` × 6, `dropdown-menu` × 5, `input` × 2, `label` × 2, `skeleton` × 2, `table` × 19 | `form`, `select` × 2 |
| `components/cursor-pager.tsx` | `button` × 2 | — |
| `components/customer-form.tsx` | `alert` × 2, `button` × 2, `dialog` × 6, `input` × 10, `label` | `form`, `select` × 2 |
| `components/customer-picker.tsx` | `button`, `input` | `button` |
| `components/dispatch-board.tsx` | `button` × 8, `card` × 2, `dialog` × 6, `input` × 2, `skeleton` | `button`, `form` |
| `components/job-order-materials.tsx` | `alert` × 2, `button` × 10, `dialog` × 8, `input` × 4, `skeleton` × 4, `textarea` | `form`, `select` × 3 |
| `components/job-order-queue.tsx` | `button` × 2, `card`, `dropdown-menu` × 11, `skeleton`, `table` × 21 | — |
| `components/job-order-records.tsx` | `button` × 15, `dialog` × 18, `input` × 6, `skeleton` × 2, `textarea` × 3 | `form` × 3, `input[file]`, `select` × 3 |
| `components/job-order-sar.tsx` | `button` × 4, `input`, `textarea` | `form`, `select` |
| `components/job-order-sheet.tsx` | `sheet` × 5, `skeleton` × 2, `tabs` × 14 | — |
| `components/kyc-files.tsx` | `button` × 3 | `input[file]` |
| `components/new-job-order.tsx` | `alert` × 2, `button` × 2, `checkbox`, `dialog` × 6, `input` × 3, `label`, `textarea` | `form`, `input[radio]` × 2, `select` × 4 |
| `components/password-input.tsx` | `input` | `button` |
| `components/recoveries/record-recovery-dialog.tsx` | `button` × 4, `dialog` × 6, `input` × 4, `textarea` | `form`, `select` × 2 |
| `components/reference-data-panel.tsx` | `button` × 6, `card` × 3, `checkbox` × 4, `dialog` × 6, `input`, `skeleton`, `table` × 15 | `button`, `form`, `nav`, `select` × 2 |
| `components/reporting/activation-targets.tsx` | `button` × 3, `input` × 3 | `form`, `select` × 2 |
| `components/reporting/common.tsx` | `card` × 4, `input` × 2, `table` × 9 | — |
| `components/role-restrictions-panel.tsx` | `card` × 4, `skeleton`, `switch` | `button`, `nav` |
| `components/sar-materials-editor.tsx` | `button` × 3, `input` × 7 | `button`, `select` |
| `components/sar-signature-pad.tsx` | `button` | `canvas` |
| `components/tenant-form.tsx` | `checkbox`, `input` × 6, `label`, `skeleton` | `button` × 2, `input[color]`, `select` |
| `components/tenant-settings-panel.tsx` | `alert` × 2, `button` × 3, `card` × 6, `skeleton` | `form`, `input[file]` |
| `components/tool-declaration.tsx` | `button`, `skeleton` | — |
| `components/transition-dialog.tsx` | `alert` × 4, `button` × 2, `checkbox`, `dialog` × 6, `input` × 7, `label`, `textarea` × 3 | `form`, `select` × 4 |
| `components/users-panel.tsx` | `alert` × 2, `button` × 6, `card` × 2, `dialog` × 12, `dropdown-menu` × 7, `input` × 7, `skeleton`, `table` × 19 | `form`, `select` × 2 |
| `components/warehouse/adjust-dialog.tsx` | `button` × 2, `dialog` × 6, `input`, `textarea` | `form`, `select` × 2 |
| `components/warehouse/delivery-sheet.tsx` | `button` × 5, `sheet` × 5, `skeleton` × 2, `table` × 11 | `input[file]` |
| `components/warehouse/list-parts.tsx` | `button`, `card` × 2 | `select` × 2 |
| `components/warehouse/serial-entry.tsx` | `button` × 7, `checkbox`, `input`, `label`, `textarea` | — |
| `components/warehouse/undo-usage.tsx` | `button` × 2, `dialog` × 3, `label`, `textarea` | `form` |
