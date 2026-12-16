# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @nexus/shared --filter @nexus/verifi-shared build \
 && pnpm --filter @nexus/web build

FROM node:24-slim
WORKDIR /repo
COPY --from=build /repo .
USER node
EXPOSE 3001
CMD ["node", "apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "--port", "3001"]
