# Nexus

Multi-tenant, white-label operations platform for MSPs (internet service providers). It replaces two legacy systems: the CRM (`crm-nextjs`) and the Inventory system (MSP-IVS). VeriFi (installation photo verification) is rebuilt inside Nexus as `apps/api/src/verifi` and the `/verifi` web area, following `docs/verifi/verifi-rebuild.md` as adjusted by `docs/decisions/0013-verifi-module.md`.

Read `docs/` before designing or building any module; web screens follow `docs/design/DESIGN-SYSTEM.md` and `docs/plan/WEB-UI.md`. The legacy audits describe what exists today. The decisions record what Nexus does instead.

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
  plan/                 MIGRATION-PLAN.md, DATA-MAPPING.md, WEB-UI.md
  design/               DESIGN-SYSTEM.md (tokens, components, layouts for apps/web)
  ui-mockup/, logo/     Reference mockups and platform logos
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
| Sales Agent | `SALES_AGENT` | Own tenant, own leads and job orders |
| Dispatch | `DISPATCH` | Own tenant |
| BC Officer | `BC_OFFICER` | Own tenant |
| Technician | `TECHNICIAN` | Own tenant, own assigned job orders |
| Inventory Staff | `INVENTORY_STAFF` | Own tenant |
| Viewer | `VIEWER` | Own tenant, read-only |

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

## UI and verification policy

Permanent rules for `apps/web`; the detail is in [DESIGN-SYSTEM.md § 12](docs/design/DESIGN-SYSTEM.md#12-permanent-ui-governance).

- **Official shadcn Radix Nova only.** No replacement primitives, duplicate equivalents, alias wrappers or competing UI kits. Never edit `apps/web/src/components/ui/*`. Adapt with props, variants, compositions or `globals.css` tokens. Radix and Base UI are imported only inside `ui/`.
- **Provenance.** `apps/web/components.provenance.json` is the pinned baseline of registry and generated hashes. Add or upgrade a primitive only by the documented procedure, with the manifest in the same commit.
- **Enforced.** `pnpm test:governance` (provenance, unapproved dependencies and UI kits, duplicate primitives, native controls, hard-coded colours) runs in CI. Exceptions live only in `apps/web/ui-governance.json`: one file, one rule, a count, a reason, owner approval. Never add or widen one yourself, never disable a check inline, never edit a hash to make it pass.
- **Escalate** to the owner: a primitive modification, a new exception, a new UI dependency, a new major navigation or workflow change.
- **Frontend evidence.** A change to UI behavior is verified in a real browser (Playwright) against the isolated test API, in light and dark, with keyboard and focus checked and the screenshots inspected.
- **Backend evidence.** Permissions, tenant isolation, business rules and transactions are proved by Vitest and PostgreSQL tests (`pnpm test:e2e`), not mocks.
- **Process.** Use the Superpowers skills (plan, test first, systematic debugging, verification before completion) and get an independent review with fresh context before merge. Record real results only.

## Git workflow (trunk-based)

- `main` is the only long-lived branch. Commit to it directly, or use a short-lived branch (a day or two) and merge it back.
- Keep `main` working: lint, typecheck and tests must pass before pushing.
- An owner-authorized pull request merge into `main` constitutes final owner approval. A separate review or approval comment is optional. Verify mandatory quality gates on the merged revision. Stop and report evidence of an unauthorized merge or a failed mandatory gate. Outstanding verification and approved scope restrictions still apply. Agents must never automatically merge their own pull requests.
- Every push to `main` deploys to staging (once CI/CD exists).
- Production releases are tags: `vMAJOR.MINOR.PATCH` (e.g. `v0.1.0`) on a commit that passed staging. Hotfixes: fix on `main`, tag a new patch version.
- No `staging`, `development` or other long-lived branches.

## Progress reporting

Update the [Nexus progress report](docs/plan/PROGRESS-REPORT.md) in the same commit or pull request as each meaningful milestone. This includes delivery of a phase or major workflow, completion of a staging rehearsal, a launch or release, and decisions that change launch scope, readiness or the next milestone. Update the status date, summarize what changed and what was verified, and record remaining launch work and next steps. Link the relevant evidence when available. Results that arrive after a PR's last commit (hosted checks, the owner's merge, the post-merge `main` check) go into a docs-only follow-up PR. Record only results you have verified.

## Commands

pnpm workspace, Node 24. Env: copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`.

```bash
pnpm install
pnpm --filter @nexus/shared --filter @nexus/verifi-shared build  # shared packages must be built before api/web typecheck
pnpm --filter @nexus/api db:generate     # Prisma client into apps/api/src/generated (gitignored)
pnpm lint && pnpm typecheck && pnpm test # what CI runs, plus:
pnpm test:governance                     # UI policy checks and their fixture tests (offline)
pnpm test:e2e                            # API e2e against TEST_DATABASE_URL (truncates it)
pnpm test:browser                        # warehouse browser tests (Playwright) against TEST_DATABASE_URL
pnpm --filter @nexus/api db:migrate      # create/apply a migration (dev DB only)
pnpm --filter @nexus/api start:dev       # API on :3000
pnpm --filter @nexus/web dev             # web on :3001
docker compose up                        # db, minio, api, web (needs .env with secrets)
```

The API is ESM (relative imports end in `.js`) and tests use Vitest.
