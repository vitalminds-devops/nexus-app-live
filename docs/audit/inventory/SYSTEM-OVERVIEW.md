# System Overview — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main` (last commit 2026-11-18). See [README](README.md) for labels.

## 1. Technology stack

| Layer | Technology | Version (locked) | Evidence | Label |
|---|---|---|---|---|
| Language (backend) | PHP | `^8.1` | `composer.json:8` | CONFIRMED |
| Framework | Laravel | 10.50.2 | `composer.json:13`, `composer.lock` | CONFIRMED |
| Server-driven SPA bridge | Inertia (Laravel adapter) | 0.6.11 | `composer.json:11` | CONFIRMED |
| Auth scaffolding | Laravel Breeze | 1.29.1 | `composer.json:12` | CONFIRMED |
| API tokens | Laravel Sanctum | 3.3.3 (installed, effectively unused) | `composer.json:14`, `routes/api.php:17` | CONFIRMED |
| Excel | maatwebsite/excel 3.1.69 + phpoffice/phpspreadsheet 1.30.5 | | `composer.json:16`, `app/Exports/*` | CONFIRMED |
| PDF | barryvdh/laravel-dompdf 3.1.2 | | `composer.json:9`, `app/Http/Controllers/SarController.php:135` | CONFIRMED |
| Route names in JS | tightenco/ziggy 2.6.2 | | `composer.json:19` | CONFIRMED |
| Language (frontend) | TypeScript | 5.9.3 | `package.json:29`, `tsconfig.json` | CONFIRMED |
| UI library | React / React DOM | 18.3.1 | `package.json:26-27` | CONFIRMED |
| Inertia client | @inertiajs/react | 1.3.0 | `package.json:9` | CONFIRMED |
| Bundler | Vite 5.4.21 + laravel-vite-plugin | | `vite.config.js` | CONFIRMED |
| CSS | Tailwind 3.4.19 + @tailwindcss/forms | | `tailwind.config.js` | CONFIRMED |
| Charts | chart.js 4.5.1, react-chartjs-2, chartjs-plugin-datalabels | | `package.json:33-35` | CONFIRMED |
| Primary DB | MySQL (`mysql` connection) | engine version UNKNOWN | `config/database.php:46-64` | CONFIRMED / version UNKNOWN |
| External DB 1 | PMS MySQL (`myfi_pms`) | | `config/database.php:66-84` | CONFIRMED |
| External DB 2 | CRM PostgreSQL (`pgsql`) | | `config/database.php:86-99` | CONFIRMED |
| E2E tests | Playwright 1.64.1 | | `playwright.config.ts` | CONFIRMED |
| PHP tests | Pest 2.36 (Breeze defaults only) | | `tests/Feature/*` | CONFIRMED |

## 2. Architecture

One Laravel monolith. React pages are rendered through Inertia. There is no separate REST API. The app talks to three databases directly. There are **no HTTP calls** to the CRM, PMS, or any other system (no `Http::`/Guzzle usage in `app/`; CONFIRMED by grep).

```mermaid
flowchart LR
    subgraph Browser
        Staff["Staff UI<br/>(web guard)"]
        Tech["Technician portal<br/>(technician guard)"]
    end
    subgraph Laravel["Laravel 10 monolith (Inertia + axios JSON)"]
        Ctl["32 domain + 10 auth controllers<br/>(business logic inline)"]
        Cmd["8 artisan commands<br/>(manual, not scheduled)"]
    end
    Staff -->|Inertia pages + axios| Ctl
    Tech -->|Inertia pages| Ctl
    Ctl -->|read/write| IMS[("MySQL<br/>Inventory (system of record)")]
    Ctl -->|read/write| PMS[("MySQL<br/>PMS DB")]
    Ctl -->|read/WRITE/DELETE| CRM[("PostgreSQL<br/>CRM DB")]
    Cmd --> IMS
    Cmd --> PMS
    Ctl --> FS[["storage/app<br/>(attachments)"]]
    CRMApp["CRM app"] -.->|reads Inventory MySQL<br/>(per CRM audit; not visible here)| IMS
```

