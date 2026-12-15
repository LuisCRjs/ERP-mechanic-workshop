import { ROL_ETIQUETAS, type Rol } from '@erp/shared'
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
import { sesionQueryOptions, useUsuarioActual } from '@/features/auth/sesion'
import { authClient } from '@/lib/auth-client'

/** Layout de las pantallas que requieren sesión. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const usuario = await context.queryClient.ensureQueryData(sesionQueryOptions)
    if (!usuario) throw redirect({ to: '/login', search: { redirect: location.href } })
    return { usuario }
  },
  component: AppLayout,
})

const navegacion: { to: string; etiqueta: string; roles?: Rol[] }[] = [
  { to: '/', etiqueta: 'Inicio' },
  { to: '/clientes', etiqueta: 'Clientes' },
  { to: '/usuarios', etiqueta: 'Usuarios', roles: ['admin'] },
]

function AppLayout() {
  const usuario = useUsuarioActual()
  const router = useRouter()
  const { queryClient } = Route.useRouteContext()

  async function salir() {
    await authClient.signOut()
    queryClient.clear()
    await router.navigate({ to: '/login' })
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Wrench className="size-5" aria-hidden />
            ERP Taller
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {navegacion
              .filter((n) => !n.roles || n.roles.includes(usuario.role))
              .map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  activeOptions={{ exact: n.to === '/' }}
                  className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  activeProps={{ className: 'bg-muted text-foreground font-medium' }}
                >
                  {n.etiqueta}
                </Link>
              ))}
          </nav>
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  {usuario.name}
                  <ChevronDown aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="font-medium">{usuario.name}</div>
                  <div className="text-xs text-muted-foreground">{usuario.email}</div>
                  <div className="text-xs text-muted-foreground">{ROL_ETIQUETAS[usuario.role]}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={salir}>
                  <LogOut aria-hidden /> Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
