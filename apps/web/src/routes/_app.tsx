import { COLLECT_ROLES, PAYMENT_ROLES, ROLE_LABELS, type Role, SUPPLIER_ROLES } from '@erp/shared'
import { createFileRoute, Link, Outlet, redirect, useRouter } from '@tanstack/react-router'
import { ChevronDown, LogOut, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { sessionQueryOptions, useCurrentUser } from '@/features/auth/session'
import { INVENTORY_EDITOR_ROLES } from '@/features/inventory/permissions'
import { ORDER_ROLES } from '@/features/orders/permissions'
import { authClient } from '@/lib/auth-client'

/** Layout de las pantallas que requieren sesión. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const user = await context.queryClient.ensureQueryData(sessionQueryOptions)
    if (!user) throw redirect({ to: '/login', search: { redirect: location.href } })
    return { user }
  },
  component: AppLayout,
})

const navigation: { to: string; label: string; roles?: Role[] }[] = [
  { to: '/', label: 'Inicio' },
  { to: '/orders', label: 'Órdenes', roles: ORDER_ROLES },
  { to: '/collections', label: 'Cobros', roles: [...COLLECT_ROLES] },
  { to: '/receivables', label: 'Por cobrar', roles: [...COLLECT_ROLES] },
  { to: '/customers', label: 'Clientes' },
  { to: '/vehicles', label: 'Vehículos' },
  { to: '/lookup', label: 'Consulta' },
  { to: '/parts', label: 'Refacciones' },
  { to: '/receipts', label: 'Entradas', roles: INVENTORY_EDITOR_ROLES },
  { to: '/suppliers', label: 'Proveedores', roles: [...SUPPLIER_ROLES] },
  { to: '/payables', label: 'Por pagar', roles: [...PAYMENT_ROLES] },
  { to: '/services', label: 'Servicios' },
  { to: '/catalogs', label: 'Catálogos', roles: INVENTORY_EDITOR_ROLES },
  { to: '/users', label: 'Usuarios', roles: ['admin'] },
  { to: '/workshop', label: 'Taller', roles: ['admin'] },
]

function AppLayout() {
  const user = useCurrentUser()
  const router = useRouter()
  const { queryClient } = Route.useRouteContext()

  async function logout() {
    await authClient.signOut()
    queryClient.clear()
    await router.navigate({ to: '/login' })
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2 font-semibold whitespace-nowrap">
            <Wrench className="size-5" aria-hidden />
            ERP Taller
          </Link>
          <nav className="flex items-center gap-0.5 overflow-x-auto text-sm whitespace-nowrap">
            {navigation
              .filter((n) => !n.roles || n.roles.includes(user.role))
              .map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  activeOptions={{ exact: n.to === '/' }}
                  className="rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  activeProps={{ className: 'bg-muted text-foreground font-medium' }}
                >
                  {n.label}
                </Link>
              ))}
          </nav>
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  {user.name}
                  <ChevronDown aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="font-medium">{user.name}</div>
                  <div className="text-xs text-muted-foreground">{user.email}</div>
                  <div className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={logout}>
                  <LogOut aria-hidden /> Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
