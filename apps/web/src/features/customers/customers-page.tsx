import { type SearchCustomersInput, type Customer, formatPhone } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/session'
import { customersQueryOptions } from './api'
import { CustomerDialog } from './customer-dialog'
import { canEditCustomers } from './permissions'

type DialogState = { kind: 'create' } | { kind: 'edit'; customer: Customer } | null

export function CustomersPage({
  filters,
  onSearch,
}: {
  filters: SearchCustomersInput
  /** Actualiza la búsqueda (vive en la URL para poder compartirla y volver atrás). */
  onSearch: (b: SearchCustomersInput) => void
}) {
  const me = useCurrentUser()
  const canEdit = canEditCustomers(me.role)
  const { data, isPending, isError, isPlaceholderData } = useQuery(customersQueryOptions(filters))
  const [dialog, setDialog] = useState<DialogState>(null)

  // El texto se escribe localmente y se manda a la URL con una pequeña pausa.
  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters.q, onSearch])

  const page = data?.page ?? 1
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1
  const columns = canEdit ? 5 : 4

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
          <p className="text-muted-foreground">Busca por nombre, teléfono, correo o RFC.</p>
        </div>
        {canEdit ? (
          <Button onClick={() => setDialog({ kind: 'create' })}>
            <Plus aria-hidden /> Nuevo cliente
          </Button>
        ) : null}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Buscar clientes"
          placeholder="Buscar…"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
      </div>

      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Teléfono</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead>RFC</TableHead>
              {canEdit ? (
                <TableHead className="w-12">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={columns}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={columns} className="text-destructive">
                No se pudieron cargar los clientes.
              </MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={columns}>
                {filters.q ? `Ningún cliente coincide con “${filters.q}”.` : 'Todavía no hay clientes.'}
              </MessageRow>
            ) : (
              data.items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    <Link to="/customers/$customerId" params={{ customerId: c.id }} className="hover:underline">
                      {c.name}
                    </Link>
                    {c.notes ? <div className="max-w-sm truncate text-xs text-muted-foreground">{c.notes}</div> : null}
                  </TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">
                    {c.phone ? (
                      <a href={`tel:${c.phone}`} className="hover:underline">
                        {formatPhone(c.phone)}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>{c.email ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {c.rfc ?? <span className="font-sans text-sm text-muted-foreground">—</span>}
                  </TableCell>
                  {canEdit ? (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${c.name}`}
                        onClick={() => setDialog({ kind: 'edit', customer: c })}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {data && data.total > 0 ? (
        <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
          <span>
            {data.total === 1 ? '1 cliente' : `${data.total} clientes`}
            {totalPages > 1 ? ` · página ${page} de ${totalPages}` : null}
          </span>
          {totalPages > 1 ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onSearch({ ...filters, page: page - 1 > 1 ? page - 1 : undefined })}
              >
                <ChevronLeft aria-hidden /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => onSearch({ ...filters, page: page + 1 })}
              >
                Siguiente <ChevronRight aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <CustomerDialog
        open={dialog !== null}
        customer={dialog?.kind === 'edit' ? dialog.customer : undefined}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}

function MessageRow({
  columns,
  className,
  children,
}: {
  columns: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className={`h-24 text-center text-muted-foreground ${className ?? ''}`}>
        {children}
      </TableCell>
    </TableRow>
  )
}
