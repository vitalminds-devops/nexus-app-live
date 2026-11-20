# Nexus

Multi-tenant, white-label operations platform for MSPs (internet service providers). It replaces two legacy systems: the CRM (`crm-nextjs`) and the Inventory system (MSP-IVS). Verifi is **out of scope** until further notice.

Read `docs/` before designing or building any module. The legacy audits describe what exists today. The decisions record what Nexus does instead.

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js (App Router, TypeScript) + shadcn/ui + Tailwind |
| Backend | NestJS (TypeScript) |
| Database | PostgreSQL + Prisma |
| Runtime | Docker / docker-compose |

## Structure

```
apps/
  web/                  Next.js UI. Talks to the API over HTTP only, never imports from apps/api.
  api/                  NestJS. One Nest module per domain under src/modules/.
    prisma/             schema.prisma + migrations (the only source of DB schema)
packages/
  shared/               Roles, permission constants, shared types/enums used by web AND api
docs/
  audit/crm/            Legacy CRM audit (frozen, do not edit)
  audit/inventory/      Legacy Inventory audit (frozen, do not edit)
  decisions/            One file per decision: NNNN-short-title.md
  plan/                 MIGRATION-PLAN.md, DATA-MAPPING.md
docker-compose.yml
```

## Core data model (centralized)

- **tenants**: one row per MSP. Name, branding, service area and plan types are data here, never code.
- **users**: one table for all tenants and all modules. Each user belongs to one tenant, except Super Administrators, who are platform-wide (no tenant).
- **job_orders**: one central table shared by sales, dispatch, BC and inventory. Every status change writes a row to a status-history table: who, when, from, to.

Primary keys are UUIDs. Every tenant-owned table has `tenant_id`, `created_at`, `updated_at`, `created_by`, `updated_by`.

## Roles

Defined once in `packages/shared` and as a Prisma enum. Never redefine them elsewhere.

| Role | Enum | Scope |
|---|---|---|
| Super Administrator | `SUPER_ADMIN` | All tenants, platform settings |
| Administrator | `ADMIN` | Own tenant: users, settings |
| Sales Support | `SALES_SUPPORT` | Own tenant |
| Dispatch | `DISPATCH` | Own tenant |
| BC Officer | `BC_OFFICER` | Own tenant |
| Technician | `TECHNICIAN` | Own tenant, own assigned job orders |
| Inventory Staff | `INVENTORY_STAFF` | Own tenant |

## Rules

- **No tenant name or brand in code.** No `if (tenant.name === 'X')`. Special access comes from a role or a tenant flag.
- **Every endpoint is guarded.** A global JWT guard plus a `@Roles()` decorator on every controller method. Public endpoints must be marked `@Public()` explicitly.
- **Tenant scoping in the API layer.** Every query on tenant-owned data filters by the caller's `tenant_id`, except for `SUPER_ADMIN`. Don't trust a `tenant_id` sent by the client.
- **Business rules are enforced on the server.** The UI may hide buttons, but the API must reject invalid status transitions and approvals on its own.
- **Schema changes only through `prisma migrate`.** No hand-run SQL, no `db push` against shared databases.
- **No hard deletes** of job orders, users, or financial records. Soft delete (`deleted_at`) instead.
- **Uploaded files are never served publicly.** Serve them through an authenticated endpoint.
- **No hardcoded secrets or fallback secrets.** Fail at startup if a required env var is missing.
- **Passwords:** bcrypt-hashed. The user must change their password on first login. Auth endpoints are rate-limited.
- Before porting a legacy feature, check its audit for listed defects (`docs/audit/*/TECHNICAL-DEBT.md`) and don't carry them over.
- Open architecture questions are answered in `docs/decisions/` before code is written for them.

## Git branches

| Branch | Purpose | Branches from | Merges into |
|---|---|---|---|
| `main` | Production (live). Every commit is deployable. | — | — |
| `staging` | Pre-production testing / UAT | — | `main` |
| `development` | Integration of finished work | — | `staging` |
| `feature/<short-name>` | New work, e.g. `feature/auth-login` | `development` | `development` |
| `bugfix/<short-name>` | Bug fixes, e.g. `bugfix/jo-number-race` | `development` | `development` |

- Never commit directly to `main`, `staging` or `development`. Changes reach them only through pull requests.
- Promotion is one way: `feature/*` / `bugfix/*` → `development` → `staging` → `main`.
- Branch names: lowercase, hyphens, no ticket-less names like `feature/fix`.
- Delete `feature/*` and `bugfix/*` branches after they are merged.

## Commands

To be added once the project is scaffolded.
