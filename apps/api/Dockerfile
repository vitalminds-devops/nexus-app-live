# Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @nexus/shared build \
 && pnpm --filter @nexus/api build \
 && pnpm --filter @nexus/api deploy --prod /out

FROM node:24-slim
WORKDIR /app
COPY --from=build /out .
COPY --from=build /repo/apps/api/dist ./dist
USER node
EXPOSE 3000
# Apply pending migrations, then start.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
