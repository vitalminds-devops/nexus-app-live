# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @nexus/shared build \
 && pnpm --filter @nexus/web build

FROM node:24-slim
WORKDIR /repo
COPY --from=build /repo .
USER node
EXPOSE 3001
CMD ["pnpm", "--filter", "@nexus/web", "start"]
