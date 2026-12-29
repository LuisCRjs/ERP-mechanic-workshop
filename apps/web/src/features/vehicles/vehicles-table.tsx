import type { Vehicle } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ClipboardPlus, Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { Button } from '@/components/ui/button'

const dash = <InTable className="font-sans text-muted-foreground">—</InTable>
const nameOf = (v: Vehicle) => [v.make, v.model, v.year].filter(Boolean).join(' ')

/** Lista de vehículos, usada en la página de vehículos y en la ficha del cliente. */
export function VehiclesTable({
  items,
  status,
  empty,
  showOwner,
  dimmed,
  onEdit,
  onReceive,
}: {
  items: Vehicle[] | undefined
  status: 'pending' | 'error' | 'success'
  empty: ReactNode
  /** Muestra la columna del dueño (no hace falta dentro de la ficha del cliente). */
  showOwner?: boolean
  dimmed?: boolean
  /** Si viene, tocar el vehículo lo abre para verlo completo y editarlo. */
  onEdit?: (v: Vehicle) => void
  /** Si viene, se muestra el botón para recibir el vehículo (crear orden). */
  onReceive?: (v: Vehicle) => void
}) {
  return (
    <DataList
      label="Vehículos"
      rows={items}
      rowKey={(v) => v.id}
      status={status}
      errorMessage="No se pudieron cargar los vehículos."
      dimmed={dimmed}
      empty={empty}
      columns={[
        {
          header: 'Vehículo',
          slot: 'title',
          cell: (v) => (
            <>
              {onEdit ? (
                <button type="button" className={rowLinkClass} onClick={() => onEdit(v)}>
                  {nameOf(v)}
                </button>
              ) : (
                <span className="font-semibold">{nameOf(v)}</span>
              )}
              {v.engine ? <SubLine>{v.engine}</SubLine> : null}
            </>
          ),
        },
        { header: 'Placas', slot: 'detail', className: 'font-mono font-medium whitespace-nowrap text-foreground!', cell: (v) => v.plates ?? dash },
        showOwner && {
          header: 'Dueño',
          slot: 'extra',
          cell: (v) => (
            <>
              <InTable>
                <Link to="/customers/$customerId" params={{ customerId: v.customer.id }} className="hover:underline">
                  {v.customer.name}
                </Link>
              </InTable>
              <InRows>{v.customer.name}</InRows>
            </>
          ),
        },
        { header: 'Color', slot: showOwner ? 'hidden' : 'extra', cell: (v) => v.color ?? dash },
        {
          header: 'No. económico',
          slot: 'extra',
          cell: (v) =>
            v.unitNumber ? (
              <>
                <InRows>No. económico </InRows>
                <span className="font-mono">{v.unitNumber}</span>
              </>
            ) : (
              dash
            ),
        },
        !!(onEdit || onReceive) && {
          header: 'Acciones',
          hideHeader: true,
          slot: 'action',
          cell: (v) => (
            <>
              {onEdit ? (
                <Button variant="ghost" size="icon" className="@max-2xl/list:hidden" aria-label={`Editar ${nameOf(v)}`} onClick={() => onEdit(v)}>
                  <Pencil aria-hidden />
                </Button>
              ) : null}
              {onReceive ? (
                <Button
                  variant="outline"
                  className="ml-1 @max-2xl/list:ml-0"
                  aria-label={`Recibir ${nameOf(v)}${v.plates ? ` ${v.plates}` : ''}`}
                  onClick={() => onReceive(v)}
                >
                  <ClipboardPlus aria-hidden /> Recibir
                </Button>
              ) : null}
            </>
          ),
        },
      ]}
    />
  )
}
