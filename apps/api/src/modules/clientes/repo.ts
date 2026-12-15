import { and, asc, clientes, count, type Db, eq, ilike, like, or, sql } from '@erp/db'
import type { ClienteInput } from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escaparLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/** Dígitos del texto si parece (parte de) un teléfono: "55 1234-56" → "55123456". */
function digitosDeTelefono(texto: string) {
  const digitos = texto.replace(/\D/g, '')
  return /^[\d\s().+-]+$/.test(texto) && digitos.length >= 3 ? digitos : null
}

/**
 * Cada palabra de la búsqueda debe aparecer en el nombre (sin importar acentos),
 * el correo, el RFC o el teléfono. "juan perez" encuentra "Juan Carlos Pérez".
 * Si toda la búsqueda parece un teléfono ("55 1234 56"), se buscan sus dígitos juntos.
 */
function filtroBusqueda(q: string) {
  const terminos = q.split(/\s+/).filter(Boolean).slice(0, 6)
  const porTerminos = and(
    ...terminos.map((t) => {
      const patron = `%${escaparLike(t)}%`
      const digitos = digitosDeTelefono(t)
      return or(
        sql`unaccent(${clientes.nombre}) ilike unaccent(${patron})`,
        ilike(clientes.email, patron),
        ilike(clientes.rfc, patron),
        digitos ? like(clientes.telefono, `%${digitos}%`) : undefined,
      )
    }),
  )
  const telefono = digitosDeTelefono(q)
  return telefono ? or(like(clientes.telefono, `%${telefono}%`), porTerminos) : porTerminos
}

export function createClientesRepo(db: Db) {
  return {
    async buscar(tallerId: string, { q, limite, desde }: { q?: string; limite: number; desde: number }) {
      const filtro = and(eq(clientes.tallerId, tallerId), q ? filtroBusqueda(q) : undefined)
      const [items, [total]] = await Promise.all([
        db.select().from(clientes).where(filtro).orderBy(asc(clientes.nombre), asc(clientes.id)).limit(limite).offset(desde),
        db.select({ n: count() }).from(clientes).where(filtro),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async obtener(tallerId: string, id: string) {
      const [fila] = await db
        .select()
        .from(clientes)
        .where(and(eq(clientes.tallerId, tallerId), eq(clientes.id, id)))
      return fila ?? null
    },

    async crear(tallerId: string, datos: ClienteInput) {
      const [fila] = await db
        .insert(clientes)
        .values({ ...datos, tallerId })
        .returning()
      return fila!
    },

    async actualizar(tallerId: string, id: string, datos: ClienteInput) {
      const [fila] = await db
        .update(clientes)
        .set(datos)
        .where(and(eq(clientes.tallerId, tallerId), eq(clientes.id, id)))
        .returning()
      return fila ?? null
    },
  }
}

export type ClientesRepo = ReturnType<typeof createClientesRepo>
