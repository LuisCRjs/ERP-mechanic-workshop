import { type BuscarClientesInput, type Cliente, formatearTelefono } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useUsuarioActual } from '@/features/auth/sesion'
import { clientesQueryOptions } from './api'
import { ClienteDialog } from './cliente-dialog'
import { puedeEditarClientes } from './permisos'

type Dialogo = { tipo: 'crear' } | { tipo: 'editar'; cliente: Cliente } | null

export function ClientesPage({
  busqueda,
  onBuscar,
}: {
  busqueda: BuscarClientesInput
  /** Actualiza la búsqueda (vive en la URL para poder compartirla y volver atrás). */
  onBuscar: (b: BuscarClientesInput) => void
}) {
  const yo = useUsuarioActual()
  const puedeEditar = puedeEditarClientes(yo.role)
  const { data, isPending, isError, isPlaceholderData } = useQuery(clientesQueryOptions(busqueda))
  const [dialogo, setDialogo] = useState<Dialogo>(null)

  // El texto se escribe localmente y se manda a la URL con una pequeña pausa.
  const [texto, setTexto] = useState(busqueda.q ?? '')
  useEffect(() => setTexto(busqueda.q ?? ''), [busqueda.q])
  useEffect(() => {
    const q = texto.trim()
    if (q === (busqueda.q ?? '')) return
    const t = setTimeout(() => onBuscar({ q: q || undefined, pagina: undefined }), 300)
    return () => clearTimeout(t)
  }, [texto, busqueda.q, onBuscar])

  const pagina = data?.pagina ?? 1
  const totalPaginas = data ? Math.max(1, Math.ceil(data.total / data.porPagina)) : 1
  const columnas = puedeEditar ? 5 : 4

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
          <p className="text-muted-foreground">Busca por nombre, teléfono, correo o RFC.</p>
        </div>
        {puedeEditar ? (
          <Button onClick={() => setDialogo({ tipo: 'crear' })}>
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
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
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
              {puedeEditar ? (
                <TableHead className="w-12">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <FilaMensaje columnas={columnas}>Cargando…</FilaMensaje>
            ) : isError ? (
              <FilaMensaje columnas={columnas} className="text-destructive">
                No se pudieron cargar los clientes.
              </FilaMensaje>
            ) : data.items.length === 0 ? (
              <FilaMensaje columnas={columnas}>
                {busqueda.q ? `Ningún cliente coincide con “${busqueda.q}”.` : 'Todavía no hay clientes.'}
              </FilaMensaje>
            ) : (
              data.items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    {c.nombre}
                    {c.notas ? <div className="max-w-sm truncate text-xs text-muted-foreground">{c.notas}</div> : null}
                  </TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">
                    <a href={`tel:${c.telefono}`} className="hover:underline">
                      {formatearTelefono(c.telefono)}
                    </a>
                  </TableCell>
                  <TableCell>{c.email ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {c.rfc ?? <span className="font-sans text-sm text-muted-foreground">—</span>}
                  </TableCell>
                  {puedeEditar ? (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${c.nombre}`}
                        onClick={() => setDialogo({ tipo: 'editar', cliente: c })}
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
            {totalPaginas > 1 ? ` · página ${pagina} de ${totalPaginas}` : null}
          </span>
          {totalPaginas > 1 ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagina <= 1}
                onClick={() => onBuscar({ ...busqueda, pagina: pagina - 1 > 1 ? pagina - 1 : undefined })}
              >
                <ChevronLeft aria-hidden /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagina >= totalPaginas}
                onClick={() => onBuscar({ ...busqueda, pagina: pagina + 1 })}
              >
                Siguiente <ChevronRight aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <ClienteDialog
        abierto={dialogo !== null}
        cliente={dialogo?.tipo === 'editar' ? dialogo.cliente : undefined}
        onCerrar={() => setDialogo(null)}
      />
    </div>
  )
}

function FilaMensaje({
  columnas,
  className,
  children,
}: {
  columnas: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <TableRow>
      <TableCell colSpan={columnas} className={`h-24 text-center text-muted-foreground ${className ?? ''}`}>
        {children}
      </TableCell>
    </TableRow>
  )
}
