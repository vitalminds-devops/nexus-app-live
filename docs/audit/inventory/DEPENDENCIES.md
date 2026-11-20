# Dependencies — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Versions are the **locked** versions from `composer.lock` / `package-lock.json`.

## 1. Package layout

| Manifest | Lockfile | Package manager | Label |
|---|---|---|---|
| `composer.json` | `composer.lock` (committed) | Composer | CONFIRMED |
| `package.json` | `package-lock.json` (committed) | npm | CONFIRMED |
| `skills-lock.json` | — | Editor/AI tooling, not runtime | CONFIRMED |

Single repo, single app. No workspaces or sub-packages. CONFIRMED.

Note: `package.json` lists React, Inertia, axios, Vite and Tailwind under `devDependencies` (`package.json:7-30`) and chart/Excel libs under `dependencies` (`:31-43`). For a Vite-built SPA this split has no runtime effect. CONFIRMED.

## 2. Frontend runtime dependencies

| Package | Locked | Used for | Usage (files importing) | Label |
|---|---|---|---|---|
| react / react-dom | 18.3.1 | UI | all pages | CONFIRMED |
| @inertiajs/react | 1.3.0 | Page routing, forms | all pages | CONFIRMED |
| axios | 1.18.0 | JSON calls | 50 files | CONFIRMED |
| @headlessui/react | 1.7.19 | Modal, Dropdown | 4 files | CONFIRMED |
| chart.js / react-chartjs-2 / chartjs-plugin-datalabels | 4.5.1 / ^5.3.1 / ^2.2.0 | Dashboard charts | 12 files | CONFIRMED |
| sweetalert2 | 11.26.25 | Confirm dialogs, toasts | 24 files | CONFIRMED |
| exceljs | 4.4.0 | Client-side Excel (Serials, Reels) | 2 files | CONFIRMED |
| file-saver | ^2.0.5 | Download blobs | 2 files | CONFIRMED |
| jszip | 3.10.1 | Client-side ZIP of attachments | 2 files | CONFIRMED |
| react-signature-canvas | ^1.1.0-alpha.2 | SAR signatures | 1 file | CONFIRMED |
| react-viewer | ^3.2.2 | Image viewer | 1 file | CONFIRMED |
| sortablejs | ^1.15.7 | Drag reorder (dispatch sequence) | 2 files | CONFIRMED |
| framer-motion | 12.40.0 | — | **0 files** | CONFIRMED unused |

## 3. Backend runtime dependencies

| Package | Locked | Used for | Evidence | Label |
|---|---|---|---|---|
| laravel/framework | 10.50.2 | Framework | — | CONFIRMED |
| inertiajs/inertia-laravel | v0.6.11 | Inertia server adapter | `HandleInertiaRequests.php` | CONFIRMED |
| laravel/breeze | v1.29.1 | Auth scaffolding (in `require`, normally dev) | `composer.json:12` | CONFIRMED |
| laravel/sanctum | v3.3.3 | Only `HasApiTokens` + `/api/user` stub | `User.php:13`; `routes/api.php:17` | CONFIRMED (effectively unused) |
| laravel/tinker | ^2.8 | REPL | — | CONFIRMED |
| maatwebsite/excel + phpoffice/phpspreadsheet | 3.1.69 / 1.30.5 | Excel exports | 14 / 15 files | CONFIRMED |
| barryvdh/laravel-dompdf (dompdf 3.1.6) | v3.1.2 | SAR PDF | `SarController.php` (1 file) | CONFIRMED |
| tightenco/ziggy | v2.6.2 | Route names in JS | `app.blade.php` `@routes` | CONFIRMED |
| guzzlehttp/guzzle | 7.12.0 | — | **0 uses** of Guzzle/`Http::` in `app/` | CONFIRMED unused directly |
| maennchen/zipstream-php | 3.1.2 | — | **0 uses** of `ZipStream` in `app/`; ZIP uses `ZipArchive` (`AttachmentController.php:8`) | CONFIRMED unused directly |

## 4. Dev dependencies

