import { createFileRoute, Link, Outlet, redirect, useRouter, useRouterState } from '@tanstack/react-router'
import { Menu, Wrench } from 'lucide-react'
import { isActive, SEARCH_ITEM } from '@/components/app-shell/navigation'
import { SearchButton, Sidebar } from '@/components/app-shell/sidebar'
import { useSidebar } from '@/components/app-shell/sidebar-store'
import { sessionQueryOptions, useCurrentUser } from '@/features/auth/session'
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

function AppLayout() {
  const user = useCurrentUser()
  const router = useRouter()
  const { queryClient } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { mobileOpen, setMobileOpen } = useSidebar()

  async function logout() {
    await authClient.signOut()
    queryClient.clear()
    await router.navigate({ to: '/login' })
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <Sidebar user={user} onLogout={logout} />
      <div className="md:pl-60">
        {/* En pantallas chicas el menú se abre con este botón. */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background px-3 md:hidden">
          <button
            type="button"
            aria-label="Abrir menú"
            aria-controls="app-sidebar"
            aria-expanded={mobileOpen}
            className="rounded-md p-1.5 hover:bg-muted"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Wrench className="size-5" aria-hidden />
            ERP Taller
          </Link>
          <SearchButton active={isActive(SEARCH_ITEM.to, pathname)} className="ml-auto" />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
