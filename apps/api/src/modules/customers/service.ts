import type { CustomerRow } from '@erp/db'
import {
  cleanCustomerRow,
  customerInputSchema,
  customerNameKey,
  type CustomerImportResult,
  type ImportCustomersInput,
  GENERIC_RFC,
  type InvoiceReceiver,
  type SearchCustomersInput,
  type Customer,
  CUSTOMERS_PER_PAGE,
  type CustomerInput,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { CustomersRepo } from './repo.ts'

function toCustomer(f: CustomerRow): Customer {
  return {
    id: f.id,
    name: f.name,
    phone: f.phone,
    email: f.email,
    rfc: f.rfc,
    address: f.address,
    notes: f.notes,
    priceListId: f.priceListId,
    legalName: f.legalName,
    taxRegime: f.taxRegime,
    postalCode: f.postalCode,
    cfdiUse: f.cfdiUse,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }
}

const importedCustomerSchema = customerInputSchema.omit({ phone: true })

type Deps = {
  repo: CustomersRepo
  /** Listas de precios del taller (módulo de inventario), para validar la del cliente. */
  priceLists: (actor: SessionUser) => Promise<{ id: string; name: string }[]>
}

export function createCustomersService({ repo, priceLists }: Deps) {
  async function checkPriceList(actor: SessionUser, data: CustomerInput) {
    if (data.priceListId && !(await priceLists(actor)).some((l) => l.id === data.priceListId)) {
      throw new BusinessError(400, 'Lista de precios no encontrada', { priceListId: ['Lista de precios no encontrada'] })
    }
  }

  return {
    async search(actor: SessionUser, { q, page = 1 }: SearchCustomersInput) {
      const perPage = CUSTOMERS_PER_PAGE
      const { items, total } = await repo.search(actor.workshopId, {
        q: q || undefined,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: items.map(toCustomer), total, page, perPage }
    },

    /** Lo usarán otros módulos (vehículos, órdenes) para validar que el cliente existe. */
    async get(actor: Pick<SessionUser, 'workshopId'>, id: string) {
      const row = await repo.get(actor.workshopId, id)
      if (!row) throw notFound('Cliente')
      return toCustomer(row)
    },

    /** Varios clientes por id (para mostrar el dueño en listas de otros módulos). Ignora los que no existen. */
    async getMany(actor: Pick<SessionUser, 'workshopId'>, ids: string[]) {
      const rows = await repo.getMany(actor.workshopId, [...new Set(ids)])
      return rows.map(toCustomer)
    },

    /** Clientes por nombre normalizado (sin acentos ni mayúsculas): para ligar archivos importados. Nombre repetido = varios ids. */
    async idsByName(actor: Pick<SessionUser, 'workshopId'>) {
      const byName = new Map<string, string[]>()
      for (const c of await repo.identities(actor.workshopId)) {
        const key = customerNameKey(c.name)
        byName.set(key, [...(byName.get(key) ?? []), c.id])
      }
      return byName
    },

    /** Ids de los clientes que coinciden con la búsqueda (para que otros módulos filtren por cliente). */
    async searchIds(actor: Pick<SessionUser, 'workshopId'>, q: string, limit: number) {
      return repo.searchIds(actor.workshopId, q, limit)
    },

    async create(actor: SessionUser, data: CustomerInput) {
      await checkPriceList(actor, data)
      return toCustomer(await repo.create(actor.workshopId, data))
    },

    /**
     * Importa clientes del CSV del sistema anterior. Es seguro repetirlo: el que ya
     * existe (mismo RFC, salvo el genérico, o mismo nombre) se omite. Cada renglón
     * es independiente: uno con error no detiene a los demás.
     */
    async importMany(actor: SessionUser, { rows }: ImportCustomersInput): Promise<CustomerImportResult> {
      const result: CustomerImportResult = { imported: 0, skipped: [], warnings: [], errors: [] }
      const lists = new Map((await priceLists(actor)).map((l) => [customerNameKey(l.name), l.id]))
      const existing = await repo.identities(actor.workshopId)
      const names = new Set(existing.map((c) => customerNameKey(c.name)))
      const rfcs = new Set(existing.flatMap((c) => (c.rfc && c.rfc !== GENERIC_RFC ? [c.rfc] : [])))
      const missingLists = new Set<string>()

      for (const [i, raw] of rows.entries()) {
        const row = i + 2 // renglón en el archivo (el 1 es el encabezado)
        const cleaned = cleanCustomerRow(raw)
        if (!cleaned) {
          result.errors.push({ row, message: 'Falta el nombre del cliente' })
          continue
        }
        const { customer, warnings } = cleaned
        const key = customerNameKey(customer.name)
        if (names.has(key) || (customer.rfc && customer.rfc !== GENERIC_RFC && rfcs.has(customer.rfc))) {
          result.skipped.push({ row, message: `${customer.name}: ya existe` })
          continue
        }
        const priceListId = customer.priceListName ? (lists.get(customerNameKey(customer.priceListName)) ?? null) : null
        if (customer.priceListName && !priceListId) missingLists.add(customer.priceListName)

        // phone puede quedar vacío: el formulario lo pedirá la primera vez que se edite el cliente.
        const { phone, priceListName: _list, ...rest } = customer
        const parsed = importedCustomerSchema.safeParse({ ...rest, priceListId })
        if (!parsed.success) {
          result.errors.push({ row, message: `${customer.name}: ${parsed.error.issues[0]?.message ?? 'datos inválidos'}` })
          continue
        }
        await repo.create(actor.workshopId, { ...parsed.data, phone })
        names.add(key)
        if (customer.rfc && customer.rfc !== GENERIC_RFC) rfcs.add(customer.rfc)
        result.imported++
        for (const message of warnings) result.warnings.push({ row, message: `${customer.name}: ${message}` })
      }
      for (const name of missingLists) {
        result.warnings.push({ row: 0, message: `La lista de precios “${name}” no existe en el taller: esos clientes quedaron con la lista del taller` })
      }
      return result
    },

    /** Guarda los datos con que se le facturó, para no volver a pedirlos. */
    async saveTaxData(actor: SessionUser, id: string, data: InvoiceReceiver) {
      // El RFC genérico no es de nadie: no reemplaza los datos del cliente.
      if (data.rfc === GENERIC_RFC) return
      await repo.setTaxData(actor.workshopId, id, data)
    },

    /** Guarda el correo al que se le mandó algo, si no tenía uno. */
    async saveEmail(actor: SessionUser, id: string, email: string) {
      await repo.fillEmail(actor.workshopId, id, email)
    },

    async update(actor: SessionUser, id: string, data: CustomerInput) {
      await checkPriceList(actor, data)
      const row = await repo.update(actor.workshopId, id, data)
      if (!row) throw notFound('Cliente')
      return toCustomer(row)
    },
  }
}

export type CustomersService = ReturnType<typeof createCustomersService>
