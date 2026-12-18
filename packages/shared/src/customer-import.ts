import { z } from 'zod'

/**
 * Importación de clientes desde el CSV del sistema anterior. El navegador manda
 * cada renglón con las columnas tal como vienen (por nombre de encabezado) y la
 * API los limpia con `cleanCustomerRow`, así la limpieza vive en un solo lugar.
 */

/** Encabezados que se leen del CSV; los demás se ignoran. */
export const CUSTOMER_IMPORT_COLUMNS = {
  name: 'Nombre del cliente',
  rfc: 'RFC',
  phone: 'Móvil',
  email: 'Email',
  paymentTerm: 'Término de pago',
  priceList: 'Lista de precios - Nombre de la lista',
  street: 'Domicilio calle',
  number: 'Domicilio número exterior',
  locality: 'Domicilio localidad',
} as const

/** Renglón crudo: encabezado → texto. */
export const customerImportRowSchema = z.record(z.string(), z.string().nullable().optional())
export type CustomerImportRow = z.infer<typeof customerImportRowSchema>

export const importCustomersSchema = z.object({ rows: customerImportRowSchema.array().min(1, 'El archivo no tiene renglones').max(5000, 'Máximo 5000 renglones') })
export type ImportCustomersInput = z.output<typeof importCustomersSchema>

export const customerImportResultSchema = z.object({
  imported: z.number().int(),
  /** Ya existían (mismo RFC o mismo nombre): no se duplican. */
  skipped: z.array(z.object({ row: z.number().int(), message: z.string() })),
  /** Se importaron, pero algo se dejó fuera o se pasó a notas. */
  warnings: z.array(z.object({ row: z.number().int(), message: z.string() })),
  errors: z.array(z.object({ row: z.number().int(), message: z.string() })),
})
export type CustomerImportResult = z.infer<typeof customerImportResultSchema>

/** RFC genérico de público en general: lo comparten muchos clientes, no identifica a nadie. */
export const GENERIC_RFC = 'XAXX010101000'
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/

/** Mayúsculas, sin acentos ni espacios repetidos: clave para detectar clientes repetidos. */
export const customerNameKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()

export type CleanCustomer = {
  name: string
  phone: string
  email: string | null
  rfc: string | null
  address: string | null
  notes: string | null
  /** Nombre de la lista de precios pedida (la API la busca en el catálogo). */
  priceListName: string | null
}

const cell = (row: CustomerImportRow, key: keyof typeof CUSTOMER_IMPORT_COLUMNS) =>
  (row[CUSTOMER_IMPORT_COLUMNS[key]] ?? '').replace(/\s+/g, ' ').trim()

/**
 * Limpia un renglón. Lo que no es válido no se pierde: pasa a las notas y se avisa.
 * Devuelve `null` si no hay nombre (el renglón no se puede importar).
 */
export function cleanCustomerRow(row: CustomerImportRow): { customer: CleanCustomer; warnings: string[] } | null {
  const name = cell(row, 'name')
  if (name.length < 2) return null
  const warnings: string[] = []
  const notes: string[] = []

  // Teléfono: solo dígitos, 10 a 15. Si no, queda vacío y el original va a notas.
  const rawPhone = cell(row, 'phone')
  const digits = rawPhone.replace(/\D/g, '')
  let phone = ''
  if (rawPhone) {
    if (/^\d{10,15}$/.test(digits)) phone = (rawPhone.startsWith('+') ? '+' : '') + digits
    else {
      notes.push(`Teléfono original: ${rawPhone}`)
      warnings.push(`Teléfono “${rawPhone}” incompleto: se pasó a notas`)
    }
  }

  // Correo: si vienen varios, el primero válido es el correo y los demás van a notas.
  const emails = cell(row, 'email')
    .split(/[,;\s]+/)
    .map((e) => e.toLowerCase())
    .filter(Boolean)
  const validEmails = emails.filter((e) => z.email().safeParse(e).success)
  const email = validEmails[0] ?? null
  if (validEmails.length > 1) notes.push(`Otros correos: ${validEmails.slice(1).join(', ')}`)
  if (emails.length > validEmails.length) {
    const bad = emails.filter((e) => !validEmails.includes(e)).join(', ')
    notes.push(`Correo inválido: ${bad}`)
    warnings.push(`Correo “${bad}” inválido: se pasó a notas`)
  }

  // RFC: el genérico de público en general se conserva; uno mal escrito va a notas.
  const rawRfc = cell(row, 'rfc').replace(/\s/g, '').toUpperCase()
  let rfc: string | null = null
  if (rawRfc) {
    if (RFC.test(rawRfc)) rfc = rawRfc
    else {
      notes.push(`RFC original: ${rawRfc}`)
      warnings.push(`RFC “${rawRfc}” inválido: se pasó a notas`)
    }
  }

  // Dirección: calle número, localidad.
  const street = cell(row, 'street')
  const number = cell(row, 'number').replace(/^sn$/i, 'S/N')
  const locality = cell(row, 'locality')
  const address = [[street, number].filter(Boolean).join(' '), locality].filter(Boolean).join(', ').slice(0, 300) || null

  // El sistema anterior tenía términos de pago; aquí aún no existen: se conservan en notas.
  const term = cell(row, 'paymentTerm')
  if (term && !/^pago inmediato$/i.test(term)) notes.push(`Término de pago: ${term}`)

  return {
    customer: {
      name: name.slice(0, 150),
      phone,
      email,
      rfc,
      address,
      notes: notes.join('\n').slice(0, 1000) || null,
      priceListName: cell(row, 'priceList') || null,
    },
    warnings,
  }
}
