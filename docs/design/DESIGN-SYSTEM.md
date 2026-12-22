# Nexus design system

The visual language of `apps/web`. Source: the four mockups in [`docs/ui-mockup/`](../ui-mockup/) (login, dashboard, customers, inventory) and the platform logos in [`docs/logo/`](../logo/). How screens map to Nexus modules is in [`docs/plan/WEB-UI.md`](../plan/WEB-UI.md).

**The mockups set the style, not the content.** They show a placeholder brand ("Mate"), US dollars and an e-commerce catalogue (orders, products, suppliers). Nexus keeps the layout, components and tone, and replaces the content with its own modules, currency and data (§ 9).

Build on shadcn/ui + Tailwind v4 (`CLAUDE.md § Stack`). Every token below is a CSS variable in `apps/web/src/app/globals.css`, using shadcn's variable names so its components pick them up unchanged.

## 1. Principles

1. **Quiet chrome, prominent data.** Use neutral themed surfaces and borders, a dark sidebar and restrained color for status and charts.
2. **Dense, but readable.** These are all-day work screens: 14 px body text, compact table rows, nothing decorative.
3. **Status is never colour alone.** Every status badge has text, and success/failure badges also carry an icon or dot (the mockups' "✓ Paid", "• Active").
4. **White label.** The tenant's logo and colour come from tenant data (`tenants.logo_file_id`, `tenants.primary_color`), never from code (`CLAUDE.md § Rules`). The Nexus logo is the platform default.
5. **The server decides.** The UI hides what a role can't do, using the same permission matrix the API uses (`packages/shared`, CRM D23). It never relies on hiding alone.

## 2. Colour

The light palette follows the mockups. `apps/web/src/app/globals.css` defines the semantic tokens for both themes. Use the foreground for its paired surface so components such as menus and dialogs inherit readable colors.

### 2.1 Neutral and surface tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--background` | `#FFFFFF` | `#141922` | Main content |
| `--canvas` | `#F9FAFB` | `#10141C` | Page background and auth brand panel |
| `--foreground` | `#111827` | `#F3F4F6` | Body text, headings, numbers |
| `--card` / `--popover` | `#FFFFFF` | `#1B222D` / `#222B38` | Cards and overlays with their own foreground tokens |
| `--muted-foreground` | `#596273` | `#BBC5D2` | Descriptions, secondary lines and table headers |
| `--border` / `--input` | `#E5E7EB` / `#7C8695` | `#384453` / `#7B8899` | Decorative dividers and identifiable input boundaries |
| `--muted` | `#F3F4F6` | `#26303D` | Neutral badges, avatar fallback, hover rows |
| `--accent` | `#F9FAFB` | `#313D4B` | Selected rows and interactive menu items |
| `--primary` | `#111827` | `#E5E7EB` | Primary buttons and controls |
| `--primary-foreground` | `#FFFFFF` | `#111827` | Text on platform primary |
| `--ring` | `#111827` | `#D1D5DB` | Focus indicator with opacity set by supported variants |

### 2.2 Sidebar

| Token | Value | Notes |
|---|---|---|
| `--sidebar` | `#0B1220` | Near-black navy. Full height. |
| `--sidebar-foreground` | `#D1D5DB` | Nav labels |
| `--sidebar-muted-foreground` | `#9CA3AF` | Group labels, tenant label and credit |
| `--sidebar-accent` | `#1F2937` | Active item background (rounded 8 px) |
| `--sidebar-accent-foreground` | `#FFFFFF` | Active item label and icon |
| `--sidebar-border` | `#1F2937` | Divider between nav groups; search field border |

### 2.3 Semantic (status) colours

Use semantic text and soft background pairs for badges, deltas and alerts. For data graphics use `--chart-1` through `--chart-5` for success, negative, other, information and warning. Label the values or series so color is supplementary.

| Role | Text / stroke | Soft background | Mockup examples |
|---|---|---|---|
| `success` | `#166534` / `#86EFAC` | `#DCFCE7` / `#153724` | Paid and Active |
| `warning` | `#92400E` / `#FCD34D` | `#FEF3C7` / `#422C13` | Warning and pending |
| `destructive` with `danger-soft` | `#B91C1C` / `#FCA5A5` | `#FEE2E2` / `#481F28` | Invalid, Blocked and Out of stock |
| `info` | `#1D4ED8` / `#93C5FD` | `#DBEAFE` / `#193554` | In-progress job-order states |
| `muted-foreground` with `muted` | `#596273` / `#BBC5D2` | `#F3F4F6` / `#26303D` | Neutral labels |

Each pair lists light before dark. Chart palettes are shared across tenants.

### 2.4 Tenant brand colour

The signed-in tenant shell applies the saved `tenants.primary_color` as the primary fill with white foreground in both themes. The settings form and API retain the 4.5:1 white contrast rule. Branded primary buttons use an opaque, darker fill on hover so white text stays readable over light and dark surfaces. The sidebar stays dark. Uploaded logos retain their artwork on a stable light surface. Super Administrators keep platform palettes and the Nexus logo when selecting a tenant. The tenant selector identifies scope separately from branding.

### 2.5 Dark mode

The auth and staff shell theme menus offer Light, Dark and System. System is the default and follows OS changes live. The browser stores the preference as `nexus-theme` across reloads, sign-in, sign-out and tenant selection. Use the documented shadcn Next.js provider and Radix Nova Button and Dropdown Menu composition. The provider applies the theme class before hydration. Keep the theme and its preference outside session policy and tenant data.

Use inherited semantic tokens for surfaces, text, focus, inputs, statuses, charts and overlays. Reserve tenant primary for fill and pair it with its matching foreground. The approved tenant hex guarantees white text contrast. For standalone text and icons on a surface, use the surface's foreground or an approved semantic text token. Keep uploaded logos and print/signature substrates on the surface they were designed for.

Keep generated primitives on the official Radix Nova registry. Use supported props, variants and feature compositions for adaptation. Only mechanically normalize aliases, line endings and formatting. Document the source, dependency delta and generated content hash before changing a primitive. Check both themes, keyboard focus and real consumer states when applying a token or changing a composition. [Registry provenance](../plan/nexus-uiux-package/phase-0/SHADCN-INVENTORY.md) · [shadcn Next.js theme guide](https://ui.shadcn.com/docs/dark-mode/next)

## 3. Typography

Font: **Geist** (already loaded in `apps/web/src/app/layout.tsx`), Geist Mono for codes when needed. Numbers in tables and KPIs use `tabular-nums` so columns line up.

| Style | Size / line height | Weight | Used for |
|---|---|---|---|
| Page title | 30 px / 36 px | 700 | "Dashboard", "Customers" |
| Page description | 15 px / 22 px | 400, muted | Line under the page title |
| Login heading | 36 px / 40 px | 700 | "Sign in to your account" |
| Section title | 18 px / 28 px | 600 | Card titles: "Revenue Overview", "Recent Orders" |
| Panel label | 13 px / 18 px, uppercase, 0.04em tracking | 600, muted | "STOCK OVERVIEW", "STOCK ALERTS" |
| KPI value | 28 px / 32 px | 600 | "242", "$2,246.75" |
| Body / table cell | 14 px / 20 px | 400 | Default |
| Table header | 13 px / 18 px | 500, muted | Column names |
| Secondary line | 12–13 px / 16 px | 400, muted | Customer ID under name, "vs. previous 30 days", timestamps |

## 4. Spacing, shape, elevation

- **Grid:** 4 px base. Page padding 32 px (24 px under 1280 px wide). Gap between cards 16–24 px.
- **Card:** white, 1 px `--border`, radius 12 px (`rounded-xl`), padding 20–24 px, shadow `shadow-xs` at most.
- **Controls:** height 40 px (36 px in dense toolbars), radius 8 px (`rounded-lg`). The login inputs and button are 48 px tall.
- **Badges:** radius 6 px for status, full pill for filter chips and "category" pills. Height 22–24 px, 12 px text.
- **Table rows:** 56–64 px with a two-line cell (name and ID), 48 px single line. 1 px bottom border only, no vertical lines.
- **Icons:** [lucide](https://lucide.dev) (shadcn's default set), outline, 16 px in buttons and inputs, 20 px in nav and KPI cards.

## 5. Layout

### 5.1 App shell (dashboard, customers, inventory mockups)

```
┌────────────┬──────────────────────────────────────────────┬──────────────┐
│ Logo    ⇤  │ Page title                  [actions] 🔔 (OW) │              │
│ [Search ⌘K]│ Description                                  │  Detail /    │
│            │                                              │  side panel  │
│ ▣ Module   │  KPI cards                                   │  (optional,  │
│ ▣ Module   │  Toolbar: search · filter chips              │   360 px)    │
│ ▣ Module   │  Table / content                             │              │
│ ────────   │  Pagination                                  │              │
│ ▣ Settings │                                              │              │
│ (avatar)   │                                              │              │
│ Name, Role │                                              │              │
└────────────┴──────────────────────────────────────────────┴──────────────┘
   256 px                     fluid, canvas background
```

- **Sidebar** (256 px at the default root font size, collapsible to a 64 px icon rail with the sidebar button): logo, global search, primary modules, a divider, then Settings. At the bottom, the signed-in user's name, role and a menu (change password, sign out). Nav items are filtered by role (`docs/plan/WEB-UI.md § 3`).
- **Search shortcut:** `⌘K` / `Ctrl+K`. The mockups show `⌘F`, which would replace the browser's find-in-page.
- **Header row:** page title and description on the left. On the right, either the page's actions (Import, Export, New …) or the page's controls (date range).
- **Side panel** (customers, inventory mockups): 360 px, separated by a border, for the selected row's details or for summary widgets. It scrolls on its own.
- **Below 1024 CSS px:** staff navigation uses a slide-over Sheet with Open menu and Close navigation controls. Escape dismisses the drawer and focus returns to Open menu. When a user requests reduced motion, the drawer opens and closes without sliding. At 1024 CSS px and above the collapsible Sidebar remains available. Detail regions can become sheets, and wide tables scroll inside their own region. The content canvas fits the viewport.
- **Tenant context:** Super Administrators retain Nexus branding. The selector identifies the selected tenant, with its name visible in compact and collapsed shell chrome. Modules that support tenant selection use the existing scoped requests. Other routes retain their platform-wide views. Tenant staff display their authenticated organization logo and approved primary color.

### 5.2 Auth layout (login mockup)

Two columns: the form on the left (white, max-width 584 px, vertically centred), a brand panel on the right (canvas grey) with a product illustration, a headline and three feature points. Below 1024 px the brand panel is hidden.

### 5.3 Technician layout

Technicians work on phones in the field. Their screens (today's job orders, job detail, tool declarations) use a single column, a bottom action bar, and 44 px minimum touch targets. They keep the same tokens and components. The compact navigation offers the technician’s Today and Tools destinations.

- **Touch targets.** Every field action and field control is 44 px tall:
  - buttons, selects and inputs on Today, Tools, the job sheet's SAR form and their dialogs;
  - set at the call site with `h-11` (`[&>select]:min-h-11` on Native Select, `[&_input]:h-11` on Combobox). `components/ui` stays as generated.
- **Job sheet.** It is the full width of a phone.
- **Signature pad.** A specialized canvas, kept for handwritten engineer and customer signatures ([owner decision 01](../plan/nexus-uiux-package/phase-0/OWNER-DECISIONS.md)):
  - It takes keyboard focus and tells the user to sign with a finger, stylus or mouse.
  - There is no keyboard signing until the business approves an accessible method.
  - The white substrate and dark stroke are part of the signed PNG, so they don't follow the theme.

## 6. Components

Use official shadcn/ui primitives and compose them around Nexus workflows. Names in `code` identify the shadcn components. The [Radix Nova provenance manifest](../../apps/web/components.provenance.json) records the generated Phase 02 sources.

| Component | Built from | Spec (from the mockups) |
|---|---|---|
| **Button** | `button` | Variants: `default` (primary, dark), `outline` (white, gray border), `ghost` (nav, icon buttons), `destructive`. A leading icon is common (↓ Import, ↑ Export, + New Customer). Login submit: full width, 48 px, trailing →. |
| **Input** | `input`, `input-group` | Use Input Group for input addons and the password visibility control. Preserve the input label, value, autocomplete and submission behavior. |
| **Form fields** | `field`, `native-select`, `radio-group`, `checkbox` | Preserve labels, names, empty options and disabled values. Use native selects where forms rely on their browser affordances. |
| **Customer lookup** | `combobox` | Use asynchronous server results with an inline list in dialogs and sheets. Keep the search text distinct from the committed customer and announce pending, empty and failed reads. |
| **Checkbox** | `checkbox` | 16 px, filled dark when checked. Table header checkbox shows "indeterminate" when some rows are selected. |
| **Filter chip** | `popover` + `command` | Pill-shaped outline button with label and ▾ ("Status ▾", "Category ▾", "All filters ▾"). When a value is applied, the chip shows it ("Status: Active ×"). |
| **Search field** | `input` | Wide (≈ 480 px) toolbar search with placeholder naming the searchable fields ("Search customers by name, account no. …"). Debounced 300 ms; searches on the server. |
| **Segmented control** | `toggle-group` | Two or three options; the selected one dark-filled (Revenue / Orders). Until `toggle-group` is installed, compose official Buttons with `aria-pressed` in a labelled group (Pipeline's Show filter). |
| **Tabs** | `tabs` | Underline style in side panels (Overview, Orders, Notes, Activity). |
| **Badge** | `badge` | Use the colors in § 2.3 for status tones and the secondary variant for neutral statuses. Keep explicit text labels in both themes. |
| **Avatar** | `avatar` | 32 px circle, initials fallback on gray-100. Nexus stores no profile photos: initials are the default, not a fallback. |
| **KPI card** | `card` | Icon (20 px) + label on the first line, value (28 px) below, then a delta line: ↑/↓ arrow and % in success/danger colour, followed by the comparison in muted text. Optional sparkline on the right (no axes). |
| **Data table** | `table` + TanStack Table | Checkbox column, sortable headers (chevron), primary cell = bold name + muted ID on the second line, numbers right-aligned, status badge column, row action menu `⋯` at the end. Every Dropdown Menu is `modal={false}`, the WAI-ARIA menu button pattern: the page stays exposed to assistive technology (a modal menu hid `main` and failed axe `aria-hidden-focus`), and Radix still keeps Tab in the menu and returns focus on Escape. The exceptions are the platform tenant switcher and the Tenants row menu, which switch tenant and stay modal: as non-modal, switching tenant on Reports hung the page. The theme menu also stays modal: as non-modal, reopening it right after a theme switch dismissed it within milliseconds in CI (post-merge run 50841818204). A menu item that replaces itself (Retry) then focuses the first enabled item, or the menu, because a non-modal menu has no focus trap to catch it. Use semantic hover and selected surfaces. Include a named keyboard action when a row opens details. A row that opens a side panel or sheet gets focus back when it closes (`useRowOpener`, `src/lib/focus.ts`). Wide read-only tables use a named, keyboard-focusable scroll region while the table overflows. The table keeps its native headers and fitting tables add no tab stop. |
| **Pagination** | `button` in a labeled navigation region | Keyset lists show Previous, Next and the current page. The server cursor and filter state determine navigation. See [web UI paging](../plan/WEB-UI.md#5-lists-and-paging). |
| **Bulk action bar** | custom | Floating dark bar at the bottom centre while rows are selected: × close, "2 selected", then actions (Adjust stock, Edit, Delete). Only for actions the API supports in bulk. |
| **Detail panel** | `sheet` on small screens | Header: avatar, name, ID, status badge and distinct actions. On opening, move focus into the details and return it to the opener on dismissal. A dialog or sheet opened without its Trigger uses `useReturnFocus` (`src/lib/focus.ts`), with a nearby fallback for an opener that has left the page; one opened from a dropdown item runs after the menu has returned focus to its trigger (`useAfterMenuCloses`). Contact lines with icons. A row of three stats. Tabs. Key/value list (label left muted, value right). A "Recent …" list with "View all →". |
| **Donut chart** | Recharts via shadcn `chart` | Thick ring, total in the centre (value + label), legend below with colour square, label, percentage and count. |
| **Area chart** | Recharts via shadcn `chart` | Single green line with a soft fill, horizontal grid lines only, y-axis labels on the left, tooltip card with date and value, end point marked. |
| **Activity list** | custom | Icon in a gray-100 circle, title (bold), secondary line (muted), relative time on the right ("2 min ago"). |
| **Alert list** | custom | Item thumbnail or icon, name, red soft badge on the right ("5 left"). |
| **Empty state** | `empty` | Describe a successful empty result. Offer a relevant action when available. |
| **Read failure** | `alert`, `button` | Announce the error and let the user retry the same read without losing filters. Replace only the list: sheets and dialogs opened from it stay open. Before Retry disappears, move focus to a stable control or region. Never derive "missing" or "empty" from a failed read. A form whose choices come from a failed or pending read (crew members, a dispatch leader) shows the error with Retry and keeps submit disabled, so it cannot save an empty choice. A failed menu read shows the message and a Retry item. A failed Warehouse reference read (materials, locations, units, categories) is announced once above the page and inside any open dialog that picks from it, never as empty pickers. A failed Business center or payment option read (channels, concerns, actions, CX categories, payment types and banks) shows the error with Retry inside the dialog. A page-level Retry (`LoadError`) takes a `focusAfter` target: the filter or field that chose the data, the tab panel, or the list region. |
| **Loading** | `skeleton` | Skeleton rows and cards in the layout's shape; no spinners on whole pages. |
| **Form submit** | `button`, `dialog` | One request per submit or action button (including uploads, sign-offs and report requests): guard with a ref set before the mutation and cleared when it settles, so a refused save can be corrected and resubmitted. Toast the result at once and close after the lists that show the saved record have refreshed, unless the user already dismissed the dialog, and return focus to the opener or, if its row left a filtered list, to that filter (`LogForm`, `LogDialog`). |
| **Toast** | `sonner` | Result of a save or a transition; errors show the API's message. |
| **Confirm dialog** | `alert-dialog` | Every destructive or irreversible action (cancel a job order, delete a payment, approve a collection day, remove a collection-day evidence file or a KYC file, a job order attachment or a delivery document, withdraw a tool declaration, reset a user's password, deactivate a user or a tenant, remove the tenant logo). Reactivating stays a single action. |

## 7. Status vocabulary → badge

Labels live once in `packages/shared` next to the enums (CRM D24, status vocabulary drift); the UI never hard-codes them per screen. Colours:

| Domain | `success` | `info` | `warning` | `danger` | `neutral` |
|---|---|---|---|---|---|
| Job order status (0002) | `FOC_INSTALLED`, `ACTIVATED`, `RESOLVED` | `FOR_VERIFICATION`, `FOR_VALIDATION`, `FOR_CONFIRMATION`, `FOR_DISPATCH`, `DISPATCHED` | `PENDING`, `RESCHEDULED`, any hold reason | `CANCELLED`, `BLACKLISTED`, `OVERSPAN`, `FULL_NAP` | |
| Customer status | `ACTIVE` | | `ADS`, `PDS` | `TERMINATED` | `PROSPECT` |
| Serial status | `GOOD` | | `PULLED_OUT` | `DEFECTIVE` | `INSTALLED`, `TERMINATED` |
| Stock level | in stock | | low (threshold is tenant data, not yet modelled) | 0 | |
| Collection day | approved | verified | saved, not verified | | no entry |
| Communication log | `RESOLVED` | `FOR_JO` (shows the JO's own status next to it) | `CALLBACK`, `FOR_REQUEST` | | |
| Outage | resolved | | | open | |

## 8. Formatting

| Value | Format | Notes |
|---|---|---|
| Money | `₱1,234.50` | `Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })`. The API returns money as decimal **strings**; format them for display, never do arithmetic on them as floats. |
| Count | `24,680` | Grouped. |
| Percent | `+12.8 %` | One decimal place, explicit sign on deltas. |
| Date | `Jun 19, 2026` | In the **tenant's** timezone (`tenants.timezone`), not the browser's. |
| Date-time | `Jun 19, 2026, 2:30 PM` | Same. |
| Relative | `2 min ago`, `1 hr ago` | Activity lists only; full date-time on hover. |
| Business numbers | `ACT-20261122-0001` | As issued: type prefix, day, sequence (0009). |
| People | `Olivia Williams` + initials avatar | |

## 9. What changes from the mockups

| In the mockup | In Nexus | Why |
|---|---|---|
| "Mate" logo | Tenant logo; Nexus logo before login and when the tenant has none | White label (0004) |
| `$` amounts | `₱` | Philippine MSPs |
| "Email address" login field | "Email or username" | Login accepts either (0005) |
| "Remember me" checkbox | Removed | The 14-day refresh token is the only session policy (0005) |
| "Forgot your password?" | Removed. "Contact your administrator" stays | No self-service reset until there is an email provider (0005) |
| "Sign in with SSO" | Removed | CRM SSO is retired (0005) |
| Notifications bell and count | Hidden | Neither legacy system has notifications; not planned (MIGRATION-PLAN § Not planned) |
| "Help & support" nav item | Removed until there is a help destination | |
| Product photos in tables | Initials tile or category icon | Materials have no images |
| Customer photos | Initials avatar | No photo is stored |
| Numbered pagination with totals | Previous / Next on keyset lists | The API pages by cursor without counts (`WEB-UI.md § 5`) |
| Orders, Purchases, Suppliers | Job orders, Deliveries; no suppliers | Nexus modules (`WEB-UI.md § 2`) |
| KPI deltas and cost / price / value columns (inventory mockup) | Not shown | Nexus stores no history or prices |

## 10. Logos

| File | Artwork | Use on |
|---|---|---|
| `nexus-one-line-light.svg` | Mark + wordmark, white, transparent background | Dark surfaces: the sidebar |
| `nexus-one-line-dark.svg` | Mark + wordmark, black, transparent background | Light surfaces: the login form |
| `nexus-light.svg`, `nexus-dark.svg` | Square mark on a filled square background | App icon, favicon, collapsed sidebar rail |

Copy the files into `apps/web/public/brand/` when the shell is built. Tenant logos are uploaded files (0006) and are served through an authenticated endpoint like every other file; the sidebar shows the tenant logo if the tenant has one, the Nexus one otherwise. Keep at least the mark's height as clear space around the logo, and never recolour it except by swapping the light/dark file.

## 11. Accessibility

- WCAG 2.2 AA is the target. Contrast for all text meets it, including muted text on white (gray-500 on white passes at 14 px) and badge text on its soft background.
- Visible focus ring on every interactive element; the full app works by keyboard (tables: arrow keys move rows, space selects). The dispatch board is reordered by dragging a card's handle within its municipality group. The handle also works by keyboard (Space picks up, arrow keys move, Space drops, Escape cancels) and announces each move; after a drop, focus stays on the dragged card's handle.
- A consequential save dialog (close deal, job order move) cannot be dismissed while saving, guards against repeated submits before the next render, and after a refusal keeps focus inside the dialog. A dialog whose save moves its row closes after the list refreshes (a move waits at most 2 seconds) and returns focus to the row in its new place or a nearby row. A dialog opened from a menu item returns focus to that menu's button.
- Icon-only buttons (`⋯`, `⇤`, the eye toggle) have an `aria-label`.
- Charts have a text alternative: the legend values or a data table.
- Form errors appear next to the field and are announced; the API's message is shown as is. Compose fields with Field, FieldLabel and FieldError, mark the input `aria-invalid` and reference the error with `aria-describedby`. Client checks cover only what the server refuses outright (an empty value) or never sees (a confirmation). A server refusal without a field code stays in the form Alert, and the field that receives focus references it. After a refused submit, focus returns to the form.

## 12. Permanent UI governance

This section is the standing policy for every change to `apps/web`. It makes the UI/UX modernization's rules permanent. The [master specification](../plan/nexus-uiux-package/MASTER-SPEC.md) and [agent protocol](../plan/nexus-uiux-package/AGENT-PROTOCOL.md) record why.

### 12.1 shadcn policy

- **Official only.** Radix Nova primitives from the official shadcn registry, official blocks and documented patterns are the single UI authority. No replacement or duplicate primitive, no alias wrapper that only renames one, no competing UI kit. Import Radix or Base UI only inside `src/components/ui/`.
- **Generated files stay generated.** Do not edit `src/components/ui/*.tsx` for behavior or style. Adapt with supported props and variants, a feature composition, or a theme token in `globals.css`.
- **Allowed without approval:** semantic HTML for layout and documents, `next/link`, ordinary Tailwind layout utilities, supported variants and sizes, hidden inputs and the hidden file input behind a Button, official dependencies (`radix-ui`, `@base-ui/react` for official Combobox, Lucide, Sonner, `next-themes`, CVA), tenant brand values read from data, and feature compositions of primitives. A business component is not a primitive.
- **Specialized mechanics** with no shadcn equivalent stay, with shadcn around them: the SAR signature canvas (`sar-signature-pad.tsx`), the native colour input in the tenant form, the capture-stamp canvas and the barcode scanner. Where one trips a check it has an exception record in `apps/web/ui-governance.json`. Do not widen one into a general-purpose control.
- **Choose by need.** Button, Input, Input Group, Field, Select or Combobox, Dialog or Alert Dialog, Sheet, Sidebar, Dropdown Menu, Table, Empty, Skeleton, Tooltip. Do not install the catalog. Never invent totals, filters, sorts or bulk actions the server does not support.

### 12.2 Provenance and upgrades

`apps/web/components.provenance.json` records, for each primitive, the registry URL, the SHA-256 of the registry JSON, the SHA-256 of the generated source after mechanical normalization (line endings and trailing newlines) and its dependencies. It is the pinned baseline. A hash of an arbitrary current file is not provenance.

To add or upgrade a primitive:

1. Copy `components.json`, `tsconfig.json` and `src/app/globals.css` to an empty fixture directory. Run `npx shadcn@<pinned> add <name> --view src/components/ui/<name>.tsx` there. Compare `--dry-run` file and dependency plans with the previous CLI when upgrading the CLI.
2. Check the framework, React, Tailwind and Radix compatibility and the lockfile delta. Do not upgrade unrelated packages or switch preset.
3. Install, then record the new hashes and dependencies in the manifest in the same commit. A primitive that differs from the generated output needs owner approval before it is recorded.
4. If no compatible update exists, keep the pinned version and report the blocker.

### 12.3 Automated checks

`pnpm test:governance` is deterministic and offline. CI runs it first, in the `static` job.

| Rule | Fails on |
| --- | --- |
| Generated provenance (`ui-provenance.test.mjs`) | A primitive whose normalized source differs from its recorded hash. |
| `provenance-coverage` | A primitive with no manifest entry, a manifest entry with no file, or an entry missing source or hashes. |
| `unapproved-dependency`, `forbidden-library` | A new web runtime dependency not in `approvedDependencies`, or a known competing UI kit imported or installed. |
| `primitive-import` | `radix-ui`, `@radix-ui/*` or `@base-ui/react` imported outside `src/components/ui/`. |
| `duplicate-primitive` | A file named like a primitive outside `ui/`, or an exported primitive name that does not compose the official component. |
| `raw-control` | `<select>`, `<textarea>`, `<dialog>`, or an `<input>` that is not `hidden` or `file`. |
| `color-literal`, `palette-class` | Hex, `rgb()`, `hsl()`, `oklch()` literals, Tailwind palette colours (`bg-red-500`) and arbitrary colour classes outside `globals.css`. Use a semantic token. |
| `exception-record` | A malformed, wildcard, unused or exceeded exception. |

Tests in `.github/scripts/ui-governance.test.mjs` hold a positive fixture for legitimate code and a negative fixture for every rule.

**Exceptions** live only in `apps/web/ui-governance.json`. Each names one file, one rule, a maximum count, the reason and the owner approval. There is no pattern, directory or blanket ignore, and no inline disable comment. An exception exceeding its count or matching nothing fails the check. The owner approves a new or widened exception. An agent never approves its own. Changing `approvedDependencies` follows the same rule.

**Known gaps.** The checks are guard rails, not a proof. They are text patterns, so they do not see a colour built at runtime, a class assembled from strings, an inline `style` that is not a literal, a native `<button>` used where Button fits, or a wrapper that renames a primitive without the exported name. Spacing, typography, call-site overrides that undo a variant, and misuse of a valid component stay with code review and the browser checks. `white`, `black` and `transparent` utilities are not flagged. The generated-file hash compares a file with the committed manifest, not with the registry: someone who edits a primitive and its manifest entry together passes, so only review and the documented provenance procedure catch it. Runtime-built classes (`bg-${c}-500`), named CSS colours (`red`), `createElement("select")`, a replacement component under a non-primitive name, and a string containing `/*` before a colour are also not detected. A `//` after an unclosed quote on its line is treated as code, so a colour in a comment after such a string is reported rather than missed. Nothing in the repository enforces owner approval of `ui-governance.json`, the manifest or `ui/*`; that needs CODEOWNERS and branch protection, which are owner settings. The review must still ask: is there an official component for this?

### 12.4 Evidence and review

- **Frontend.** When UI behavior changes, drive the real app with Playwright against the isolated test API and database. Check light and dark, the affected viewports, keyboard and focus, and console errors. Look at the screenshots. A passing script alone is not evidence. Automated axe is not a certification.
- **Backend.** Permissions, tenant isolation, business rules and transactions are proved by NestJS and Vitest tests against real PostgreSQL (`pnpm test:e2e`), not mocks. No unrelated backend refactor.
- **Superpowers.** Plan, write the failing test first when the change is testable, debug systematically and verify before claiming done.
- **Independent review.** A separate reviewer with fresh context checks the diff and the evidence before merge. Record who reviewed, what they found and what changed.
- **Visual baselines.** Commit only reviewed baselines. Never update a snapshot to make CI pass.
