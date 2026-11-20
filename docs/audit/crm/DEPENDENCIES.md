# Dependencies

[← Back to README](README.md)

Versions come from the declared ranges in `package.json` and `server/package.json`, and from what is installed in the local `node_modules` (read from each package's `package.json`). Nothing was installed or upgraded during the audit.

## 1. Package layout

| Manifest | Purpose | Lockfile |
|---|---|---|
| `package.json` (root, `myfinet-crm`) | Next.js frontend. Also lists many backend packages (`express`, `pg`, `mysql2`, `multer`, `helmet`, `cors`, `bcrypt`, `exceljs`), which root scripts use when running `nodemon server/server.js` | `package-lock.json` |
| `server/package.json` (`msp-crm-server`, `"type":"module"`) | Express API. This is the only manifest used by `Dockerfile.backend`. | `server/package-lock.json` |

Root `overrides` pin transitive packages for security: `qs`, `js-yaml`, `lodash`, `validator`, `postcss`, `sharp`, `uuid`. The server overrides `fast-csv`, `tmp`, and `uuid`. `Dockerfile.backend` runs `npm ls fast-xml-parser` as a build-time check (INFERRED: to make sure the patched transitive version from the root manifest is present).

## 2. Frontend runtime dependencies

| Package | Declared | Installed | Used for | Used in source? |
|---|---|---|---|---|
| next | ^15.5.9 | 15.5.22 | App framework | Yes |
| react / react-dom | 19.1.0 | 19.1.0 | UI | Yes |
| chart.js | ^4.5.1 | 4.5.1 | Dashboards | Yes |
| chartjs-plugin-datalabels | ^2.2.0 | — | Chart labels | Yes |
| leaflet, leaflet.markercluster | ^1.9.4, ^1.5.3 | 1.9.4 | NAP map | Yes |
| exceljs, file-saver | ^4.4.0, ^2.0.5 | 4.4.0 | Client-side Excel export | Yes |
| zod | ^3.23.8 | 3.25.76 | Form validation schemas | Yes |
| jose | ^6.1.0 | 6.1.0 | JWT verification in `middleware.ts` | Yes |
| react-hot-toast, sweetalert2 | ^2.6.0, ^11.26.3 | — | Notifications and dialogs | Yes |
| sass | ^1.93.2 | — | Styles | Yes |
| react-hook-form, @hookform/resolvers | ^7.65.0, ^5.2.2 | — | — | **No imports found** (CONFIRMED by grep) |
| papaparse (+ @types) | ^5.5.3 | — | — | **No imports found** |
| react-calendar | ^6.0.0 | — | — | **No imports found** |
| bcrypt | ^6.0.0 | 6.0.0 | — | **Not imported.** The server uses `bcryptjs`. |
| fast-xml-parser | ^5.10.1 | — | — | Not imported. Presumably pinned for a transitive vulnerability fix (INFERRED). |
| express, pg, mysql2, multer, helmet, cors, morgan, csv-parser, dotenv, validator | various | express 4.22.2, pg 8.16.3, mysql2 3.15.3 | Backend packages duplicated in the root manifest | Imported by `server/` code. `morgan` is not imported anywhere. |

## 3. Backend runtime dependencies (`server/package.json`)

| Package | Declared | Installed | Used for |
|---|---|---|---|
| express | ^4.18.2 | 4.22.2 | HTTP API |
| pg | ^8.11.3 | 8.16.3 | CRM PostgreSQL |
| mysql2 | ^3.6.5 | 3.22.5 | Inventory MySQL (read-only) |
| jsonwebtoken | ^9.0.2 | 9.0.2 | JWT and SSO tokens |
| bcryptjs | ^2.4.3 | 2.4.3 | Password hashing |
| multer | ^1.4.5-lts.1 | 1.4.5-lts.2 | File uploads |
| exceljs | ^4.4.0 | 4.4.0 | Excel reports and imports |
| csv-parser | ^3.0.0 | — | CSV imports |
| helmet, cors, dotenv | ^7.1.0, ^2.8.5, ^16.3.1 | — | Security headers, CORS, environment config |
| fast-xml-parser | ^5.10.1 | — | Not imported directly (transitive pin) |
| express-validator | ^7.0.1 | 7.3.2 | **Not imported.** Validation is hand-written in `server/middleware/validation.js`. |
| morgan | ^1.10.0 | — | **Not imported** |

**Version note:** `multer` 1.x is the legacy line. The current major is 2.x, which fixed several denial-of-service advisories. Re-check the installed version against current advisories during migration. INFERRED

## 4. Development dependencies

| Area | Tools |
|---|---|
| Language | TypeScript ^5 (5.9.3), @types/* |
| Lint | ESLint ^9 + eslint-config-next 15.5.7 (the backend is ignored) |
| Dev servers | nodemon ^3, concurrently ^8 |
| Tests | Node built-in `node:test` (no extra dependency) |

## 5. Duplicate or overlapping libraries

| Concern | Libraries | Recommendation for the unified platform |
|---|---|---|
| Password hashing | `bcrypt` (root, unused) and `bcryptjs` (server) | Standardize on one library. Hashes are compatible (`$2a`/`$2b`), so this is INFERRED low risk. |
| JWT | `jose` (Next edge) and `jsonwebtoken` (Express) | Use one library and one key-management approach when moving to shared authentication |
| Excel | `exceljs` on both server and client | Keep, or centralize report generation server-side |
| Validation | `zod` (frontend), hand-written validators (server), `express-validator` (unused) | Share zod schemas between tiers |

## 6. Runtime and infrastructure dependencies

| Dependency | Required by | Notes |
|---|---|---|
| Node.js 20 | Both containers | `node:20-alpine` |
| PostgreSQL 15+ | CRM API | External to compose. The `public` schema is used. |
| MySQL (Inventory DB `myfi_inventory_db`) | `/api/inventory-monitoring` | External. The backend needs network access to the Inventory host. |
| Docker / docker-compose (Portainer inferred) | Deployment | Named volume `myfinet-crm-live_crm_server_uploads` (external) |
| Local persistent disk | Uploads | Not shared storage |
| OpenStreetMap Nominatim and tile servers | NAP map | Public services with usage policies. The proxy throttles to 1 req/s. |
| MSP-IVS (Inventory app) | Sidebar link, SSO consumer, API-key caller, unknown JO writer | See [API-INTEGRATIONS.md](API-INTEGRATIONS.md#7-cross-application-dependencies-summary) |
| IBAS billing system | Manual CSV exports | There is no API integration |

## 7. Unused configuration and code-level dependencies

All of these are CONFIRMED by grep:

- `server/config/supabase-database.js` (Supabase pool) is never imported.
- The `DB_TYPE`, `NEXTAUTH_URL`, and `NEXTAUTH_SECRET` environment variables are passed in but never read meaningfully. `next-auth` is not installed.
- `server/middleware/rateLimiter.js` is mostly unused. Only `passwordChangeRateLimiter` is imported.
- CSRF middleware and `ipWhitelist` are defined but not applied.
- `src/config/index.ts` defines `retryAttempts`, `validateEnvironment`, and `getCurrentEnvConfig`, which have no callers.
- `src/lib/cache-config.ts` defines `getCacheHeaders`, which is unused.

[← Back to README](README.md)
