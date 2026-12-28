import { COLLECT_ROLES, EXPENSE_ROLES, PAYMENT_ROLES, type Role, SUPPLIER_ROLES } from '@erp/shared'
import {
  Building2,
  Banknote,
  Car,
  ClipboardList,
  HandCoins,
  House,
  ListChecks,
  type LucideIcon,
  Package,
  PackagePlus,
  ReceiptText,
  Undo2,
  Tags,
  Truck,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react'
import { INVENTORY_EDITOR_ROLES } from '@/features/inventory/permissions'
import { ORDER_ROLES } from '@/features/orders/permissions'

export type NavItem = { to: string; label: string; icon: LucideIcon; roles?: readonly Role[] }
export type NavSection = { id: string; label: string; items: NavItem[] }

/** Fuera de las secciones, arriba de todo. */
export const HOME_ITEM: NavItem = { to: '/', label: 'Inicio', icon: House }

/** Lo único que ve el mecánico, en el menú y por dirección. */
export const MECHANIC_ITEMS: NavItem[] = [
  { to: '/work', label: 'Mis órdenes', icon: ClipboardList },
  { to: '/parts', label: 'Refacciones', icon: Package },
]

/** La búsqueda (ícono arriba del menú) abre la Consulta por placas o vehículo. */
export const SEARCH_ITEM = { to: '/lookup', label: 'Consulta: buscar refacciones por placas o vehículo' } as const

/**
 * Secciones del menú lateral, en orden. Cada opción respeta los roles de su
 * pantalla; una sección sin opciones para el rol no se muestra.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'service',
    label: 'Servicio',
    items: [
      { to: '/orders', label: 'Órdenes', icon: ClipboardList, roles: ORDER_ROLES },
      { to: '/customers', label: 'Clientes', icon: Users },
      { to: '/vehicles', label: 'Vehículos', icon: Car },
    ],
  },
  {
    id: 'cash',
    label: 'Caja',
    items: [
      { to: '/collections', label: 'Cobros', icon: HandCoins, roles: COLLECT_ROLES },
      { to: '/receivables', label: 'Por cobrar', icon: ReceiptText, roles: COLLECT_ROLES },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventario',
    items: [
      { to: '/parts', label: 'Refacciones', icon: Package },
      { to: '/receipts', label: 'Entradas', icon: PackagePlus, roles: INVENTORY_EDITOR_ROLES },
      { to: '/services', label: 'Servicios', icon: Wrench },
      { to: '/packages', label: 'Paquetes', icon: ListChecks },
      { to: '/catalogs', label: 'Catálogos', icon: Tags, roles: INVENTORY_EDITOR_ROLES },
    ],
  },
  {
    id: 'purchases',
    label: 'Compras',
    items: [
      { to: '/suppliers', label: 'Proveedores', icon: Truck, roles: SUPPLIER_ROLES },
      { to: '/expenses', label: 'Gastos', icon: Banknote, roles: EXPENSE_ROLES },
      { to: '/payables', label: 'Por pagar', icon: Wallet, roles: PAYMENT_ROLES },
      { to: '/credit-notes', label: 'Notas de crédito', icon: Undo2, roles: PAYMENT_ROLES },
    ],
  },
  {
    id: 'admin',
    label: 'Administración',
    items: [
      { to: '/users', label: 'Usuarios', icon: UserCog, roles: ['admin'] },
      { to: '/workshop', label: 'Taller', icon: Building2, roles: ['admin'] },
    ],
  },
]

const allowed = (item: NavItem, role: Role) => !item.roles || item.roles.includes(role)

/** Secciones con las opciones que el rol puede ver; las vacías se quitan. */
export function sectionsFor(role: Role): NavSection[] {
  if (role === 'mechanic') return []
  return NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => allowed(i, role)) })).filter((s) => s.items.length > 0)
}

/** Opciones sueltas arriba del menú; la primera es el inicio del rol y lleva el contador. */
export const topItemsFor = (role: Role) => (role === 'mechanic' ? MECHANIC_ITEMS : [HOME_ITEM])

/** La opción está activa en su ruta y en las de abajo (`/orders/123`), salvo Inicio, que es exacta. */
export const isActive = (to: string, pathname: string) =>
  to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)

/** El mecánico solo entra a lo suyo; los demás roles los revisa cada pantalla. */
export const canVisit = (role: Role, pathname: string) =>
  role !== 'mechanic' || MECHANIC_ITEMS.some((i) => isActive(i.to, pathname))
