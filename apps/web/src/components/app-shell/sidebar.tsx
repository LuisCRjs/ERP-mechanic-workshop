import { ROLE_LABELS, type Workshop } from '@erp/shared'
import { Link, useRouterState } from '@tanstack/react-router'
import { ChevronDown, ChevronsUpDown, LogOut, Monitor, Moon, Search, Sun, Wrench, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { SessionUser } from '@/features/auth/session'
import { logoUrl } from '@/features/workshop/api'
import { THEME_MODE_LABELS, type ThemeMode, useThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { canVisit, isActive, type NavItem, type NavSection, SEARCH_ITEM, sectionsFor, topItemsFor } from './navigation'
import { useSidebar } from './sidebar-store'

const usePathname = () => useRouterState({ select: (s) => s.location.pathname })

/**
 * Menú lateral: la búsqueda (Consulta) arriba, Inicio y las secciones
 * desplegables con las pantallas que el rol puede ver; el usuario abajo.
 * En pantallas grandes queda fijo a la izquierda; en chicas se abre sobre el contenido.
 */
export function Sidebar({
  user,
  workshop,
  pendingCount = 0,
  onLogout,
}: {
  user: SessionUser
  /** Mientras carga, se muestra el nombre genérico. */
  workshop?: Workshop
  /** Pendientes: junto a Inicio (mostrador) o a Mis órdenes (mecánico). */
  pendingCount?: number
  onLogout: () => void
}) {
  const { mode, setMode } = useThemeMode()
  const pathname = usePathname()
  const { open, setOpen, mobileOpen, setMobileOpen } = useSidebar()
  const sections = sectionsFor(user.role)
  const activeSection = sections.find((s) => s.items.some((i) => isActive(i.to, pathname)))

  // Al llegar a una pantalla, su sección se abre aunque el usuario la hubiera cerrado.
  // Solo al cambiar de pantalla: estando en ella, el usuario puede volver a cerrarla.
  const lastPath = useRef<string | null>(null)
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (activeSection && open[activeSection.id] === false) setOpen(activeSection.id, true)
  }, [pathname, activeSection, open, setOpen])

  // En pantallas chicas, el menú se cierra al navegar.
  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen])

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
      <aside
        id="app-sidebar"
        aria-label="Menú principal"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-background transition-transform md:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
          <WorkshopBrand workshop={workshop} />
          {canVisit(user.role, SEARCH_ITEM.to) ? <SearchButton active={isActive(SEARCH_ITEM.to, pathname)} className="ml-auto" /> : null}
          <button
            type="button"
            aria-label="Cerrar menú"
            className="ml-auto rounded-md p-1.5 text-muted-foreground hover:bg-muted md:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 text-sm">
          <ul className="grid gap-0.5">
            {topItemsFor(user.role).map((item, i) => (
              <li key={item.to}>
                <NavLink item={item} active={isActive(item.to, pathname)} count={i === 0 ? pendingCount : 0} />
              </li>
            ))}
          </ul>
          {sections.map((section) => (
            <Section
              key={section.id}
              section={section}
              pathname={pathname}
              open={open[section.id] ?? section === activeSection}
              onToggle={(value) => setOpen(section.id, value)}
            />
          ))}
        </nav>

        <div className="shrink-0 border-t p-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
              <span className="grid min-w-0 flex-1">
                <span className="truncate font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <div className="font-medium">{user.name}</div>
                <div className="text-xs text-muted-foreground">{user.email}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Apariencia</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setMode(v as ThemeMode)}>
                {THEME_MODES.map(({ mode: m, icon: Icon }) => (
                  <DropdownMenuRadioItem key={m} value={m} onSelect={(e) => e.preventDefault()}>
                    <Icon aria-hidden /> {THEME_MODE_LABELS[m]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onLogout}>
                <LogOut aria-hidden /> Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  )
}

const THEME_MODES = [
  { mode: 'light', icon: Sun },
  { mode: 'dark', icon: Moon },
  { mode: 'system', icon: Monitor },
] as const satisfies readonly { mode: ThemeMode; icon: unknown }[]

/** Logo y nombre del taller (lleva a Inicio); sin logo, una llave. */
export function WorkshopBrand({ workshop }: { workshop?: Workshop }) {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2 font-semibold" title={workshop?.name}>
      {workshop?.logoUpdatedAt ? (
        // Fondo blanco: el logo es el de la cotización (pensado para papel) y en oscuro se perdería.
        <img
          src={logoUrl(workshop.logoUpdatedAt)}
          alt=""
          className="h-8 max-w-16 shrink-0 rounded bg-white object-contain px-1"
        />
      ) : (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Wrench className="size-4" aria-hidden />
        </span>
      )}
      <span className="truncate">{workshop?.name ?? 'ERP Taller'}</span>
    </Link>
  )
}

/** Ícono de búsqueda: abre la Consulta (refacciones por placas o vehículo). */
export function SearchButton({ active, className }: { active: boolean; className?: string }) {
  return (
    <Link
      to={SEARCH_ITEM.to}
      aria-label={SEARCH_ITEM.label}
      title={SEARCH_ITEM.label}
      className={cn(
        'rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground',
        active && 'bg-brand-soft text-brand',
        className,
      )}
    >
      <Search className="size-4" aria-hidden />
    </Link>
  )
}

function Section({
  section,
  pathname,
  open,
  onToggle,
}: {
  section: NavSection
  pathname: string
  open: boolean
  onToggle: (open: boolean) => void
}) {
  const listId = `nav-section-${section.id}`
  const hasActive = section.items.some((i) => isActive(i.to, pathname))
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => onToggle(!open)}
        className={cn(
          'flex w-full items-center rounded-md px-2 py-1 text-xs font-medium tracking-wide text-muted-foreground uppercase hover:bg-muted hover:text-foreground',
          hasActive && !open && 'text-foreground',
        )}
      >
        {section.label}
        <ChevronDown className={cn('ml-auto size-4 transition-transform', !open && '-rotate-90')} aria-hidden />
      </button>
      {open ? (
        <ul id={listId} className="mt-0.5 grid gap-0.5">
          {section.items.map((item) => (
            <li key={item.to}>
              <NavLink item={item} active={isActive(item.to, pathname)} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function NavLink({ item, active, count = 0 }: { item: NavItem; active: boolean; count?: number }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground',
        active && 'bg-brand-soft font-medium text-brand hover:bg-brand-soft hover:text-brand',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {item.label}
      {count > 0 ? (
        <span className="ml-auto rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
          {count}
          <span className="sr-only"> pendientes</span>
        </span>
      ) : null}
    </Link>
  )
}
