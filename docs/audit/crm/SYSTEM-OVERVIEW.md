# System Overview

[← Back to README](README.md)

## 1. Technology stack

| Layer | Technology | Version (declared / installed) | Evidence |
|---|---|---|---|
| Frontend framework | Next.js (App Router), Turbopack in dev | `^15.5.9` / 15.5.22 | `package.json`, `next.config.mjs` |
| UI library | React | 19.1.0 | `package.json` |
| Frontend language | TypeScript (`strict`, `allowJs`) | `^5` / 5.9.3 | `tsconfig.json` |
| Styling | Global CSS, CSS Modules, Sass; vendor theme assets in `public/` | sass `^1.93.2` | `src/app/globals.css`, `*.module.css` |
| Charts | Chart.js + chartjs-plugin-datalabels | 4.5.1 | `src/lib/chart-config.ts` |
| Maps | Leaflet + leaflet.markercluster, OpenStreetMap tiles | 1.9.4 | `src/app/nap-ports/map/NapPortMap.tsx` |
| Forms and validation | react-hook-form, zod | 7.x, 3.25.76 | `src/lib/validations/*` |
| Backend framework | Express (ESM JavaScript, no TypeScript) | 4.22.2 | `server/package.json`, `server/server.js` |
| Backend auth | jsonwebtoken (HS256), bcryptjs | 9.0.2, 2.4.3 | `server/controllers/authController.js` |
| Primary database | PostgreSQL 15+ via `pg` (node-postgres) | pg 8.16.3 | `server/config/database.js` |
| Secondary database | MySQL (Inventory DB, read-only) via `mysql2/promise` | 3.22.5 | `server/config/inventory-database.js` |
| File handling | multer (disk), csv-parser, exceljs | 1.4.5-lts.2, 4.4.0 | controllers listed in [API-INTEGRATIONS.md](API-INTEGRATIONS.md#5-file-storage-and-upload-handling) |
| Runtime | Node.js 20 (Alpine) | `node:20-alpine` | `Dockerfile.backend`, `Dockerfile.frontend` |
| Package manager | npm. There are two lockfiles: the root (frontend, plus some server packages listed again) and `server/`. | | `package-lock.json`, `server/package-lock.json` |

There is no ORM. All database access is hand-written parameterized SQL through `server/config/database-factory.js` (CONFIRMED).

## 2. Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js pages (client components)<br/>JWT in localStorage + 'token' cookie"]
  end
  subgraph FE["Frontend container :3000 (host 3002)"]
    MW["middleware.ts<br/>(cookie JWT page gate)"]
    NAPI["Next route handlers<br/>/api/geocode, /api/internal/helpers"]
  end
  subgraph BE["Backend container :5000 (host 5002)"]
    EXP["Express API /api/*<br/>authenticate → policies → controllers"]
    STATIC["/uploads (express.static, no auth)"]
    FS[("Local disk volumes<br/>server/uploads, uploads")]
  end
  PG[("CRM PostgreSQL<br/>msp_crm")]
  MY[("Inventory MySQL<br/>myfi_inventory_db")]
  IVS["MSP-IVS / Inventory app"]
  OSM["OpenStreetMap<br/>Nominatim + tiles"]

  UI -->|page requests| MW
  UI -->|"fetch + Bearer JWT"| EXP
  UI -->|"geocode search"| NAPI --> OSM
  UI -->|"map tiles"| OSM
  EXP --> PG
  EXP -->|"read-only SELECT"| MY
  STATIC --- FS
  IVS -->|"X-API-Key: PUT /api/job-orders/:id/description"| EXP
  IVS -.->|"POST /api/sso/validate-token (INFERRED)"| EXP
  IVS -.->|"writes dispatch status? (UNKNOWN)"| PG
  UI -->|"sidebar link (no token)"| IVS
```

- **Frontend:** this tier holds no business logic. Pages call the Express API through `src/lib/api/client.ts` (a fetch wrapper with a 30 s timeout and a Bearer token from localStorage). Almost all pages are client components (CONFIRMED).
- **Backend:** route modules (`server/routes/*.js`), then controllers (`server/controllers/*.js`), with a few services (`server/services/*.js`). Every route file is mounted in `server/server.js:101-132`.
- **The tiers share code.** The frontend imports `server/utils/roleRoutes.json` and `server/utils/accessPolicy.js` directly (`src/lib/rbac.ts:1-2`, `src/components/layout/RouteProtection.tsx:8`, `src/app/dispatch/page.tsx:22`). CONFIRMED
- **Data access:** `dbFactory.query()` → `pool.query()` (each call may use a different pooled connection). Transaction helpers exist (`database-factory.js:73-87`), but several controllers issue `BEGIN`/`COMMIT` through the pool instead (see [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md)).

## 3. Repository layout

```
myfinet-crm/
├── middleware.ts               Next.js edge middleware (page auth gate)
├── next.config.mjs             Next config (stale-time, build id, static cache headers)
├── docker-compose.yml          backend + frontend services, upload volumes
├── Dockerfile.backend / Dockerfile.frontend
├── package.json                frontend deps + root scripts (dev runs both tiers)
├── public/                     theme assets, fonts, illustrations, vendor JS
├── src/
│   ├── app/                    Next App Router pages (one folder per module)
│   ├── components/             shared UI, forms, tables, filters, modals, layout
│   ├── hooks/                  useAuth, useRBAC, call card / CX / OMD / job order data hooks
│   ├── lib/api/                API client + one service file per backend module
│   ├── lib/                    rbac.ts, formatters, validations (zod), locations, source-of-sales
│   ├── config/index.ts         API base URL resolution, auth storage keys
│   └── types/                  shared TypeScript types
├── server/
│   ├── server.js               Express entry point
│   ├── config/                 Postgres pool, DB factory, Inventory MySQL pool, (unused) Supabase pool
│   ├── routes/                 35 route modules (incl. tests)
│   ├── controllers/            33 controllers (dashboardController 11.5k lines, reportsController 4.8k)
│   ├── services/               callCardService, tenantQuery, partner/permission/scope services
│   ├── middleware/             auth, apiKeyAuth, recordAccess, routeProtection, security, validation, sanitization, rateLimiter
│   ├── utils/                  accessPolicy, permissionPolicy, rbac, roleRoutes.json, response helpers
│   ├── db/                     migrate scripts, migrations/*.sql, seed-admin, ROLE_PERMISSIONS.md
│   └── uploads/                runtime uploads (client-requirements, daily-payment-summaries)
└── tests/job-orders-pagination.test.cjs
```

## 4. Entry points

| Entry point | Description | Evidence |
|---|---|---|
| `server/server.js` | Express app. Applies security headers, helmet, CORS, a 50 MB JSON body limit, and static `/uploads`. Mounts 32 routers. Exposes `/health`. Tests the DB connection on startup and exits if it fails. | `server/server.js:55-233` |
| `middleware.ts` | Next edge middleware for all non-static paths. It verifies the `token` cookie and redirects by role. | `middleware.ts:1-112` |
| `src/app/layout.tsx` + `src/app/layout/MainLayout.tsx` | App shell: Header, Sidebar, Footer, `RouteProtection` | `src/app/layout/*` |
| `src/app/page.tsx` | Root redirect to the role's default page | `src/app/page.tsx:20` |
| `server/db/migrate.js` | Fresh-database schema initializer | [DATABASE.md §9](DATABASE.md#9-migration-process) |
| `server/db/seed-admin.js` | Creates the first Admin (development only) | `server/db/first-admin.js:27-29` |

### Frontend modules (sidebar as rendered)

From `src/app/layout/Sidebar.tsx` (CONFIRMED). Excluded areas are marked *(excluded)*.

| Section | Menu entries → route |
|---|---|
| Main → Dashboard | KPI Overview `/dashboard` *(excluded)*; Sales Overview `/dashboard/sales` (+ `/dashboard/sales/forecast`); Churn Rate `/dashboard/churn` *(never shown, depends on ibas_data)*; Business Center `/dashboard/business-center`; Dispatch Monitoring `/dashboard/dispatch` |
| Administration | Settings `/settings` (Users, Roles, Partners panels; also `/user-management`, `/settings/users/freelance`); "Inventory System": external link to `NEXT_PUBLIC_MSP_IVS_URL` |
| Workflow Management | Call Card Tracker `/call-card-tracker`; OMD Validation `/omd-validation`; CX Confirmation `/cx-confirmation`; Dispatch `/dispatch` |
| Client Services | Subscribers *(excluded)*; Inquiries `/inquiries` |
| Business Center | Channels → Communication Logs `/inbound-calls/technical`; Billing → Payment Logs `/payment-logs`, IBAS Audit Trail `/ibas-audit-trail`, Daily Collection Logs `/daily-payment-summaries` |
| Customer Experience | Customer Experience `/customer-experience-logs`; Outbound Calls → Survey Call Logs, ADS & PDS Call Logs `/outbound-calls/*`; Car Crew → ADS/PDS Subscribers `/car-crew/ads|pds`, Modem Pull Out `/car-crew/modem-pull-out` |
| Technical | Network Outages `/outages`; NAP Ports `/nap-ports` (+ map, import) |
| Reports | IBAS Data / Data Summary *(excluded)*; Reports `/reports` |
| (header) | Activation Target and Plan Points settings modals (`src/app/layout/Header.tsx:254-262`); Account `/account` (profile, security) |

Partner-scoped (non-MYFI) users get a reduced sidebar (`Sidebar.tsx:348-400`): dashboards (KPI Overview, Sales, Dispatch), Users, Call Card Tracker, and Dispatch.

## 5. Configuration

Environment variable **names** only. No values are reproduced here.

| Variable | Used by | Purpose |
|---|---|---|
| `PORT` | backend | Listen port (5000) |
| `NODE_ENV`, `TZ` | both | Environment; `Asia/Manila` timezone |
| `FRONTEND_URL` | backend CORS | Allowed origin |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | `server/config/database.js` | CRM PostgreSQL. A hardcoded fallback password exists at `database.js:15`. |
| `DB_TYPE` | passed in compose | **Unused**: no code reads it (CONFIRMED) |
| `INVENTORY_DB_HOST/PORT/NAME/USER/PASSWORD` | `server/config/inventory-database.js` | Inventory MySQL. The host falls back to a hardcoded private IP. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | backend auth; Next `middleware.ts` | Token signing and verification (the Next side has a hardcoded fallback) |
| `SSO_SECRET` | `ssoController.js` | SSO token signing (hardcoded fallback) |
| `EXTERNAL_API_KEY` | `apiKeyAuth.js` | Inventory → CRM API key |
| `NEXT_PUBLIC_API_URL` | frontend build | API base URL (compiled into the browser bundle) |
| `NEXT_PUBLIC_MSP_IVS_URL` | Sidebar | Inventory app link |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | compose, `src/config/index.ts` | **Unused**: `next-auth` is not a dependency (CONFIRMED) |
| `SEED_ADMIN_*` | `server/db/first-admin.js` | First-admin seed (development only) |
| `SUPABASE_DB_*` | `server/config/supabase-database.js` | **Dead**: the module is never imported |

`.env` and `.env.production.test` exist locally and are gitignored (`.gitignore`), so they are not committed. CONFIRMED

## 6. Deployment

- `docker-compose.yml` defines two services. CONFIRMED
  - `backend`: image `myfinet-crm-backend:<date>`, host port 5002 → container port 5000. Healthcheck: `GET /health`. Volumes: `crm_server_uploads` (external, named `myfinet-crm-live_crm_server_uploads`) and `crm_root_uploads`.
  - `frontend`: host port 3002 → container port 3000. `NEXT_PUBLIC_API_URL` is baked in at build time as the production API host. Depends on the backend being healthy.
- PostgreSQL and the Inventory MySQL are **external** to compose.
- Comments mention Portainer ("older Portainer builds"), so deployment is likely via Portainer stacks (INFERRED).
- Production hostnames referenced in code: `crm.myfi.com.ph`, `crm-api.myfi.com.ph`, `msp-crm-api.myfi.com.ph` (compose), and an `msp2-ims` Inventory host (Sidebar fallback). CONFIRMED
- `next.config.mjs` uses `next start` (not standalone output), disables dynamic route caching, and sets long cache headers on `/_next/static`.
- **No CI/CD configuration** exists (`.github/`, GitLab CI, and similar are absent). CONFIRMED
- Reverse proxy and TLS termination: UNKNOWN (not in the repository). `trust proxy` is not set in Express.

## 7. Scheduled jobs, queues, background workers

**None.** CONFIRMED
- There are no cron libraries, queue libraries, or worker threads.
- The only timer is in `server/middleware/rateLimiter.js`, which is itself never imported.
- All imports, reconciliations, and reports run synchronously inside HTTP requests.
- The frontend Dispatch page polls client-side, recomputing aging every 60 s (`src/app/dispatch/page.tsx:132`).

## 8. Tests and quality tooling

| Item | State | Evidence |
|---|---|---|
| Test runner | Node built-in `node:test` (no Jest or Vitest) | 16 `*.test.js` / `.cjs` files |
| Coverage focus | Authorization and partner scoping (access policy, permission policy, record access, partner service, dispatch/activation scope, inventory monitoring scoping), seed-admin, one inbound-log case, job-order pagination | `server/**/**.test.js`, `tests/job-orders-pagination.test.cjs` |
| Not covered | Login, password change, SSO, API key, call-card workflow transitions, payments, reports, uploads | grep (CONFIRMED absence) |
| Scripts | `server/package.json`: `test:partners`, `test:permissions`, `test:seed-admin`. There is no root `test` script. | |
| DB integration test | `server/db/partners-migration.test.js`, skipped unless `RUN_DB_TESTS=1` | |
| Lint | ESLint 9 flat config (`next/core-web-vitals`, `next/typescript`). **It ignores `server/**`.** | `eslint.config.mjs` |
| Type check | `tsc --noEmit` | `package.json` |

## 9. Existing documentation

| File | Content | Accuracy notes |
|---|---|---|
| `server/README.md` | Setup, migration, seed, partner RBAC notes, partial endpoint list | Partly stale. It says dispatch and Inventory match partners **by name**, but code and tests match **by ID** (`inventoryMonitoringRoutes.test.js:37-46`). The endpoint list covers only auth and call cards. |
| `server/db/ROLE_PERMISSIONS.md` | Module-permission model and migration instructions | Consistent with `permissionPolicy.js` |

[← Back to README](README.md)
