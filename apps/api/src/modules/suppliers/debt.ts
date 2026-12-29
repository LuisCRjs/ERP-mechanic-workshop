import { formatMoney, fromHundredths, type PayableKind, toHundredths } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { DocumentAllocation, SuppliersRepo } from './repo.ts'

/**
 * Factura por pagar: una entrada (módulo `inventory`) o un gasto (módulo
 * `expenses`) a crédito, vigente, con lo que se debe pagar por ella.
 */
export type CreditDocument = {
  kind: PayableKind
  documentId: string
  documentNumber: number
  supplierId: string
  supplierInvoice: string | null
  date: string
  dueOn: string
  total: string
}
export type DocumentRef = { kind: PayableKind; id: string }

/** Facturas a crédito de un módulo: de un proveedor o por id. */
export type CreditSource = (actor: SessionUser, opts: { supplierId?: string; ids?: string[] }) => Promise<CreditDocument[]>

export const refKey = (kind: PayableKind, id: string) => `${kind}:${id}`

type AllocationInput = { kind: PayableKind; documentId: string; amount: string }

const fieldError = (field: string, message: string) => new BusinessError(400, message, { [field]: [message] })

/**
 * Lo que se le debe a los proveedores, sobre la conexión que se le dé. Abonar a
 * una factura y cancelarla (o editarla) bloquean lo mismo: al proveedor. Por eso
 * no se puede pagar una factura mientras alguien la cancela, ni al revés.
 *
 * El proveedor se bloquea siempre antes que la entrada o el gasto: al abonar,
 * la llave foránea toca el documento, y en el orden contrario se trabarían.
 */
export function createSupplierDebt(repo: SuppliersRepo, sources: Record<PayableKind, CreditSource>) {
  async function creditDocuments(actor: SessionUser, { supplierId, refs }: { supplierId?: string; refs?: DocumentRef[] }) {
    const from = async (kind: PayableKind) => {
      const ids = refs?.filter((r) => r.kind === kind).map((r) => r.id)
      return ids?.length === 0 ? [] : sources[kind](actor, { supplierId, ids })
    }
    return (await Promise.all([from('receipt'), from('expense')])).flat()
  }

  /** Lo abonado a cada documento por `kind:id`: en pagos vigentes y en notas de crédito vigentes, en centésimas. */
  async function settledBy(workshopId: string, refs: DocumentRef[]) {
    const ids = (kind: PayableKind) => refs.filter((r) => r.kind === kind).map((r) => r.id)
    const [paidReceipts, paidExpenses, creditedReceipts, creditedExpenses] = await Promise.all([
      repo.paidByDocument(workshopId, 'receipt', ids('receipt')),
      repo.paidByDocument(workshopId, 'expense', ids('expense')),
      repo.creditedByDocument(workshopId, 'receipt', ids('receipt')),
      repo.creditedByDocument(workshopId, 'expense', ids('expense')),
    ])
    const byKey = (kind: PayableKind, map: Map<string, string>) => [...map].map(([id, v]) => [refKey(kind, id), toHundredths(v)] as const)
    const paid = new Map([...byKey('receipt', paidReceipts), ...byKey('expense', paidExpenses)])
    const credited = new Map([...byKey('receipt', creditedReceipts), ...byKey('expense', creditedExpenses)])
    return {
      paid: (key: string) => paid.get(key) ?? 0,
      credited: (key: string) => credited.get(key) ?? 0,
      /** Pagado + notas de crédito. */
      settled: (key: string) => (paid.get(key) ?? 0) + (credited.get(key) ?? 0),
    }
  }

  async function lockSupplier(actor: SessionUser, supplierId: string) {
    const supplier = await repo.get(actor.workshopId, supplierId, { lock: true })
    if (!supplier) throw fieldError('supplierId', 'Proveedor no encontrado')
    return supplier
  }

  /** Lo abonado a una entrada o un gasto en pagos y notas de crédito vigentes ("0.00" si nada). */
  async function paidFor(actor: SessionUser, kind: PayableKind, id: string) {
    return fromHundredths((await settledBy(actor.workshopId, [{ kind, id }])).settled(refKey(kind, id)))
  }

  return {
    creditDocuments,
    settledBy,
    paidFor,
    lockSupplier,

    /**
     * Para cancelar o editar un documento: true si ya tiene abonos. Hasta que
     * termine la transacción nadie puede abonarle. Se llama antes de bloquear
     * el documento.
     */
    async lockSettled(actor: SessionUser, supplierId: string, kind: PayableKind, id: string) {
      await lockSupplier(actor, supplierId)
      return toHundredths(await paidFor(actor, kind, id)) > 0
    },

    /**
     * Revisa lo que se quiere abonar (los renglones en cero no cuentan): cada
     * factura debe ser del proveedor, a crédito, y no pasar de su saldo. El
     * proveedor ya debe estar bloqueado (`lockSupplier`). Los errores llevan el
     * índice que mandó el formulario.
     */
    async allocate(actor: SessionUser, supplierId: string, allocations: AllocationInput[]): Promise<{ sum: number; rows: DocumentAllocation[] }> {
      const used = allocations.map((a, i) => ({ ...a, i })).filter((a) => toHundredths(a.amount) > 0)
      const refs = used.map((a) => ({ kind: a.kind, id: a.documentId }))
      if (new Set(refs.map((r) => refKey(r.kind, r.id))).size !== refs.length) throw fieldError('allocations', 'Una factura aparece dos veces')
      const docs = new Map((await creditDocuments(actor, { refs })).map((d) => [refKey(d.kind, d.documentId), d]))
      const settled = await settledBy(actor.workshopId, refs)
      for (const { i, ...a } of used) {
        const key = refKey(a.kind, a.documentId)
        const d = docs.get(key)
        if (!d || d.supplierId !== supplierId) throw fieldError(`allocations.${i}.amount`, 'La factura no es de este proveedor o no es a crédito')
        const balance = toHundredths(d.total) - settled.settled(key)
        if (toHundredths(a.amount) > balance) throw fieldError(`allocations.${i}.amount`, `Es más de lo que se debe (${formatMoney(fromHundredths(balance))})`)
      }
      return {
        sum: used.reduce((s, a) => s + toHundredths(a.amount), 0),
        rows: used.map(({ kind, documentId, amount }) => (kind === 'expense' ? { expenseId: documentId, amount } : { receiptId: documentId, amount })),
      }
    },
  }
}

export type SupplierDebt = ReturnType<typeof createSupplierDebt>
/** Lo que usan las entradas y los gastos antes de cancelarse o editarse. */
export type DocumentDebt = Pick<SupplierDebt, 'lockSettled'>
