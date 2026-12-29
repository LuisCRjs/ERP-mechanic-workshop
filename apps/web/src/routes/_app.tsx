import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect, useRouter } from '@tanstack/react-router'
import { Menu, Search } from 'lucide-react'
import { useEffect } from 'react'
import { canSearch, canVisit } from '@/components/app-shell/navigation'
import { ICON_BUTTON, MENU_BUTTON_ID, Sidebar, WorkshopBrand } from '@/components/app-shell/sidebar'
import { useSidebar } from '@/components/app-shell/sidebar-store'
import { sessionQueryOptions, useCurrentUser } from '@/features/auth/session'
import { HealthAlert } from '@/features/health/health-alert'
import { usePendingNotice } from '@/features/orders/use-pending-notice'
import { SearchDialog } from '@/features/search/search-dialog'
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
  const { mobileOpen, setMobileOpen, setSearchOpen } = useSidebar()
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
      {canSearch(user.role) ? <SearchDialog role={user.role} /> : null}
      <div className="md:pl-60">
        {/* En pantallas chicas el menú se abre con este botón. */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b bg-background px-1.5 md:hidden">
          <button
            type="button"
            id={MENU_BUTTON_ID}
            aria-label="Abrir menú"
            aria-controls="app-sidebar"
            aria-expanded={mobileOpen}
            className={ICON_BUTTON}
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <WorkshopBrand workshop={workshop} />
          {canSearch(user.role) ? (
            <button type="button" aria-label="Buscar" className={`${ICON_BUTTON} ml-auto`} onClick={() => setSearchOpen(true)}>
              <Search className="size-5" aria-hidden />
            </button>
          ) : null}
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
          <HealthAlert />
          <Outlet />
        </main>
      </div>
    </div>
  )
}
