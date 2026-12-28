import { LOGO_MAX_BYTES, type Workshop, type WorkshopAppearanceInput, type WorkshopSettingsInput } from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import { imageType } from '../../lib/images.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { WorkshopRow, WorkshopsRepo } from './repo.ts'

type Actor = Pick<SessionUser, 'workshopId'>

const toWorkshop = (r: WorkshopRow): Workshop => ({ ...r })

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
