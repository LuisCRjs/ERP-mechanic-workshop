import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { customersKeys } from '@/features/customers/api'
import { expensesKeys } from '@/features/expenses/api'
import { invoicesKeys } from '@/features/invoices/api'
import { inventoryKeys } from '@/features/inventory/api'
import { mechanicsQueryOptions, ordersKeys, vehiclePartsQueryOptions } from '@/features/orders/api'
import { orderPartsQueryOptions, pendingPartsQueryOptions } from '@/features/orders/parts-api'
import { paymentsKeys } from '@/features/payments/api'
import { suppliersKeys } from '@/features/suppliers/api'
import { usersQueryOptions } from '@/features/users/api'
import { vehiclesKeys } from '@/features/vehicles/api'
import { refresh, type WorkshopEvent } from './refresh'

// Las llaves reales de cada pantalla: si una cambia de nombre, estas pruebas fallan.
const VIEWS = {
  clientes: customersKeys.filters({}),
  vehículos: vehiclesKeys.filters({}),
  usuarios: usersQueryOptions.queryKey,
  mecánicos: mechanicsQueryOptions.queryKey,
  'lista de órdenes': ordersKeys.filters({}),
  'detalle de orden': ordersKeys.detail('o1'),
  pendientes: ordersKeys.pending,
  'en proceso': ordersKeys.floor,
  pedidos: ordersKeys.drafts,
  trabajo: ordersKeys.work('o1'),
  historial: ordersKeys.history('o1'),
  'existencia de la orden': ordersKeys.stock('o1'),
  'piezas pendientes': pendingPartsQueryOptions.queryKey,
  'piezas de la orden': orderPartsQueryOptions('o1').queryKey,
  'piezas del vehículo': vehiclePartsQueryOptions('o1').queryKey,
  'cobros de la orden': paymentsKeys.order('o1'),
  cobros: paymentsKeys.collections({}),
  'por cobrar': paymentsKeys.receivables,
  'ventas sin factura': paymentsKeys.sales('2026-12'),
  cuentas: paymentsKeys.accounts,
  facturas: invoicesKeys.list({}),
  'facturas de la orden': invoicesKeys.order('o1'),
  complementos: invoicesKeys.complements('2026-12'),
  refacciones: inventoryKeys.parts,
  entradas: inventoryKeys.receipts,
  proveedores: suppliersKeys.filters({}),
  'por pagar': suppliersKeys.payables({}),
  'notas de crédito': suppliersKeys.creditNotes({}),
  gastos: expensesKeys.list({}),
  'detalle de gasto': expensesKeys.detail('g1'),
} as const
type View = keyof typeof VIEWS

function refreshed(event: WorkshopEvent): View[] {
  const qc = new QueryClient()
  for (const key of Object.values(VIEWS)) qc.setQueryData(key as readonly unknown[], {})
  void refresh(qc, event)
  return (Object.keys(VIEWS) as View[]).filter((v) => qc.getQueryState(VIEWS[v] as readonly unknown[])?.isInvalidated)
}

describe('refresh', () => {
  it.each<[WorkshopEvent, View[]]>([
    ['receipt', ['refacciones', 'entradas', 'proveedores', 'por pagar', 'piezas pendientes', 'piezas de la orden', 'existencia de la orden']],
    ['supplierPayment', ['proveedores', 'por pagar', 'gastos', 'detalle de gasto']],
    ['creditNote', ['notas de crédito', 'por pagar', 'gastos', 'refacciones', 'piezas pendientes']],
    ['expense', ['gastos', 'por pagar']],
    ['orderCreated', ['lista de órdenes', 'pendientes', 'clientes', 'vehículos']],
    ['orderStatus', ['refacciones', 'cobros de la orden', 'por cobrar', 'piezas pendientes', 'en proceso', 'historial']],
    ['documentEmailed', ['historial', 'clientes']],
    ['customerPayment', ['detalle de orden', 'cobros', 'por cobrar', 'complementos']],
    ['invoice', ['facturas', 'facturas de la orden', 'detalle de orden', 'historial', 'clientes', 'refacciones']],
    ['user', ['usuarios', 'mecánicos']],
    ['inventory', ['refacciones', 'piezas pendientes', 'existencia de la orden']],
  ])('%s refresca lo que cambia', (event, views) => {
    expect(refreshed(event)).toEqual(expect.arrayContaining(views))
  })

  it('no vuelve a pedir lo que ya llegó con la respuesta', () => {
    expect(refreshed('order')).not.toContain('detalle de orden')
    expect(refreshed('orderStatus')).not.toContain('detalle de orden')
    expect(refreshed('customerPayment')).not.toContain('cobros de la orden')
  })
})
