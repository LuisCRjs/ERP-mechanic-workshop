import { formatMoney, formatPayableNumber, fromHundredths, hundredthsOf, type Payable, toHundredths } from '@erp/shared'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { formatDay } from '@/features/inventory/receipts-page'

/*
 * Reparto de un importe (un pago o una nota de crédito) entre las facturas que
 * se le deben a un proveedor. Lo escrito se lee con la misma regla que valida la API.
 */

/** Reparte un importe de la factura más antigua a la más nueva, sin pasar del saldo de cada una. */
export function distribute(amount: string, payables: Pick<Payable, 'balance'>[]) {
  let left = hundredthsOf(amount)
  return payables.map((p) => {
    const n = Math.min(left, toHundredths(p.balance))
    left -= n
    return n ? fromHundredths(n) : ''
  })
}

/** Lo repartido hasta ahora, en centésimas. */
export const allocatedTotal = (allocations: { amount?: unknown }[] | undefined) =>
  (allocations ?? []).reduce((sum, a) => sum + hundredthsOf(a.amount), 0)

type ErrorText = { message?: string }
type AllocationErrors = (ErrorText & { root?: ErrorText } & { [index: number]: { amount?: ErrorText } | undefined }) | undefined

/** Facturas por pagar con el abono a cada una. `field` liga cada renglón con el formulario. */
export function AllocationsTable({
  payables,
  field,
  errors,
}: {
  payables: Payable[]
  field: (index: number) => UseFormRegisterReturn
  errors: AllocationErrors
}) {
  const general = errors?.message ?? errors?.root?.message
  return (
    <>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1 font-normal">Factura</th>
            <th className="py-1 font-normal">Vence</th>
            <th className="py-1 text-right font-normal">Saldo</th>
            <th className="w-36 py-1 text-right font-normal">Abono</th>
          </tr>
        </thead>
        <tbody>
          {payables.map((p, i) => {
            const error = errors?.[i]?.amount
            return (
              <tr key={`${p.kind}:${p.documentId}`} className="border-t">
                <td className="py-1.5">
                  <span className="font-mono">{formatPayableNumber(p.kind, p.documentNumber)}</span>
                  {p.supplierInvoice ? <span className="text-muted-foreground"> · {p.supplierInvoice}</span> : null}
                </td>
                <td className={p.overdue ? 'text-destructive' : undefined}>{formatDay(p.dueOn)}</td>
                <td className="text-right tabular-nums">{formatMoney(p.balance)}</td>
                <td className="py-1.5 pl-2">
                  <Input
                    aria-label={`Abono a ${formatPayableNumber(p.kind, p.documentNumber)}`}
                    inputMode="decimal"
                    autoComplete="off"
                    className="text-right"
                    aria-invalid={!!error}
                    {...field(i)}
                  />
                  {error ? <p className="text-xs text-destructive">{error.message}</p> : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {general ? <p className="text-sm text-destructive">{general}</p> : null}
    </>
  )
}
