import { formatMoney, fromHundredths, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { payablesQueryOptions } from './api'
import { PayablesTable } from './payables-table'

/** Cuentas por pagar de todos los proveedores, por fecha de vencimiento. */
export function PayablesPage() {
  const { data = [], isPending, isError } = useQuery(payablesQueryOptions({}))
  const sum = (filter: (p: (typeof data)[number]) => boolean) =>
    fromHundredths(data.filter(filter).reduce((s, p) => s + toHundredths(p.balance), 0))
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Cuentas por pagar</h1>
        <p className="text-muted-foreground">Entradas y gastos a crédito con saldo, de lo que vence primero a lo último. Para pagar, entra al proveedor.</p>
      </div>
      <div className="flex flex-wrap gap-4">
        <Stat label="Por pagar" value={formatMoney(sum(() => true))} />
        <Stat label="Vencido" value={formatMoney(sum((p) => p.overdue))} danger />
        <Stat label="Facturas" value={String(data.length)} />
      </div>
      {isPending ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : isError ? (
        <p className="text-destructive">No se pudieron cargar las cuentas por pagar.</p>
      ) : (
        <PayablesTable payables={data} showSupplier empty="No hay facturas pendientes de pago." />
      )}
    </div>
  )
}

export function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-40 rounded-lg border bg-background px-4 py-3">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${danger ? 'text-destructive' : ''}`}>{value}</div>
    </div>
  )
}
