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
import { Plus } from 'lucide-react'
import { useCallback } from 'react'
import { DataList, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDay } from '@/features/inventory/receipts-page'
import { expensesQueryOptions } from './api'

const monthName = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatMonth = (m: string) => monthName.format(new Date(`${m}-01T00:00:00Z`))

export function ExpensesPage({ filters, onSearch }: { filters: SearchExpensesInput; onSearch: (f: SearchExpensesInput) => void }) {
  const { data, status, isPlaceholderData } = useQuery(expensesQueryOptions(filters))
  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])
  const filtered = !!(filters.q || filters.category)

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gastos</h1>
          <p className="text-muted-foreground">Combustible, comida, renta, herramienta…</p>
        </div>
        <Button className="max-sm:w-full" asChild>
          <Link to="/expenses/new">
            <Plus aria-hidden /> Nuevo gasto
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 sm:gap-3">
        <SearchBox label="Buscar gastos" placeholder="Folio, factura o en qué se gastó…" value={filters.q} onSearch={onText} />
        <Input
          type="month"
          aria-label="Mes"
          className="max-sm:flex-1 sm:w-44"
          value={filters.month ?? ''}
          onChange={(e) => e.target.value && onSearch({ ...filters, month: e.target.value, page: undefined })}
        />
        <NativeSelect
          aria-label="Categoría"
          className="max-sm:flex-1 sm:w-56"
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
      </div>

      {data?.summary.byCategory.length ? <CategorySummary data={data} month={filters.month} onCategory={(category) => onSearch({ ...filters, category, page: undefined })} /> : null}

      <DataList
        label="Gastos"
        rows={data?.items}
        rowKey={(e) => e.id}
        status={status}
        errorMessage="No se pudieron cargar los gastos."
        dimmed={isPlaceholderData}
        rowClassName={(e) => (e.cancelled ? 'text-muted-foreground' : undefined)}
        empty={
          filtered ? (
            <EmptyState
              title={filters.q ? `Nada coincide con “${filters.q}”` : 'No hay gastos con ese filtro'}
              action={
                <Button variant="outline" onClick={() => onSearch({ month: filters.month })}>
                  Quitar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState title="No hay gastos este mes">Anota aquí combustible, comida, renta o herramienta.</EmptyState>
          )
        }
        columns={[
          {
            header: 'Gasto',
            slot: 'title',
            cell: (e) => (
              <>
                <Link to="/expenses/$expenseId" params={{ expenseId: e.id }} className={rowLinkClass}>
                  {e.description}
                </Link>
                <SubLine>
                  <span className="font-mono">{formatExpenseNumber(e.number)}</span>
                  {e.supplierInvoice ? ` · factura ${e.supplierInvoice}` : ''}
                </SubLine>
              </>
            ),
          },
          { header: 'Proveedor', slot: 'detail', cell: (e) => e.supplier.name },
          { header: 'Categoría', slot: 'extra', cell: (e) => EXPENSE_CATEGORY_LABELS[e.category] },
          { header: 'Fecha', slot: 'side', className: 'whitespace-nowrap', cell: (e) => formatDay(e.spentOn) },
          {
            header: 'Total',
            slot: 'amount',
            align: 'right',
            cell: (e) => (
              <>
                <span className={e.cancelled ? 'line-through' : undefined}>{formatMoney(e.total)}</span>
                {e.cancelled ? <SubLine className="text-destructive">Cancelado</SubLine> : e.paymentTerms === 'credit' ? <SubLine>A crédito</SubLine> : null}
              </>
            ),
          },
        ]}
      />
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
function CategorySummary({ data, month, onCategory }: { data: ExpenseList; month?: string; onCategory: (c: ExpenseCategory) => void }) {
  const total = toHundredths(data.summary.total)
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4 shadow-xs sm:px-5" aria-label="Resumen de gastos">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{month ? `Gastos de ${formatMonth(month)}` : 'Gastos'}</h2>
        <span className="text-2xl font-semibold tabular-nums">{formatMoney(data.summary.total)}</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {data.summary.byCategory.map((c) => {
          const share = total ? Math.round((toHundredths(c.total) * 100) / total) : 0
          return (
            <li key={c.category}>
              <button type="button" className="grid w-full content-center gap-1 rounded-md py-1.5 text-left touch:min-h-11 text-sm hover:bg-muted" onClick={() => onCategory(c.category)}>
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
    </section>
  )
}
