import { LOGO_MAX_BYTES, workshopAppearanceSchema, workshopSettingsSchema } from '@erp/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission, requireSession } from '../../middleware/auth.ts'
import type { WorkshopsService } from './service.ts'

/** Todos leen los datos del taller (la tarifa se propone al capturar partidas); solo el admin los cambia. */
const admin = requirePermission('workshop.manage')

export function workshopRoutes(service: WorkshopsService) {
  return new Hono<AuthedEnv>()
    .use(requireSession)
    .get('/', async (c) => c.json(await service.get(c.var.user)))
    .put('/', admin, validate('json', workshopSettingsSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('json'))),
    )
    /** Color de marca; aparte de los datos para guardarse sin tocar el formulario. */
    .put('/appearance', admin, validate('json', workshopAppearanceSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('json'))),
    )
    .get('/logo', async (c) => {
      const logo = await service.getLogo(c.var.user)
      if (!logo) return c.json({ error: 'El taller no tiene logo' }, 404)
      return c.body(new Uint8Array(logo.data), 200, {
        'content-type': logo.mimeType,
        // La URL lleva ?v=<fecha del logo>, así que se puede guardar en caché.
        'cache-control': 'private, max-age=31536000, immutable',
      })
    })
    .put(
      '/logo',
      admin,
      bodyLimit({
        maxSize: LOGO_MAX_BYTES,
        onError: (c) => c.json({ error: 'El logo debe pesar máximo 1 MB' }, 413),
      }),
      async (c) => c.json(await service.setLogo(c.var.user, Buffer.from(await c.req.arrayBuffer()))),
    )
    .delete('/logo', admin, async (c) => c.json(await service.removeLogo(c.var.user)))
}
