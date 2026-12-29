import type { QueryClient } from '@tanstack/react-query'

/*
 * Qué se vuelve a consultar cuando algo cambia en el taller. Quien guarda solo
 * dice qué pasó; aquí vive a qué otras pantallas les afecta. Los prefijos son
 * los de `*Keys` de cada funcionalidad (lo comprueba `refresh.test.ts`).
 */

const customers = ['customers']
const vehicles = ['vehicles']
const inventory = ['inventory']
const suppliers = ['suppliers']
const expenses = ['expenses']
const payments = ['payments']
const orders = ['orders']
const invoices = ['invoices']
/** Lo que se calcula con la existencia: qué piezas faltan y qué hay para cada orden. */
const partsInOrders = [
  ['orders', 'parts'],
  ['orders', 'stock'],
]
/** Todo lo de las órdenes menos su detalle, que se guarda con la respuesta. */
const aroundOrder = [
  ['orders', 'filters'],
  ['orders', 'sales'],
  ['orders', 'pending'],
  ['orders', 'floor'],
  ['orders', 'drafts'],
  ['orders', 'work'],
  ['orders', 'history'],
  ['orders', 'vehicle-parts'],
  ...partsInOrders,
]

const AFFECTED = {
  customer: [customers, vehicles, orders],
  vehicle: [vehicles, orders],
  user: [['users'], ['orders', 'mechanics']],
  /** Al recibir un carro también se pueden dar de alta el cliente y el vehículo. */
  orderCreated: [orders, customers, vehicles],
  /** Cambió la orden: el total o el estado cambian lo que se debe. */
  order: [...aroundOrder, payments],
  /** Al terminar o regresar una orden salen o vuelven sus piezas. */
  orderStatus: [...aroundOrder, payments, inventory],
  /** Pedir, recibir o decidir el precio de una pieza cambia el reparto de otras órdenes. */
  orderParts: [orders, payments],
  /** Un cobro; lo cobrado de la orden se guarda con la respuesta. Si su factura se paga después, falta un complemento. */
  customerPayment: [orders, ['invoices', 'complements'], ['payments', 'collections'], ['payments', 'receivables']],
  bankAccount: [['payments', 'accounts']],
  /** Al facturar también se guardan los datos fiscales del cliente y las claves del SAT de las piezas. */
  invoice: [invoices, orders, customers, inventory],
  /** Queda en el Historial, y en el cliente si no tenía correo. */
  documentEmailed: [['orders', 'history'], customers],
  inventory: [inventory, ...partsInOrders],
  /** Una entrada a crédito también es dinero que se le debe al proveedor. */
  receipt: [inventory, suppliers, ...partsInOrders],
  supplier: [suppliers, inventory, expenses],
  /** Lo pagado se ve en el proveedor y en el gasto. */
  supplierPayment: [suppliers, expenses],
  /** Una nota abona facturas y puede sacar piezas del almacén. */
  creditNote: [suppliers, inventory, expenses, ...partsInOrders],
  expense: [expenses, suppliers],
} satisfies Record<string, string[][]>

export type WorkshopEvent = keyof typeof AFFECTED

/** Refresca lo que cambió. Se puede esperar a lo primero de la lista; lo demás llega por su cuenta. */
export function refresh(qc: QueryClient, event: WorkshopEvent): Promise<void> {
  const [own] = AFFECTED[event].map((queryKey) => qc.invalidateQueries({ queryKey }))
  return own ?? Promise.resolve()
}
