# Nexus design system

The visual language of `apps/web`. Source: the four mockups in [`docs/ui-mockup/`](../ui-mockup/) (login, dashboard, customers, inventory) and the platform logos in [`docs/logo/`](../logo/). How screens map to Nexus modules is in [`docs/plan/WEB-UI.md`](../plan/WEB-UI.md).

**The mockups set the style, not the content.** They show a placeholder brand ("Mate"), US dollars and an e-commerce catalogue (orders, products, suppliers). Nexus keeps the layout, components and tone, and replaces the content with its own modules, currency and data (§ 9).

Build on shadcn/ui + Tailwind v4 (`CLAUDE.md § Stack`). Every token below is a CSS variable in `apps/web/src/app/globals.css`, using shadcn's variable names so its components pick them up unchanged.

## 1. Principles

1. **Quiet chrome, loud data.** White surfaces, thin grey borders, one dark accent (the sidebar and primary buttons). Colour is reserved for status and charts.
2. **Dense, but readable.** These are all-day work screens: 14 px body text, compact table rows, nothing decorative.
3. **Status is never colour alone.** Every status badge has text, and success/failure badges also carry an icon or dot (the mockups' "✓ Paid", "• Active").
4. **White label.** The tenant's logo and colour come from tenant data (`tenants.logo_file_id`, `tenants.primary_color`), never from code (`CLAUDE.md § Rules`). The Nexus logo is the platform default.
5. **The server decides.** The UI hides what a role can't do, using the same permission matrix the API uses (`packages/shared`, CRM D23). It never relies on hiding alone.

## 2. Colour

Values are sampled from the mockup PNGs and rounded to the nearest Tailwind palette step. Treat them as the starting point; `globals.css` is the source of truth once built.

### 2.1 Neutral and surface tokens

| Token | Value | Tailwind | Used for |
|---|---|---|---|
| `--background` | `#FFFFFF` | white | Cards, tables, main content |
| `--canvas` | `#F9FAFB` | gray-50 | Page background behind cards; login brand panel |
| `--foreground` | `#111827` | gray-900 | Body text, headings, numbers |
| `--muted-foreground` | `#6B7280` | gray-500 | Descriptions, secondary lines (customer ID, SKU), table headers, "vs. previous 30 days" |
| `--border` / `--input` | `#E5E7EB` | gray-200 | Card, input and table row borders |
| `--muted` | `#F3F4F6` | gray-100 | Neutral badges, avatar fallback, hover rows |
| `--accent` | `#F9FAFB` | gray-50 | Selected table row tint |
| `--primary` | `#111827` | gray-900 | Primary buttons, active segmented tab, selected page number, checkbox fill |
| `--primary-foreground` | `#FFFFFF` | white | Text on primary |
| `--ring` | `#111827` @ 40 % | | Focus ring |

### 2.2 Sidebar

| Token | Value | Notes |
|---|---|---|
| `--sidebar` | `#0B1220` | Near-black navy. Full height. |
| `--sidebar-foreground` | `#D1D5DB` | Nav labels |
| `--sidebar-accent` | `#1F2937` | Active item background (rounded 8 px) |
| `--sidebar-accent-foreground` | `#FFFFFF` | Active item label and icon |
| `--sidebar-border` | `#1F2937` | Divider between nav groups; search field border |

### 2.3 Semantic (status) colours

One set, used by badges, deltas, alerts and charts. Each has a soft background for badges and a strong colour for text, icons and chart strokes.

| Role | Text / stroke | Soft background | Mockup examples |
|---|---|---|---|
| `success` | `#15803D` (green-700) | `#DCFCE7` (green-100) | Paid, Active, "120 in stock", ↑ +12.8 % |
| `warning` | `#B45309` (amber-700) | `#FEF3C7` (amber-100) | Inactive |
| `danger` | `#DC2626` (red-600) | `#FEE2E2` (red-100) | Blocked, "5 left", Out of stock, ↓ −27.3 %, notification count |
| `info` | `#1D4ED8` (blue-700) | `#DBEAFE` (blue-100) | Not in the mockups. Needed for "in progress" job-order states (§ 7). |
| `neutral` | `#374151` (gray-700) | `#F3F4F6` (gray-100) | Category and type pills (Retail, Business, PPE), Refunded |

Charts use the success green as their main series (`#15803D` line, a 10 % fill underneath), red for the negative series and gray-300 for "other". They do not use the tenant colour: charts must read the same in every tenant.

### 2.4 Tenant brand colour

`tenants.primary_color` (hex) replaces `--primary` when set; the default is gray-900 as in the mockups. Because white text sits on it, a tenant colour must reach a 4.5:1 contrast ratio with white. The tenant settings form checks this and refuses colours that fail. The sidebar stays dark in every tenant; only the logo and `--primary` change.

### 2.5 Dark mode

The mockups are light only. v1 ships light only. All colours go through tokens, so dark mode is a later change to `globals.css`, not to components.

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
   248 px                     fluid, canvas background
```

- **Sidebar** (248 px, collapsible to a 64 px icon rail with the `⇤` button): logo, global search, primary modules, a divider, then Settings. At the bottom, the signed-in user's name, role and a menu (change password, sign out). Nav items are filtered by role (`docs/plan/WEB-UI.md § 3`).
- **Search shortcut:** `⌘K` / `Ctrl+K`. The mockups show `⌘F`, which would replace the browser's find-in-page.
- **Header row:** page title and description on the left. On the right, either the page's actions (Import, Export, New …) or the page's controls (date range).
- **Side panel** (customers, inventory mockups): 360 px, separated by a border, for the selected row's details or for summary widgets. It scrolls on its own.
- **Below 1024 px:** the sidebar becomes a slide-over drawer opened from a menu button, and the side panel becomes a full-screen sheet. Tables scroll horizontally inside their card; the page itself never scrolls sideways.

### 5.2 Auth layout (login mockup)

Two columns: the form on the left (white, max-width 584 px, vertically centred), a brand panel on the right (canvas grey) with a product illustration, a headline and three feature points. Below 1024 px the brand panel is hidden.

### 5.3 Technician layout

Technicians work on phones in the field. Their screens (today's job orders, job detail, tool declarations) use a single column, a bottom action bar, and 44 px minimum touch targets. They keep the same tokens and components; they have no sidebar.

## 6. Components

All are shadcn/ui components or thin compositions of them. Names in `code` are the shadcn component to start from.

| Component | Built from | Spec (from the mockups) |
|---|---|---|
| **Button** | `button` | Variants: `default` (primary, dark), `outline` (white, gray border), `ghost` (nav, icon buttons), `destructive`. A leading icon is common (↓ Import, ↑ Export, + New Customer). Login submit: full width, 48 px, trailing →. |
| **Input** | `input` | Leading icon inside (✉, 🔒, 🔍). Password field has a show/hide eye toggle on the right. Placeholder in muted text. |
| **Checkbox** | `checkbox` | 16 px, filled dark when checked. Table header checkbox shows "indeterminate" when some rows are selected. |
| **Filter chip** | `popover` + `command` | Pill-shaped outline button with label and ▾ ("Status ▾", "Category ▾", "All filters ▾"). When a value is applied, the chip shows it ("Status: Active ×"). |
| **Search field** | `input` | Wide (≈ 480 px) toolbar search with placeholder naming the searchable fields ("Search customers by name, account no. …"). Debounced 300 ms; searches on the server. |
| **Segmented control** | `toggle-group` | Two or three options; the selected one dark-filled (Revenue / Orders). |
| **Tabs** | `tabs` | Underline style in side panels (Overview, Orders, Notes, Activity). |
| **Badge** | `badge` | Variants per § 2.3: `success`, `warning`, `danger`, `info`, `neutral`. Status badges: soft background, strong text. Dot form ("• Active") in dense lists. |
| **Avatar** | `avatar` | 32 px circle, initials fallback on gray-100. Nexus stores no profile photos: initials are the default, not a fallback. |
| **KPI card** | `card` | Icon (20 px) + label on the first line, value (28 px) below, then a delta line: ↑/↓ arrow and % in success/danger colour, followed by the comparison in muted text. Optional sparkline on the right (no axes). |
| **Data table** | `table` + TanStack Table | Checkbox column, sortable headers (chevron), primary cell = bold name + muted ID on the second line, numbers right-aligned, status badge column, row action menu `⋯` at the end. Hover = gray-50; selected = gray-50 + checked box. |
| **Pagination** | `pagination` | "Showing 1–10 of 242 customers" on the left; per-page select and page numbers on the right (current page dark-filled). Nexus lists are keyset-paged without totals, so most lists use "Previous / Next" instead (`WEB-UI.md § 5`). |
| **Bulk action bar** | custom | Floating dark bar at the bottom centre while rows are selected: × close, "2 selected", then actions (Adjust stock, Edit, Delete). Only for actions the API supports in bulk. |
| **Detail panel** | `sheet` on small screens | Header: avatar, name, ID, status badge, `⋯` menu. Contact lines with icons. A row of three stats. Tabs. Key/value list (label left muted, value right). A "Recent …" list with "View all →". |
| **Donut chart** | Recharts via shadcn `chart` | Thick ring, total in the centre (value + label), legend below with colour square, label, percentage and count. |
| **Area chart** | Recharts via shadcn `chart` | Single green line with a soft fill, horizontal grid lines only, y-axis labels on the left, tooltip card with date and value, end point marked. |
| **Activity list** | custom | Icon in a gray-100 circle, title (bold), secondary line (muted), relative time on the right ("2 min ago"). |
| **Alert list** | custom | Item thumbnail or icon, name, red soft badge on the right ("5 left"). |
| **Empty state** | custom | Icon, one sentence, and the primary action if the role has it. |
| **Loading** | `skeleton` | Skeleton rows and cards in the layout's shape; no spinners on whole pages. |
| **Toast** | `sonner` | Result of a save or a transition; errors show the API's message. |
| **Confirm dialog** | `alert-dialog` | Every destructive or irreversible action (cancel a job order, delete a payment, approve a collection day). |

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

- WCAG 2.1 AA contrast for all text, including muted text on white (gray-500 on white passes at 14 px) and badge text on its soft background.
- Visible focus ring on every interactive element; the full app works by keyboard (tables: arrow keys move rows, space selects).
- Icon-only buttons (`⋯`, `⇤`, the eye toggle) have an `aria-label`.
- Charts have a text alternative: the legend values or a data table.
- Form errors appear next to the field and are announced; the API's message is shown as is.
