import { LOGO_MAX_BYTES, type Workshop, type WorkshopAppearanceInput, type WorkshopSettingsInput } from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { WorkshopRow, WorkshopsRepo } from './repo.ts'

type Actor = Pick<SessionUser, 'workshopId'>

const toWorkshop = (r: WorkshopRow): Workshop => ({ ...r })

/** Tipo real de la imagen por sus primeros bytes (no se confía en el Content-Type). */
function imageType(data: Buffer): 'image/png' | 'image/jpeg' | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg'
  return null
}

export function createWorkshopsService({ repo }: { repo: WorkshopsRepo }) {
  return {
    async get(actor: Actor) {
      const row = await repo.get(actor.workshopId)
      if (!row) throw notFound('Taller')
      return toWorkshop(row)
    },

    async update(actor: Actor, data: WorkshopSettingsInput | WorkshopAppearanceInput) {
      const row = await repo.update(actor.workshopId, data)
      if (!row) throw notFound('Taller')
      return toWorkshop(row)
    },

    /** Logo del taller, o null si no tiene. Lo usa también el PDF de la cotización. */
    getLogo(actor: Actor) {
      return repo.getLogo(actor.workshopId)
    },

    async setLogo(actor: Actor, data: Buffer) {
      if (data.length === 0) throw new BusinessError(400, 'Elige una imagen')
      if (data.length > LOGO_MAX_BYTES) throw new BusinessError(413, 'El logo debe pesar máximo 1 MB')
      const mimeType = imageType(data)
      if (!mimeType) throw new BusinessError(415, 'El logo debe ser PNG o JPG')
      await repo.setLogo(actor.workshopId, { data, mimeType })
      return this.get(actor)
    },

    async removeLogo(actor: Actor) {
      await repo.setLogo(actor.workshopId, null)
      return this.get(actor)
    },
  }
}

export type WorkshopsService = ReturnType<typeof createWorkshopsService>
