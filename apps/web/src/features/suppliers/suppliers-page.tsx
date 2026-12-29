import { formatMoney, formatPhone, type SearchSuppliersInput, type Supplier, toHundredths, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { DataList, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { FilterToggle } from '@/components/filter-toggle'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { suppliersQueryOptions } from './api'
import { SupplierDialog } from './supplier-dialog'

/** Catálogo de proveedores: búsqueda, lo que se les debe y alta/edición. */
export function SuppliersPage({
  filters,
  onSearch,
}: {
  filters: SearchSuppliersInput
  onSearch: (f: SearchSuppliersInput) => void
}) {
  const me = useCurrentUser()
  const showBalance = can(me.role, 'suppliers.pay')
  const { data, status, isPlaceholderData } = useQuery(suppliersQueryOptions(filters))
  const [dialog, setDialog] = useState<{ supplier?: Supplier } | null>(null)

  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proveedores</h1>
          <p className="text-muted-foreground">Busca por nombre, razón social, RFC o contacto.</p>
        </div>
        <Button className="max-sm:w-full" onClick={() => setDialog({})}>
          <Plus aria-hidden /> Nuevo proveedor
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <SearchBox label="Buscar proveedores" placeholder="Nombre, RFC, contacto…" value={filters.q} onSearch={onText} autoFocus />
        {showBalance ? (
          <FilterToggle pressed={!!filters.withBalance} onChange={(on) => onSearch({ ...filters, withBalance: on || undefined, page: undefined })}>
            Solo a los que les debes
          </FilterToggle>
        ) : null}
        <FilterToggle
          pressed={filters.active === false}
          onChange={(on) => onSearch({ ...filters, active: on ? false : undefined, page: undefined })}
        >
          Dados de baja
        </FilterToggle>
      </div>

      <DataList
        label="Proveedores"
        rows={data?.items}
        rowKey={(s) => s.id}
        status={status}
        errorMessage="No se pudieron cargar los proveedores."
        dimmed={isPlaceholderData}
        empty={
          <EmptyState
            title={filters.q ? `Nadie coincide con “${filters.q}”` : filters.withBalance ? 'No le debes a nadie' : 'No hay proveedores con ese filtro'}
            action={
              <Button variant="outline" onClick={() => onSearch({})}>
                Quitar filtros
              </Button>
            }
          />
        }
        columns={[
          {
            header: 'Proveedor',
            slot: 'title',
            cell: (s) => (
              <>
                <Link to="/suppliers/$supplierId" params={{ supplierId: s.id }} className={rowLinkClass}>
                  {s.name}
                </Link>
                {s.rfc || !s.active ? (
                  <SubLine>
                    {s.rfc ? <span className="font-mono">{s.rfc}</span> : null}
                    {s.active ? null : `${s.rfc ? ' · ' : ''}dado de baja`}
                  </SubLine>
                ) : null}
              </>
            ),
          },
          {
            header: 'Contacto',
            slot: 'detail',
            cell: (s) =>
              [s.contactName, s.phone ? formatPhone(s.phone) : null].filter(Boolean).join(' · ') || (
                <InTable className="text-muted-foreground">—</InTable>
              ),
          },
          { header: 'Crédito', slot: 'extra', cell: (s) => (s.creditDays ? `${s.creditDays} días de crédito` : 'De contado') },
          showBalance && {
            header: 'Debes',
            slot: 'amount',
            align: 'right',
            cell: (s) =>
              s.balance && toHundredths(s.balance) > 0 ? (
                <>
                  {formatMoney(s.balance)}
                  {s.overdue && toHundredths(s.overdue) > 0 ? <SubLine className="text-destructive">Ya venció {formatMoney(s.overdue)}</SubLine> : null}
                </>
              ) : (
                <InTable className="font-normal text-muted-foreground">Nada</InTable>
              ),
          },
          {
            header: 'Acciones',
            hideHeader: true,
            slot: 'hidden',
            className: 'w-14 @2xl/list:py-1.5',
            cell: (s) => (
              <Button variant="ghost" size="icon" aria-label={`Editar ${s.name}`} onClick={() => setDialog({ supplier: s })}>
                <Pencil aria-hidden />
              </Button>
            ),
          },
        ]}
      />
      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['proveedor', 'proveedores']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}

      <SupplierDialog open={dialog !== null} supplier={dialog?.supplier} onClose={() => setDialog(null)} />
    </div>
  )
}
