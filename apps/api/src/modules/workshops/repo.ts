import { type DbConn, eq, workshops } from '@erp/db'
import type { WorkshopAppearanceInput, WorkshopSettingsInput } from '@erp/shared'

/** Todo menos los bytes del logo, que solo se leen al servirlo o al armar el PDF. */
const columns = {
  id: workshops.id,
  name: workshops.name,
  address: workshops.address,
  phone: workshops.phone,
  email: workshops.email,
  rfc: workshops.rfc,
  legalName: workshops.legalName,
  taxRegime: workshops.taxRegime,
  postalCode: workshops.postalCode,
  laborRate: workshops.laborRate,
  quoteValidityDays: workshops.quoteValidityDays,
  quoteTerms: workshops.quoteTerms,
  logoUpdatedAt: workshops.logoUpdatedAt,
  brandColor: workshops.brandColor,
}

export function createWorkshopsRepo(db: DbConn) {
  return {
    async get(workshopId: string) {
      const [row] = await db.select(columns).from(workshops).where(eq(workshops.id, workshopId))
      return row ?? null
    },

    async update(workshopId: string, data: WorkshopSettingsInput | WorkshopAppearanceInput) {
      const [row] = await db.update(workshops).set(data).where(eq(workshops.id, workshopId)).returning(columns)
      return row ?? null
    },

    async getLogo(workshopId: string) {
      const [row] = await db
        .select({ data: workshops.logo, mimeType: workshops.logoMimeType, updatedAt: workshops.logoUpdatedAt })
        .from(workshops)
        .where(eq(workshops.id, workshopId))
      return row?.data && row.mimeType ? { data: row.data, mimeType: row.mimeType, updatedAt: row.updatedAt } : null
    },

    async setLogo(workshopId: string, logo: { data: Buffer; mimeType: string } | null) {
      await db
        .update(workshops)
        .set({ logo: logo?.data ?? null, logoMimeType: logo?.mimeType ?? null, logoUpdatedAt: logo ? new Date() : null })
        .where(eq(workshops.id, workshopId))
    },
  }
}

export type WorkshopsRepo = ReturnType<typeof createWorkshopsRepo>
export type WorkshopRow = NonNullable<Awaited<ReturnType<WorkshopsRepo['get']>>>
