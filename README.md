# Nexus

A multi-tenant, white-label operations platform for MSPs. It replaces the legacy CRM and Inventory systems.

| Path | What |
|---|---|
| `apps/api` | NestJS API + Prisma (PostgreSQL), port 3000 |
| `apps/web` | Next.js web app, port 3001 |
| `packages/shared` | Roles and types shared by api and web |
| `docs/` | Audits, decisions, plans and the design system. Read these before building a module. |

## Requirements

- Node 24
- pnpm (`corepack enable` installs the version pinned in `package.json`)
- Docker, for PostgreSQL and MinIO (or install them yourself)

## Option A: run everything in Docker

1. Create a `.env` file in the repo root:

   ```env
   POSTGRES_PASSWORD=change-me
   MINIO_ROOT_USER=nexus
   MINIO_ROOT_PASSWORD=change-me-too
   JWT_SECRET=          # at least 32 bytes: openssl rand -base64 48
   ```

2. Start the stack. The API applies migrations when it starts.

   ```bash
   docker compose up --build
   ```

3. Create the first Super Administrator (do this once):

   ```bash
   docker compose exec -e SUPER_ADMIN_EMAIL=you@example.com -e SUPER_ADMIN_PASSWORD='Temp-pass-123' \
     api node dist/scripts/create-super-admin.js
   ```

4. Open http://localhost:3001 and log in. You will be asked to change the password.

The MinIO console is at http://localhost:9001.

## Option B: local development (hot reload)

1. Install dependencies and build the shared package:

   ```bash
   pnpm install
   pnpm --filter @nexus/shared build
   ```

2. Start PostgreSQL and MinIO. To use Docker for them, create the root `.env` from Option A and run:

   ```bash
   docker compose up -d db minio minio-init
   ```

3. Create the env files:

   ```bash
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```

   In `apps/api/.env`:
   - `DATABASE_URL`: point it at your database. With the Docker database, use `postgresql://nexus:<POSTGRES_PASSWORD>@localhost:5432/nexus`.
   - `JWT_SECRET`: at least 32 bytes (`openssl rand -base64 48`).
   - `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`: the MinIO root user and password. To skip MinIO, set `UPLOADS_DIR=./uploads` instead.

   The API exits on startup if a required value is missing.

4. Generate the Prisma client and apply the migrations:

   ```bash
   pnpm --filter @nexus/api db:generate
   pnpm --filter @nexus/api db:migrate
   ```

5. Create the first Super Administrator (do this once):

   ```bash
   pnpm --filter @nexus/api build
   cd apps/api
   SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PASSWORD='Temp-pass-123' \
     node --env-file=.env dist/scripts/create-super-admin.js
   ```

6. Run the API and the web app in two terminals:

   ```bash
   pnpm --filter @nexus/api start:dev   # http://localhost:3000
   pnpm --filter @nexus/web dev         # http://localhost:3001
   ```

## Checks

CI runs these, and they must pass before you push to `main`:

```bash
pnpm lint && pnpm typecheck && pnpm test
```

API end-to-end tests run against `TEST_DATABASE_URL`. **Use a separate database: the tests truncate it.**

```bash
pnpm test:e2e
```

## Database changes

Change the schema only by editing `apps/api/prisma/schema.prisma` and running `pnpm --filter @nexus/api db:migrate`. Use this on a dev database only. Deployed environments run `prisma migrate deploy`.

## Git workflow

The repo is trunk-based: commit to `main`, or merge in a short-lived branch. Production releases are `vMAJOR.MINOR.PATCH` tags. See `CLAUDE.md` for the full project rules.
