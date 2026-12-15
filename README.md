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

Abre http://localhost:5173 y entra con `ADMIN_EMAIL` / `ADMIN_PASSWORD` del `.env` (por defecto `admin@taller.local` / `admin12345`). Ese administrador se crea al arrancar la API solo si el taller todavía no tiene ninguno.

### Tests

`pnpm test` necesita Postgres corriendo (`pnpm db:up`): los tests de integración de la API recrean la base `erp_test` en cada corrida (configurable con `DATABASE_URL_TEST`; el nombre debe terminar en `_test`).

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

## Autenticación y roles

- **Better Auth** con correo y contraseña, montado en `/api/auth/*`. No hay registro público: un administrador crea las cuentas en **Usuarios**.
- Roles: `admin`, `reception`, `mechanic`, `cashier`. En la API se protegen rutas con `requireRole(...)` (`apps/api/src/middleware/auth.ts`); en la web, con `beforeLoad` de la ruta.
- Desactivar a un usuario cierra sus sesiones y le impide entrar. Un admin no puede desactivarse ni quitarse el rol a sí mismo.
- Los endpoints `/api/auth/admin/*` de Better Auth están bloqueados: la gestión de usuarios pasa por `/api/users`, que filtra por `workshop_id`.

## Clientes

- `/api/customers`: búsqueda paginada (`?q=&page=`), alta (`POST`) y edición (`PUT /:id`). Sin borrado: los clientes tendrán vehículos y órdenes.
- Todos los roles consultan; solo `admin`, `reception` y `cashier` dan de alta o editan.
- La búsqueda exige que cada palabra aparezca en nombre (sin acentos, con la extensión `unaccent`), correo, RFC o teléfono; un teléfono con espacios o guiones se busca por sus dígitos.
- El teléfono se guarda solo con dígitos; correo en minúsculas y RFC en mayúsculas. El esquema Zod (`packages/shared/src/customers.ts`) es idempotente: el front manda su salida ya normalizada y la API la vuelve a validar.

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
PUBLIC_URL=http://localhost:8080 BETTER_AUTH_SECRET=$(openssl rand -base64 32) \
ADMIN_EMAIL=admin@prueba.local ADMIN_PASSWORD=admin12345 \
POSTGRES_USER=erp POSTGRES_PASSWORD=secreto POSTGRES_DB=erp \
docker compose -p erp-prodtest -f docker-compose.prod.yml up -d
curl localhost:8080/api/health
```