| Package | Version | Purpose | Label |
|---|---|---|---|
| pestphp/pest (+ laravel plugin) | 2.36.0 | PHP tests (Breeze defaults only) | CONFIRMED |
| laravel/pint | 1.20.0 | Formatter; no config, no CI | CONFIRMED |
| laravel/sail | 1.62.0 | Docker dev env; not used (no compose file) | CONFIRMED |
| mockery, faker, collision, spatie/laravel-ignition | — | Framework defaults | CONFIRMED |
| @playwright/test | 1.64.1 | E2E tests | CONFIRMED |
| typescript | 5.9.3 | Type check on build | CONFIRMED |
| vite / laravel-vite-plugin / @vitejs/plugin-react | 5.4.21 / ^1.0 / ^4.2 | Build | CONFIRMED |
| tailwindcss / @tailwindcss/forms / postcss / autoprefixer | 3.4.19 / … | CSS | CONFIRMED |
| @types/* | — | Typings | CONFIRMED |

## 5. Duplicate or overlapping libraries

| Overlap | Where | Label |
|---|---|---|
| Excel generation in two stacks: PhpSpreadsheet (server reports) and ExcelJS (browser, Serials/Reels) | `app/Exports/*`, `ReportController.php`; `Pages/Warehouse/Serials`, `Reels` | CONFIRMED |
| ZIP in two stacks: PHP `ZipArchive` (`AttachmentController::generateBulkZip`) and jszip (browser) | `AttachmentController.php:33`; 2 TSX files | CONFIRMED |
| maatwebsite/excel used alongside direct PhpSpreadsheet `IOFactory` + `php://output` + `exit` | `app/Exports/*` vs `ReportController.php`, `ToolController.php:326,571` | CONFIRMED |
| Dialogs: Headless UI `Modal` and SweetAlert2 | Components + 24 files | CONFIRMED |
| Two pagination patterns (client-side `Pagination` component vs server paginator) | `Components/Pagination.tsx` vs controllers using `paginate()` | INFERRED (from `docs/system-reference.md:601-602`; not re-verified) |

## 6. Runtime and infrastructure dependencies

| Dependency | Requirement | Evidence | Label |
|---|---|---|---|
| PHP | ≥ 8.1 with `pdo_mysql`, `pdo_pgsql`, `zip`, `gd`/`mbstring` (dompdf, spreadsheet) | `composer.json:8`; `config/database.php:61,86` | CONFIRMED (PHP); extensions INFERRED |
| Inventory MySQL | Reachable; schema pre-existing | `config/database.php:46` | CONFIRMED |
| PMS MySQL | Reachable with **write** rights | `config/database.php:66`; write code | CONFIRMED |
| CRM PostgreSQL | Reachable with **insert/update/delete** rights on CRM tables | `config/database.php:86`; write code | CONFIRMED |
| Filesystem | Writable `storage/app/{jo_attachments,delivery_attachments,tech_declarations,templates}` | controllers | CONFIRMED |
| Report template file | `storage/app/templates/MANUAL-LIQUIDATION-REPORT-NEW-FORM.xlsx` | `ReportController.php:711` | CONFIRMED (path) / UNKNOWN (deployed) |
| Memory | Up to 2 GB per report request | `ReportController.php:44` | CONFIRMED |
| Mail server | For password resets | `config/mail.php` | UNKNOWN (prod config) |
| Node | For build only | `package.json` | CONFIRMED |
| Cache | `file` (used for declaration idempotency) | `.env` `CACHE_DRIVER=file`; `TechDeclarationController.php:63` | CONFIRMED |

## 7. Unused packages, config and code (CONFIRMED by grep)

| Item | Evidence | Label |
|---|---|---|
| `framer-motion` | 0 imports in `resources/js` | CONFIRMED |
| `guzzlehttp/guzzle` (direct) | 0 uses in `app/` | CONFIRMED |
| `maennchen/zipstream-php` (direct) | 0 uses in `app/` | CONFIRMED |
| Sanctum tokens | No `createToken` call; `/api/user` only | CONFIRMED |
| `laravel/sail` | No `docker-compose.yml` | CONFIRMED |
| Filesystem disks `jo_attachments`, `delivery_attachments` | No non-comment `Storage::disk('jo_attachments'|'delivery_attachments')` | CONFIRMED |
| Broadcasting / Pusher / Echo config | Only default channel | CONFIRMED |
| `resources/views/welcome.blade.php` | No route renders it | CONFIRMED |
| `resources/js/Pages/Dashboard.tsx` | `/dashboard` renders `Warehouse/Dashboard/Dashboard` (`routes/web.php:63`) | CONFIRMED |
| `Auth/Register.tsx`, `RegisteredUserController` | Routes commented out (`routes/auth.php:15-18`) | CONFIRMED |
| `database/2014_10_12_000000_create_users_table.php` | Outside `migrations/` | CONFIRMED |
| Routes to missing methods: `checkZipStatus`, `downloadReadyZip` | `routes/web.php:281-282`; not in `AttachmentController.php` | CONFIRMED |
| Empty `destroy` methods (Partner, Technician, Team, Unit, Category, Location, Material, Reel, Serial) not routed | method lists | CONFIRMED |
| Resource stubs `create/show/edit/update/destroy` in `ReelController`, `SerialController` | `ReelController.php:63-103`; `SerialController.php:189-229` | CONFIRMED |
| Large commented-out blocks (e.g. old `napAuditIndex`, old exports) | `PmsNapPortController.php:24-66`; `WarehouseDashboardController.php:1488-1750`; `ReportController.php:1611-1891` | CONFIRMED |
| Root installer scratch files (`Checksum`, `Downloading`, …, `install.cmd`) | Untracked, unrelated CLI | CONFIRMED |
