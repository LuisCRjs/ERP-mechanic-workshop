import { can, type Permission, type Role } from '@erp/shared'
import {
  Building2,
  Banknote,
  Car,
  CarFront,
  FileCheck,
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

export type NavItem = { to: string; label: string; icon: LucideIcon; permission?: Permission }
/** `defaultOpen`: abierta mientras el usuario no la cierre. */
export type NavSection = { id: string; label: string; items: NavItem[]; defaultOpen?: boolean }

/** Lo de todos los días en el mostrador: siempre a la vista, arriba de las secciones. */
export const DAILY_ITEMS: NavItem[] = [
  { to: '/', label: 'Inicio', icon: House },
  { to: '/orders', label: 'Órdenes', icon: ClipboardList, permission: 'orders.use' },
  { to: '/customers', label: 'Clientes', icon: Users },
  { to: '/vehicles', label: 'Vehículos', icon: Car },
]

/** Lo único que ve el mecánico, en el menú y por dirección. */
export const MECHANIC_ITEMS: NavItem[] = [
  { to: '/work', label: 'Mis órdenes', icon: ClipboardList },
  { to: '/parts', label: 'Refacciones', icon: Package },
]

/**
 * Secciones del menú lateral, en orden. Cada opción pide el mismo permiso que su
 * pantalla; una sección sin opciones para el rol no se muestra.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'cash',
    label: 'Caja',
    defaultOpen: true,
    items: [
      { to: '/collections', label: 'Cobros', icon: HandCoins, permission: 'payments.collect' },
      { to: '/receivables', label: 'Por cobrar', icon: ReceiptText, permission: 'payments.collect' },
      { to: '/invoices', label: 'Facturas', icon: FileCheck, permission: 'invoices.issue' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventario',
    items: [
      { to: '/parts', label: 'Refacciones', icon: Package },
      { to: '/lookup', label: 'Refacciones por vehículo', icon: CarFront },
      { to: '/receipts', label: 'Entradas', icon: PackagePlus, permission: 'inventory.edit' },
      { to: '/services', label: 'Servicios', icon: Wrench },
      { to: '/packages', label: 'Paquetes', icon: ListChecks },
      { to: '/catalogs', label: 'Catálogos', icon: Tags, permission: 'inventory.edit' },
    ],
  },
  {
    id: 'purchases',
    label: 'Compras',
    items: [
      { to: '/suppliers', label: 'Proveedores', icon: Truck, permission: 'suppliers.use' },
      { to: '/expenses', label: 'Gastos', icon: Banknote, permission: 'expenses.use' },
      { to: '/payables', label: 'Por pagar', icon: Wallet, permission: 'suppliers.pay' },
      { to: '/credit-notes', label: 'Notas de crédito', icon: Undo2, permission: 'suppliers.pay' },
    ],
  },
  {
    id: 'admin',
    label: 'Administración',
    items: [
      { to: '/users', label: 'Usuarios', icon: UserCog, permission: 'users.manage' },
      { to: '/workshop', label: 'Taller', icon: Building2, permission: 'workshop.manage' },
    ],
  },
]

const allowed = (item: NavItem, role: Role) => !item.permission || can(role, item.permission)

/** Secciones con las opciones que el rol puede ver; las vacías se quitan. */
export function sectionsFor(role: Role): NavSection[] {
  if (role === 'mechanic') return []
  return NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => allowed(i, role)) })).filter((s) => s.items.length > 0)
}

/** Opciones sueltas arriba del menú; la primera es el inicio del rol y lleva el contador. */
export const topItemsFor = (role: Role) => (role === 'mechanic' ? MECHANIC_ITEMS : DAILY_ITEMS.filter((i) => allowed(i, role)))

/** La opción está activa en su ruta y en las de abajo (`/orders/123`), salvo Inicio, que es exacta. */
export const isActive = (to: string, pathname: string) =>
  to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)

/** El mecánico solo entra a lo suyo; los demás roles los revisa cada pantalla. */
export const canVisit = (role: Role, pathname: string) =>
  role !== 'mechanic' || MECHANIC_ITEMS.some((i) => isActive(i.to, pathname))

/** El buscador general junta órdenes, vehículos, clientes y refacciones: es del mostrador. */
export const canSearch = (role: Role) => can(role, 'orders.use')