- Writes to CRM and PMS happen inside the same HTTP request as local writes. They use two separate DB transactions, not a distributed one. CONFIRMED (`app/Http/Controllers/ForDispatchCrmController.php:276-277,610-611`).
- The CRM reading the Inventory DB is stated by the CRM audit. Nothing in this repo shows it. UNKNOWN from this side.

## 3. Repository layout

| Path | Contents | Label |
|---|---|---|
| `app/Http/Controllers/` | 32 domain controllers (+ base `Controller.php`). All business logic. Largest: `JobOrderController.php` (2,579 lines), `WarehouseDashboardController.php` (1,976), `ReportController.php` (1,891), `MonitoringController.php` (1,118) | CONFIRMED |
| `app/Http/Controllers/Auth/` | Breeze controllers + `TechnicianAuthController.php` | CONFIRMED |
| `app/Http/Middleware/RoleMiddleware.php` | The only role check | CONFIRMED |
| `app/Models/` | 44 Eloquent models; 7 bound to external DBs (`CrmPartner`, `CrmSubscriber`, `PmsJobOrder`, `PmsNapAudits`, `PmsNapPortDetails`, `PmsNapPorts`; `JobOrder` pinned to `mysql`) | CONFIRMED |
| `app/Exports/` | 12 Excel export classes for dashboard charts | CONFIRMED |
| `app/Console/Commands/` | 8 one-off data migration/sync commands | CONFIRMED |
| `database/migrations/` | 28 migrations. Only 3 framework tables + incremental changes. Core tables have no create migration | CONFIRMED |
| `database/2014_10_12_000000_create_users_table.php` | Misplaced migration outside `migrations/`; never loaded | CONFIRMED |
| `resources/js/Pages/` | 87 page/section/modal `.tsx` files (Auth, Profile, Technician, Warehouse) | CONFIRMED |
| `resources/js/Layouts/` | `AuthenticatedLayout`, `TechnicianLayout`, `GuestLayout` | CONFIRMED |
| `resources/views/` | `app.blade.php` (Inertia root), `pdf/digital-sar.blade.php`, unused `welcome.blade.php` | CONFIRMED |
| `routes/` | `web.php`, `auth.php`, `technician_auth.php`, `api.php` (1 stub route), `channels.php`, `console.php` | CONFIRMED |
| `tests/` | Breeze Pest tests + Playwright e2e for technician declarations | CONFIRMED |
| `docs/system-reference.md` | Earlier untracked reference doc (2026-11-18) | CONFIRMED |
| Root `Checksum`, `Downloading`, `Extracting`, `Fetching`, `Installing`, `Latest`, `Verifying`, `install.cmd` | Untracked installer scratch files for an unrelated CLI ("qodercli") | CONFIRMED |

## 4. Entry points

### 4.1 HTTP

| Entry | Purpose | Evidence |
|---|---|---|
| `GET /` | Redirects: technician → `/technician/declarations`; staff → `/dashboard`; else `/login` | `routes/web.php:50-60` |
| `GET /login`, `POST /login` | Staff login (email or username) | `routes/auth.php:20-23` |
| `GET/POST /technician/login` | Technician login | `routes/technician_auth.php:13-16` |
| `/monitoring/*`, `/manage/*`, `/transaction/*`, `/reports/*`, `/data/dashboard/*`, `/api/*` | Staff areas (session auth) | `routes/web.php:66-322` |
| `/technician/*` | Technician portal | `routes/technician_auth.php:19-42` |
| `GET /api/user` (api middleware, Sanctum) | Breeze stub; no tokens are issued | `routes/api.php:17-19` |

