# ERP Taller Mecánico

ERP web para administrar un taller mecánico. Contexto, arquitectura y reglas en [`CLAUDE.md`](./CLAUDE.md).

## Requisitos

- Node.js 26 (`.nvmrc`)
- pnpm 12 — `npm install -g pnpm@12.29.0`
- Docker con Docker Compose

## Desarrollo local

```bash
cp .env.example .env      # una sola vez
pnpm install
pnpm db:up                # Postgres en Docker (localhost:5432)
pnpm db:migrate           # migraciones + taller semilla
pnpm dev                  # API en :3000, web en http://localhost:5173
```

Vite hace proxy de `/api` a la API, así que la web siempre llama a rutas relativas (`/api/...`).

| Comando | Qué hace |
|---|---|
| `pnpm dev` | API (tsx watch) + web (Vite) en paralelo |
| `pnpm typecheck` | `tsc` en todos los paquetes |
| `pnpm test` | Vitest en todos los paquetes |
| `pnpm build` | Bundle de la API (esbuild) y build de la web (Vite) |
| `pnpm db:generate` | Genera una migración a partir de cambios en `packages/db/src/schema` |
| `pnpm db:migrate` | Aplica migraciones pendientes y la semilla (idempotente) |
| `pnpm db:down` | Detiene Postgres local |

## Estructura

```
apps/
  api/        Hono. src/modules/<modulo>/ — routes, service, repo
  web/        React + Vite. src/features/<feature>/
packages/
  db/         Esquema Drizzle, migraciones, cliente, semilla
  shared/     Esquemas Zod y constantes compartidos front/back
```

Los paquetes del workspace exportan TypeScript directamente (sin paso de build); la API se empaqueta con esbuild para producción.

## Producción

`docker-compose.prod.yml` levanta tres servicios:

- **caddy** — imagen de `apps/web/Dockerfile`: sirve el build de Vite, hace proxy de `/api` y obtiene HTTPS automático para `DOMAIN`.
- **api** — imagen de `apps/api/Dockerfile`: al arrancar aplica migraciones + semilla y luego levanta Hono.
- **postgres** — con volumen persistente.

Prueba local del stack de producción (sin TLS, en el puerto 8080):

```bash
docker build -f apps/api/Dockerfile -t erp-taller-api:local .
docker build -f apps/web/Dockerfile -t erp-taller-web:local .
DOMAIN=:80 HTTP_PORT=8080 HTTPS_PORT=8443 \
POSTGRES_USER=erp POSTGRES_PASSWORD=secreto POSTGRES_DB=erp \
docker compose -p erp-prodtest -f docker-compose.prod.yml up -d
curl localhost:8080/api/health
```
