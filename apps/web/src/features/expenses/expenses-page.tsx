import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseList,
  formatExpenseNumber,
  formatMoney,
  type SearchExpensesInput,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MessageRow } from '@/features/inventory/parts-page'
import { formatDay } from '@/features/inventory/receipts-page'
import { expensesQueryOptions } from './api'

/** Mes actual (AAAA-MM) en la zona del taller. */
export const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date()).slice(0, 7)

const monthName = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatMonth = (m: string) => monthName.format(new Date(`${m}-01T00:00:00Z`))

export function ExpensesPage({ filters, onSearch }: { filters: SearchExpensesInput; onSearch: (f: SearchExpensesInput) => void }) {
  const { data, isPending, isError, isPlaceholderData } = useQuery(expensesQueryOptions(filters))
  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gastos</h1>
          <p className="text-muted-foreground">Lo que se paga y se consume: combustible, comida, servicios externos… No suma existencias.</p>
        </div>
        <Button asChild>
          <Link to="/expenses/new">
            <Plus aria-hidden /> Nuevo gasto
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          type="month"
          aria-label="Mes"
          className="w-44"
          value={filters.month ?? ''}
          onChange={(e) => e.target.value && onSearch({ ...filters, month: e.target.value, page: undefined })}
        />
        <NativeSelect
          aria-label="Categoría"
          className="w-56"
          value={filters.category ?? ''}
          onChange={(e) => onSearch({ ...filters, category: (e.target.value || undefined) as ExpenseCategory | undefined, page: undefined })}
        >
          <option value="">Todas las categorías</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EXPENSE_CATEGORY_LABELS[c]}
            </option>
          ))}
        </NativeSelect>
        <div className="relative w-full max-w-sm">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar gastos"
            placeholder="Folio, factura o concepto…"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>

      {data ? <Summary data={data} month={filters.month} onCategory={(category) => onSearch({ ...filters, category, page: undefined })} /> : null}

      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Concepto</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={6}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={6}>No se pudieron cargar los gastos.</MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={6}>No hay gastos.</MessageRow>
            ) : (
              data.items.map((e) => (
                <TableRow key={e.id} className={e.cancelled ? 'text-muted-foreground' : undefined}>
                  <TableCell>
                    <Link to="/expenses/$expenseId" params={{ expenseId: e.id }} className="font-mono font-medium hover:underline">
                      {formatExpenseNumber(e.number)}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDay(e.spentOn)}</TableCell>
                  <TableCell>
                    {e.description}
                    {e.supplierInvoice ? <div className="text-xs text-muted-foreground">Factura {e.supplierInvoice}</div> : null}
                  </TableCell>
                  <TableCell>
                    {e.supplier.name}
                    {e.paymentTerms === 'credit' ? <span className="ml-2 text-xs text-muted-foreground">crédito</span> : null}
                  </TableCell>
                  <TableCell>{EXPENSE_CATEGORY_LABELS[e.category]}</TableCell>
                  <TableCell className={`text-right tabular-nums ${e.cancelled ? 'line-through' : ''}`}>
                    {formatMoney(e.total)}
                    {e.cancelled ? (
                      <div>
                        <Badge variant="destructive">Cancelado</Badge>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['gasto', 'gastos']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}
    </div>
  )
}

/** Total del periodo y cuánto se fue en cada categoría (clic para filtrar). */
function Summary({ data, month, onCategory }: { data: ExpenseList; month?: string; onCategory: (c: ExpenseCategory) => void }) {
  const total = toHundredths(data.summary.total)
  return (
    <section className="grid gap-3 rounded-lg border bg-background p-4" aria-label="Resumen de gastos">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{month ? `Gastos de ${formatMonth(month)}` : 'Gastos'}</h2>
        <span className="text-2xl font-semibold tabular-nums">{formatMoney(data.summary.total)}</span>
      </div>
      {data.summary.byCategory.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {data.summary.byCategory.map((c) => {
            const share = total ? Math.round((toHundredths(c.total) * 100) / total) : 0
            return (
              <li key={c.category}>
                <button type="button" className="grid w-full gap-1 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => onCategory(c.category)}>
                  <span className="flex justify-between gap-2">
                    <span>
                      {EXPENSE_CATEGORY_LABELS[c.category]} <span className="text-muted-foreground">({c.count})</span>
                    </span>
                    <span className="tabular-nums">
                      {formatMoney(c.total)} <span className="text-muted-foreground">{share}%</span>
                    </span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Sin gastos en este periodo.</p>
      )}
    </section>
  )
}
