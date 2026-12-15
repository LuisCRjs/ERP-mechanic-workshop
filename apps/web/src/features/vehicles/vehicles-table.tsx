import type { Vehicle } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const dash = <span className="text-muted-foreground">—</span>

/** Tabla de vehículos, usada en la página de vehículos y en la ficha del cliente. */
export function VehiclesTable({
  items,
  status,
  emptyMessage,
  showOwner,
  dimmed,
  onEdit,
}: {
  items: Vehicle[] | undefined
  status: 'pending' | 'error' | 'success'
  emptyMessage: string
  /** Muestra la columna del dueño (no hace falta dentro de la ficha del cliente). */
  showOwner?: boolean
  dimmed?: boolean
  /** Si viene, se muestra el botón de editar. */
  onEdit?: (v: Vehicle) => void
}) {
  const columns = 4 + (showOwner ? 1 : 0) + (onEdit ? 1 : 0)
  return (
    <div className="rounded-lg border bg-background">
      <Table className={dimmed ? 'opacity-60 transition-opacity' : undefined}>
        <TableHeader>
          <TableRow>
            <TableHead>Vehículo</TableHead>
            <TableHead>Placas</TableHead>
            <TableHead>Color</TableHead>
            <TableHead>VIN</TableHead>
            {showOwner ? <TableHead>Dueño</TableHead> : null}
            {onEdit ? (
              <TableHead className="w-12">
                <span className="sr-only">Acciones</span>
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {status === 'pending' ? (
            <MessageRow columns={columns}>Cargando…</MessageRow>
          ) : status === 'error' || !items ? (
            <MessageRow columns={columns} className="text-destructive">
              No se pudieron cargar los vehículos.
            </MessageRow>
          ) : items.length === 0 ? (
            <MessageRow columns={columns}>{emptyMessage}</MessageRow>
          ) : (
            items.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-medium">
                  {v.make} {v.model} {v.year ? <span className="text-muted-foreground">{v.year}</span> : null}
                  {v.engine ? <div className="text-xs font-normal text-muted-foreground">{v.engine}</div> : null}
                </TableCell>
                <TableCell className="font-mono">{v.plates ?? dash}</TableCell>
                <TableCell>{v.color ?? dash}</TableCell>
                <TableCell className="font-mono text-xs">{v.vin ?? dash}</TableCell>
                {showOwner ? (
                  <TableCell>
                    <Link
                      to="/customers/$customerId"
                      params={{ customerId: v.customer.id }}
                      className="hover:underline"
                    >
                      {v.customer.name}
                    </Link>
                  </TableCell>
                ) : null}
                {onEdit ? (
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${v.make} ${v.model}`}
                      onClick={() => onEdit(v)}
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
