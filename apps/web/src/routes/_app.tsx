import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect, useRouter, useRouterState } from '@tanstack/react-router'
import { Menu } from 'lucide-react'
import { useEffect } from 'react'
import { canVisit, isActive, SEARCH_ITEM } from '@/components/app-shell/navigation'
import { SearchButton, Sidebar, WorkshopBrand } from '@/components/app-shell/sidebar'
import { useSidebar } from '@/components/app-shell/sidebar-store'
import { sessionQueryOptions, useCurrentUser } from '@/features/auth/session'
import { usePendingNotice } from '@/features/orders/use-pending-notice'
import { useWorkNotice } from '@/features/work/work-news'
import { workshopQueryOptions } from '@/features/workshop/api'
import { authClient } from '@/lib/auth-client'
import { applyBrand } from '@/lib/theme'

/** Layout de las pantallas que requieren sesión. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const user = await context.queryClient.ensureQueryData(sessionQueryOptions)
    if (!user) throw redirect({ to: '/login', search: { redirect: location.href } })
    if (!canVisit(user.role, location.pathname)) throw redirect({ to: '/work' })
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
  // Cada uno consulta solo si le toca a ese rol.
  const pendingCount = usePendingNotice(user.role) + useWorkNotice(user.role)
  const { data: workshop } = useQuery(workshopQueryOptions)

  // La app toma el color del taller; se recuerda para pintarlo al recargar sin esperar a la API.
  const brandColor = workshop?.brandColor
  useEffect(() => {
    if (brandColor !== undefined) applyBrand(brandColor)
  }, [brandColor])

  async function logout() {
    await authClient.signOut()
    queryClient.clear()
    await router.navigate({ to: '/login' })
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <Sidebar user={user} workshop={workshop} pendingCount={pendingCount} onLogout={logout} />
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
          <WorkshopBrand workshop={workshop} />
          {canVisit(user.role, SEARCH_ITEM.to) ? <SearchButton active={isActive(SEARCH_ITEM.to, pathname)} className="ml-auto" /> : null}
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