Full catalogue: [API-INTEGRATIONS.md](API-INTEGRATIONS.md#2-internal-endpoint-catalogue).

### 4.2 Frontend bootstrap

- `resources/js/app.tsx` resolves pages from `Pages/**/*.tsx`. CONFIRMED.
- Ziggy's global `route()` provides route names to React. CONFIRMED (`composer.json:19`, usage throughout `AuthenticatedLayout.tsx`).

### 4.3 Menu as rendered (staff)

From `resources/js/Layouts/AuthenticatedLayout.tsx` (desktop block lines 96-290; mobile block 381-492 duplicates it). CONFIRMED.

| Menu | Item | Shown to roles | Line |
|---|---|---|---|
| Dashboard | Dashboard | Admin, Warehouse, Dispatch, Viewer | 96 |
| Monitoring | Monitoring | All staff | 101 |
| Manage | Users, Partners | Admin | 123-127 |
| Manage | Units, Categories, Locations, Materials, Serials, Reels, Tools & Equipments | Admin, Warehouse | 131-140 |
| Manage | Technicians, Teams | Admin, Dispatch | 144-149 |
| Manage | Partners | Dispatch | 153-154 |
| Transaction | Delivery, Transfer, Usage | Admin, Warehouse | 178-183 |
| Transaction | Usage | Dispatch | 187-190 |
| Transaction | For Dispatch (CRM), For Dispatch (PMS), Dispatched, Nap Audit | Admin, Dispatch | 194-201 |
| Transaction | Terminated Subscriber | Admin, BC Officer | 205-208 |
| Reports | Inventory Summary + export menu | Admin, Warehouse, Dispatch (exports vary by role) | 216-290 |
| User menu | Profile, Log out | All | 343-344 |

Technician portal menu (`resources/js/Layouts/TechnicianLayout.tsx`): My Daily JOs, My Tools. CONFIRMED.

Roles `CX` and `Partner` see only Monitoring. `BC Officer` does not see Dashboard in the menu even though the route allows it (`routes/web.php:64`). CONFIRMED.

### 4.4 CLI

| Command | File | Purpose | Label |
|---|---|---|---|
| `migrate:delivery-attachments` | `app/Console/Commands/MigrateDeliveryAttachments.php:17` | Move legacy pipe-string attachments into `delivery_attachments` | CONFIRMED |
| `data:migrate-job-order-pipe-data` | `MigrateJobOrderPipeData.php:19` | Convert legacy pipe-delimited JO fields | CONFIRMED (purpose INFERRED from name) |
| `data:migrate-jo-logs-pipe-data` | `MigrateJOLogsPipeData.php:18` | Same for logs | INFERRED |
| `data:migrate-pipe-team-members` | `MigratePipeTeamMembersData.php:16` | Team members pipe → pivot | INFERRED |
| `data:synchronize-job-order-pipe-data` | `SynchronizeJOPipeData.php:19` | Resync JO pipe data | INFERRED |
| `data:synchronize-jo-logs-pipe-data` | `SynchronizeJOLogsPipeData.php:18` | Resync log pipe data | INFERRED |
| `tools:migrate-declarations` | `MigrateToolsToTechDeclaration.php:13` | Old tool tables → `tech_declarations` | CONFIRMED |
| `sync:missing-pms-jo` | `SyncMissingPmsJobOrders.php:17` | Create PMS JO for local JOs with no `pms_jo_id` | CONFIRMED (`:24,34,77`) |

## 5. Configuration

Env vars read by app config. "Fallback" is the hardcoded default used when the variable is missing.

| Variable | Used for | Hardcoded fallback | Evidence | Label |
|---|---|---|---|---|
| `DB_HOST/PORT/DATABASE/USERNAME/PASSWORD` | Inventory MySQL | `127.0.0.1`, `3306`, `forge`, `forge`, `''` | `config/database.php:49-53` | CONFIRMED |
| `PMS_DB_HOST/PORT/DATABASE/USERNAME/PASSWORD` | PMS MySQL | `127.0.0.1`, `3306`, `forge`, `forge`, `''` | `config/database.php:69-73` | CONFIRMED |
| `PGSQL_HOST/PORT/DATABASE/USERNAME/PASSWORD` | CRM PostgreSQL | `127.0.0.1`, `5432`, `forge`, `forge`, `''` | `config/database.php:89-93` | CONFIRMED |
| `DATABASE_URL` | Shared by **all three** connections | none | `config/database.php:48,68,88` | CONFIRMED (risk: if set, it overrides all three) |
| `JO_ATTACHMENTS_STORAGE_PATH` | `jo_attachments` disk root (disk unused) | `C:\xampp\htdocs\inventory\inventory-front-end\uploads\usage` | `config/filesystems.php:61` | CONFIRMED |
| `DELIVERY_ATTACHMENTS_STORAGE_PATH` | `delivery_attachments` disk root (disk unused) | same Windows path | `config/filesystems.php:67` | CONFIRMED |
| `APP_ENV`, `APP_DEBUG`, `APP_KEY`, `APP_URL` | Laravel | `production`, `false`, none, `http://localhost` | `config/app.php:32-58,126` | CONFIRMED |
| `SESSION_DRIVER`, `SESSION_LIFETIME` | Sessions | `file`, `120` | `config/session.php:21,34` | CONFIRMED |
| `QUEUE_CONNECTION` | Queue | `sync` | `config/queue.php:16` | CONFIRMED |
| `MAIL_*`, `AWS_*`, `PUSHER_*`, `REDIS_*` | Framework defaults; not used by app code | various | `.env.example` | CONFIRMED (unused INFERRED) |

Notes:
- `.env.example` lacks the `PMS_DB_*`, `PGSQL_*`, and attachment path keys. A new install from it will fall back to `forge` credentials. CONFIRMED (`.env.example` vs `.env` key list).
- The local `.env` has `APP_ENV=local`, `APP_DEBUG=true`, DB names `myfi_inventory_db`, `myfinet_pms_db_09_29_2026`, `crm-local`. Production values are UNKNOWN.
- Timezone is hardcoded to `Asia/Manila`. CONFIRMED (`config/app.php:74`).

## 6. Deployment

| Item | Finding | Label |
|---|---|---|
| Docker / compose | None in repo | CONFIRMED |
| CI (`.github`, etc.) | None in repo | CONFIRMED |
| Deploy scripts | None | CONFIRMED |
| Local runtime | XAMPP on Windows (repo path, Windows fallback paths in `config/filesystems.php:61`) | INFERRED |
| Build | `npm run build` = `tsc && vite build` | CONFIRMED (`package.json:5`) |
| Production hosting, PHP version, web server, DB versions | Not in repo | UNKNOWN |
| Trusted proxies | `*` (all) | CONFIRMED (`app/Http/Middleware/TrustProxies.php:15`) |

## 7. Scheduled jobs, queues, background workers

| Item | Finding | Evidence | Label |
|---|---|---|---|
| Scheduler | Empty | `app/Console/Kernel.php:13-16` | CONFIRMED |
| Queue | `sync` default; no `Job` classes; no `dispatch(` of jobs | `config/queue.php:16` | CONFIRMED |
| Events / listeners / broadcasting | Default scaffolding only | `routes/channels.php:16` | CONFIRMED |
| Long work | Reports run in-request with `ini_set('memory_limit','2048M')` | `app/Http/Controllers/ReportController.php:44` (and 6 more) | CONFIRMED |
| Cron outside repo | Possible manual/OS cron for `sync:missing-pms-jo` | — | UNKNOWN |

## 8. Tests and quality tooling

| Item | Finding | Label |
|---|---|---|
| Pest feature tests | Only Breeze defaults (`tests/Feature/Auth/*`, `ProfileTest.php`, `ExampleTest.php`). `RegistrationTest` targets routes that are commented out (`routes/auth.php:15-18`), so it is expected to fail | CONFIRMED (failure INFERRED; not run) |
| Playwright | One spec: `tests/e2e/declarations.spec.ts` (technician declarations). Serial, `http://localhost:8000` | CONFIRMED (`playwright.config.ts`) |
| Coverage of dispatch, inventory, CRM/PMS sync | None | CONFIRMED |
| Linters | `laravel/pint` installed; no config, no CI | CONFIRMED |
| Type check | `tsc` runs on build | CONFIRMED (`package.json:5`) |
| Static analysis (PHPStan/Larastan) | None | CONFIRMED |

## 9. Existing documentation

| Doc | Content | Label |
|---|---|---|
| `README.md` | Stock Laravel README; nothing app-specific | CONFIRMED |
| `PRODUCT.md` | Product purpose, users, roles, UI principles | CONFIRMED |
| `docs/system-reference.md` | Untracked reference from 2026-11-18. Includes a "live data snapshot" (row counts) and a list of orphan tables in the live DB. Those live-DB facts cannot be checked from source | CONFIRMED (file) / UNKNOWN (live-DB claims) |
| Code comments | Sparse; some in Filipino (e.g. `ForDispatchCrmController.php:555`) | CONFIRMED |
