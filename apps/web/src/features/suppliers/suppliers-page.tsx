import { canPaySuppliers, formatMoney, formatPhone, type SearchSuppliersInput, type Supplier, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/session'
import { MessageRow } from '@/features/inventory/parts-page'
import { suppliersQueryOptions } from './api'
import { SupplierDialog } from './supplier-dialog'

/** Catálogo de proveedores: búsqueda, saldo por pagar y alta/edición. */
export function SuppliersPage({
  filters,
  onSearch,
}: {
  filters: SearchSuppliersInput
  onSearch: (f: SearchSuppliersInput) => void
}) {
  const me = useCurrentUser()
  const showBalance = canPaySuppliers(me.role)
  const { data, isPending, isError, isPlaceholderData } = useQuery(suppliersQueryOptions(filters))
  const [dialog, setDialog] = useState<{ supplier?: Supplier } | null>(null)

  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  const columns = showBalance ? 5 : 4

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proveedores</h1>
          <p className="text-muted-foreground">Busca por nombre, razón social, RFC o contacto.</p>
        </div>
        <Button onClick={() => setDialog({})}>
          <Plus aria-hidden /> Nuevo proveedor
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="relative w-full max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar proveedores"
            placeholder="Buscar…"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </div>
        {showBalance ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!filters.withBalance}
              onChange={(e) => onSearch({ ...filters, withBalance: e.target.checked || undefined, page: undefined })}
            />
            Solo con saldo
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.active === false}
            onChange={(e) => onSearch({ ...filters, active: e.target.checked ? false : undefined, page: undefined })}
          />
          Ver inactivos
        </label>
      </div>

      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Contacto</TableHead>
              <TableHead>Crédito</TableHead>
              {showBalance ? <TableHead className="text-right">Saldo</TableHead> : null}
              <TableHead className="w-12">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={columns}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={columns}>No se pudieron cargar los proveedores.</MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={columns}>{filters.q ? `Ningún proveedor coincide con “${filters.q}”.` : 'No hay proveedores.'}</MessageRow>
            ) : (
              data.items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link to="/suppliers/$supplierId" params={{ supplierId: s.id }} className="font-medium hover:underline">
                      {s.name}
                    </Link>
                    {s.rfc ? <span className="ml-2 font-mono text-xs text-muted-foreground">{s.rfc}</span> : null}
                    {!s.active ? <span className="ml-2 text-xs text-muted-foreground">(inactivo)</span> : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {[s.contactName, s.phone ? formatPhone(s.phone) : null].filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                  <TableCell>{s.creditDays ? `${s.creditDays} días` : 'Contado'}</TableCell>
                  {showBalance ? (
                    <TableCell className="text-right tabular-nums">
                      {s.balance && toHundredths(s.balance) > 0 ? formatMoney(s.balance) : '—'}
                      {s.overdue && toHundredths(s.overdue) > 0 ? (
                        <div className="text-xs text-destructive">{formatMoney(s.overdue)} vencido</div>
                      ) : null}
                    </TableCell>
                  ) : null}
                  <TableCell>
                    <Button variant="ghost" size="icon" aria-label={`Editar ${s.name}`} onClick={() => setDialog({ supplier: s })}>
                      <Pencil aria-hidden />
                    </Button>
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
          noun={['proveedor', 'proveedores']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}

      <SupplierDialog open={dialog !== null} supplier={dialog?.supplier} onClose={() => setDialog(null)} />
    </div>
  )
}
