import {
  formatCreditNoteNumber,
  formatExpenseNumber,
  formatOrderNumber,
  formatReceiptNumber,
} from '@erp/shared'
import { type DataTag, type QueryKey, useQuery } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { customerQueryOptions } from '@/features/customers/api'
import { expenseQueryOptions } from '@/features/expenses/api'
import { partQueryOptions, receiptQueryOptions } from '@/features/inventory/api'
import { orderQueryOptions } from '@/features/orders/api'
import { creditNoteQueryOptions, supplierQueryOptions } from '@/features/suppliers/api'
import { workOrderQueryOptions } from '@/features/work/api'
import { workshopQueryOptions } from '@/features/workshop/api'
import type { FileRouteTypes } from '@/routeTree.gen'

/** Título que sale de lo que la pantalla ya cargó: el folio o el nombre. */
type DataTitle = { fallback: string; key: (id: string) => QueryKey; format: (data: unknown) => string }

/** `fallback` se ve mientras carga, o si no se encontró. */
const fromData = <T,>(
  fallback: string,
  options: (id: string) => { queryKey: DataTag<QueryKey, T, Error> },
  format: (data: T) => string,
): DataTitle => ({ fallback, key: (id) => options(id).queryKey, format: format as (data: unknown) => string })

const edit = (t: DataTitle): DataTitle => ({ ...t, fallback: `Editar ${t.fallback.toLowerCase()}`, format: (d) => `Editar ${t.format(d)}` })

const ORDER = fromData('Orden', orderQueryOptions, (o) => formatOrderNumber(o.number))
const PART = fromData('Refacción', partQueryOptions, (p) => p.code)
const RECEIPT = fromData('Entrada', receiptQueryOptions, (r) => formatReceiptNumber(r.number))
const EXPENSE = fromData('Gasto', expenseQueryOptions, (e) => formatExpenseNumber(e.number))

/** Cómo se llama cada pantalla en la pestaña del navegador. Una ruta nueva sin título no compila. */
const TITLES: Record<FileRouteTypes['to'], string | DataTitle> = {
  '/': 'Inicio',
  '/login': 'Entrar',
  '/orders': 'Órdenes',
  '/orders/new': 'Recibir vehículo',
  '/orders/$orderId': ORDER,
  '/orders/$orderId/edit': edit(ORDER),
  '/work': 'Mis órdenes',
  '/work/$orderId': fromData('Orden', workOrderQueryOptions, (o) => formatOrderNumber(o.number)),
  '/customers': 'Clientes',
  '/customers/$customerId': fromData('Cliente', customerQueryOptions, (c) => c.name),
  '/vehicles': 'Vehículos',
  '/lookup': 'Refacciones por vehículo',
  '/parts': 'Refacciones',
  '/parts/new': 'Nueva refacción',
  '/parts/$partId': PART,
  '/parts/$partId/edit': edit(PART),
  '/receipts': 'Entradas',
  '/receipts/new': 'Nueva entrada',
  '/receipts/$receiptId': RECEIPT,
  '/receipts/$receiptId/edit': edit(RECEIPT),
  '/services': 'Servicios',
  '/packages': 'Paquetes',
  '/catalogs': 'Catálogos',
  '/suppliers': 'Proveedores',
  '/suppliers/$supplierId': fromData('Proveedor', supplierQueryOptions, (s) => s.name),
  '/expenses': 'Gastos',
  '/expenses/new': 'Nuevo gasto',
  '/expenses/$expenseId': EXPENSE,
  '/expenses/$expenseId/edit': edit(EXPENSE),
  '/payables': 'Por pagar',
  '/credit-notes': 'Notas de crédito',
  '/credit-notes/new': 'Nueva nota de crédito',
  '/credit-notes/$creditNoteId': fromData('Nota de crédito', creditNoteQueryOptions, (n) => formatCreditNoteNumber(n.number)),
  '/collections': 'Cobros',
  '/receivables': 'Por cobrar',
  '/invoices': 'Facturas',
  '/users': 'Usuarios',
  '/workshop': 'Datos del taller',
}

const NO_DATA: QueryKey = ['page-title']

/** Pone el nombre de la pestaña del navegador: "OS-000004 · Taller Principal". */
export function PageTitle() {
  const { path, id } = useRouterState({
    select: (s) => {
      const match = s.matches.at(-1)
      const [param] = Object.values((match?.params ?? {}) as Record<string, string>)
      return { path: match?.fullPath.replace(/(.)\/$/, '$1'), id: param ?? '' }
    },
    structuralSharing: true,
  })
  const entry = path && path in TITLES ? TITLES[path as keyof typeof TITLES] : undefined
  const dynamic = typeof entry === 'object' ? entry : undefined
  // Solo lee lo que la pantalla ya pidió (y sus cambios); no consulta por su cuenta.
  const { data } = useQuery<unknown>({ queryKey: dynamic?.key(id) ?? NO_DATA, queryFn: () => null, enabled: false })
  const { data: workshop } = useQuery({ ...workshopQueryOptions, enabled: false })
  const screen = dynamic ? (data ? dynamic.format(data) : dynamic.fallback) : (entry as string | undefined)
  const suffix = workshop?.name ?? 'ERP Taller'

  useEffect(() => {
    document.title = screen ? `${screen} · ${suffix}` : suffix
  }, [screen, suffix])
  return null
}
