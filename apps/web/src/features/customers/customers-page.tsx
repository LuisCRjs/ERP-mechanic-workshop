import { type SearchCustomersInput, type Customer, formatPhone, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Phone, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { customersQueryOptions } from './api'
import { CustomerDialog } from './customer-dialog'

type DialogState = { kind: 'create' } | { kind: 'edit'; customer: Customer } | null

const dash = <span className="text-muted-foreground">—</span>

export function CustomersPage({
  filters,
  onSearch,
}: {
  filters: SearchCustomersInput
  /** Actualiza la búsqueda (vive en la URL para poder compartirla y volver atrás). */
  onSearch: (b: SearchCustomersInput) => void
}) {
  const me = useCurrentUser()
  const canEdit = can(me.role, 'customers.edit')
  const { data, status, isPlaceholderData } = useQuery(customersQueryOptions(filters))
  const [dialog, setDialog] = useState<DialogState>(null)
  const onText = useCallback((q: string | undefined) => onSearch({ q, page: undefined }), [onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
          <p className="text-muted-foreground">Busca por nombre, teléfono, correo o RFC.</p>
        </div>
        {canEdit ? (
          <Button className="max-sm:w-full" onClick={() => setDialog({ kind: 'create' })}>
            <Plus aria-hidden /> Nuevo cliente
          </Button>
        ) : null}
      </div>

      <SearchBox label="Buscar clientes" placeholder="Nombre, teléfono, correo…" value={filters.q} onSearch={onText} autoFocus />

      <DataList
        label="Clientes"
        rows={data?.items}
        rowKey={(c) => c.id}
        status={status}
        errorMessage="No se pudieron cargar los clientes."
        dimmed={isPlaceholderData}
        empty={
          filters.q ? (
            <EmptyState
              title={`Nadie coincide con “${filters.q}”`}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  Quitar búsqueda
                </Button>
              }
            >
              Prueba con otro nombre o con el teléfono.
            </EmptyState>
          ) : (
            <EmptyState title="Todavía no hay clientes">Agrega el primero o dalo de alta al recibir su vehículo.</EmptyState>
          )
        }
        columns={[
          {
            header: 'Cliente',
            slot: 'title',
            cell: (c) => (
              <>
                <Link to="/customers/$customerId" params={{ customerId: c.id }} className={rowLinkClass}>
                  {c.name}
                </Link>
                {c.notes ? <SubLine className="line-clamp-1">{c.notes}</SubLine> : null}
              </>
            ),
          },
          {
            header: 'Teléfono',
            slot: 'detail',
            className: 'tabular-nums',
            cell: (c) =>
              c.phone ? (
                <>
                  <InTable>
                    <a href={`tel:${c.phone}`} className="hover:underline">
                      {formatPhone(c.phone)}
                    </a>
                  </InTable>
                  <InRows>{formatPhone(c.phone)}</InRows>
                </>
              ) : (
                <InTable>{dash}</InTable>
              ),
          },
          { header: 'Correo', slot: 'extra', className: 'wrap-anywhere', cell: (c) => c.email ?? <InTable>{dash}</InTable> },
          { header: 'RFC', slot: 'hidden', className: 'font-mono', cell: (c) => c.rfc ?? dash },
          {
            header: 'Acciones',
            hideHeader: true,
            slot: 'action',
            cell: (c) => (
              <>
                {canEdit ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="@max-2xl/list:hidden"
                    aria-label={`Editar ${c.name}`}
                    onClick={() => setDialog({ kind: 'edit', customer: c })}
                  >
                    <Pencil aria-hidden />
                  </Button>
                ) : null}
                {c.phone ? (
                  <Button variant="outline" size="icon" className="size-11 @2xl/list:hidden" asChild>
                    <a href={`tel:${c.phone}`} aria-label={`Llamar a ${c.name}`}>
                      <Phone aria-hidden />
                    </a>
                  </Button>
                ) : null}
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
          noun={['cliente', 'clientes']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}

      <CustomerDialog
        open={dialog !== null}
        customer={dialog?.kind === 'edit' ? dialog.customer : undefined}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}
