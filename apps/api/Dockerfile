# Construir desde la raíz del repo:  docker build -f apps/api/Dockerfile .
FROM node:26-alpine AS build
WORKDIR /repo
RUN npm install -g pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@erp/api..."
COPY apps/api apps/api
COPY packages packages
RUN pnpm --filter @erp/api build

# La imagen final solo lleva el bundle y las migraciones; nada de node_modules.
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    MIGRATIONS_DIR=/app/migrations
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/packages/db/migrations ./migrations
COPY --from=build /repo/packages/db/data ./data
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# Migrar + semilla (idempotente) y luego arrancar.
CMD ["sh", "-c", "node --enable-source-maps dist/migrate.js && exec node --enable-source-maps dist/index.js"]
