# Construir desde la raíz del repo:  docker build -f apps/web/Dockerfile .
FROM node:26-alpine AS build
WORKDIR /repo
RUN npm install -g pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@erp/web..."
COPY apps/web apps/web
COPY packages/shared packages/shared
RUN pnpm --filter @erp/web build

# Caddy sirve el build estático y hace proxy de /api a Hono, con HTTPS automático.
FROM caddy:2-alpine
COPY apps/web/deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
