import type { Vehicle } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ClipboardPlus, Pencil } from 'lucide-react'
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
  onReceive,
}: {
  items: Vehicle[] | undefined
  status: 'pending' | 'error' | 'success'
  emptyMessage: string
  /** Muestra la columna del dueño (no hace falta dentro de la ficha del cliente). */
  showOwner?: boolean
  dimmed?: boolean
  /** Si viene, se muestra el botón de editar. */
  onEdit?: (v: Vehicle) => void
  /** Si viene, se muestra el botón para recibir el vehículo (crear orden). */
  onReceive?: (v: Vehicle) => void
}) {
  const actions = onEdit || onReceive
  const columns = 5 + (showOwner ? 1 : 0) + (actions ? 1 : 0)
  return (
    <div className="rounded-lg border bg-background">
      <Table className={dimmed ? 'opacity-60 transition-opacity' : undefined}>
        <TableHeader>
          <TableRow>
            <TableHead>Vehículo</TableHead>
            <TableHead>Placas</TableHead>
            <TableHead>No. económico</TableHead>
            <TableHead>Color</TableHead>
            <TableHead>VIN</TableHead>
            {showOwner ? <TableHead>Dueño</TableHead> : null}
            {actions ? (
              <TableHead className="w-24">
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
                <TableCell className="font-mono">{v.unitNumber ?? dash}</TableCell>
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
                {actions ? (
                  <TableCell className="text-right whitespace-nowrap">
                    {onReceive ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Recibir vehículo"
                        aria-label={`Recibir ${v.make} ${v.model}`}
                        onClick={() => onReceive(v)}
                      >
                        <ClipboardPlus aria-hidden />
                      </Button>
                    ) : null}
                    {onEdit ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Editar"
                        aria-label={`Editar ${v.make} ${v.model}`}
                        onClick={() => onEdit(v)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    ) : null}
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
