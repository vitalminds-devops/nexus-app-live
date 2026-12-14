# Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:24-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

FROM base AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @nexus/shared --filter @nexus/verifi-shared build \
 && pnpm --filter @nexus/api build \
 && pnpm --filter @nexus/api deploy --prod /out

FROM base
WORKDIR /app
COPY --from=build /out .
COPY --from=build /repo/apps/api/dist ./dist
# VeriFi guideline reference images: private, served only through GET /verifi/guidelines/:image.
COPY --from=build /repo/apps/api/resources ./resources
USER node
EXPOSE 3000
# Apply pending migrations, then start.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
