import { ROLE_LABELS, type Workshop } from '@erp/shared'
import { Link, useRouterState } from '@tanstack/react-router'
import { ChevronDown, ChevronsUpDown, LogOut, Monitor, Moon, Search, Sun, Wrench, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useEffect, useId, useRef } from 'react'
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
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
import { useConfirmLeave } from '@/components/unsaved-changes'
import type { SessionUser } from '@/features/auth/session'
import { logoUrl } from '@/features/workshop/api'
import { THEME_MODE_LABELS, type ThemeMode, useThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { canSearch, isActive, type NavItem, type NavSection, sectionsFor, topItemsFor } from './navigation'
import { useSidebar } from './sidebar-store'

/** Contorno del teclado por dentro: el menú recorta lo que se sale. */
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'

/** Botón de solo ícono del encabezado y del menú en celular. */
export const ICON_BUTTON = cn('inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted', FOCUS)

const usePathname = () => useRouterState({ select: (s) => s.location.pathname })

type SidebarProps = {
  user: SessionUser
  /** Mientras carga, se muestra el nombre genérico. */
  workshop?: Workshop
  /** Pendientes: junto a Inicio (mostrador) o a Mis órdenes (mecánico). */
  pendingCount?: number
  onLogout: () => void
}

/** El botón que abre el menú en pantallas chicas; al cerrarlo, el foco regresa ahí. */
export const MENU_BUTTON_ID = 'open-menu'

/**
 * Menú lateral: el buscador, lo de todos los días y las secciones desplegables
 * con las pantallas que el rol puede ver; el usuario abajo. En pantallas grandes
 * queda fijo a la izquierda; en chicas es un diálogo sobre el contenido.
 */
export function Sidebar(props: SidebarProps) {
  const pathname = usePathname()
  const { open, setOpen, mobileOpen, setMobileOpen } = useSidebar()
  const activeSection = sectionsFor(props.user.role).find((s) => s.items.some((i) => isActive(i.to, pathname)))

  // Al llegar a una pantalla, su sección se abre aunque el usuario la hubiera cerrado.
  // Solo al cambiar de pantalla: estando en ella, el usuario puede volver a cerrarla.
  const lastPath = useRef<string | null>(null)
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (activeSection && open[activeSection.id] === false) setOpen(activeSection.id, true)
  }, [pathname, activeSection, open, setOpen])

  // Cerrar sesión no pasa por el aviso de cambiar de pantalla: aquí se pregunta si algo quedó sin guardar.
  const { run: logout, leaveDialog } = useConfirmLeave(props.onLogout)
  function onLogout() {
    setMobileOpen(false)
    logout()
  }

  // En pantallas chicas, el menú se cierra al navegar.
  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen])

  // Si la pantalla crece (se gira la tableta), el menú fijo ya se ve: el diálogo sobra.
  useEffect(() => {
    if (!mobileOpen) return
    const wide = window.matchMedia('(min-width: 48rem)')
    const close = () => setMobileOpen(false)
    wide.addEventListener('change', close)
    return () => wide.removeEventListener('change', close)
  }, [mobileOpen, setMobileOpen])

  return (
    <>
      {leaveDialog}
      <aside
        aria-label="Menú principal"
        className="fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-background max-md:hidden"
      >
        <SidebarContent {...props} onLogout={onLogout} pathname={pathname} />
      </aside>
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPortal>
          <DialogOverlay className="md:hidden" />
          <DialogPrimitive.Content
            id="app-sidebar"
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r bg-background outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left motion-reduce:animate-none md:hidden"
            onOpenAutoFocus={(e) => {
              // Empieza en la pantalla actual; si no está a la vista, en lo primero del menú.
              const current = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('nav [aria-current="page"]')
              if (!current) return
              e.preventDefault()
              current.focus()
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              document.getElementById(MENU_BUTTON_ID)?.focus()
            }}
          >
            <DialogTitle className="sr-only">Menú principal</DialogTitle>
            <SidebarContent {...props} onLogout={onLogout} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </>
  )
}

/** Lo de adentro del menú. Con `onNavigate` (celular) se cierra al elegir, aunque sea la pantalla actual. */
function SidebarContent({
  user,
  workshop,
  pendingCount = 0,
  onLogout,
  pathname,
  onNavigate,
}: SidebarProps & { pathname: string; onNavigate?: () => void }) {
  const { mode, setMode } = useThemeMode()
  const { open, setOpen, setSearchOpen } = useSidebar()
  const idPrefix = useId()
  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <WorkshopBrand workshop={workshop} onClick={onNavigate} />
        {onNavigate ? (
          <DialogClose className={cn(ICON_BUTTON, 'ml-auto')} aria-label="Cerrar menú">
            <X className="size-5" aria-hidden />
          </DialogClose>
        ) : null}
      </div>

      {!onNavigate && canSearch(user.role) ? (
        <div className="shrink-0 px-2 pt-3">
          <button
            type="button"
            className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-2.5 text-sm text-muted-foreground shadow-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring touch:h-11"
            onClick={() => setSearchOpen(true)}
          >
            <Search className="size-4 shrink-0" aria-hidden /> Buscar
            <kbd className="ml-auto font-sans text-xs" aria-hidden>
              Ctrl K
            </kbd>
          </button>
        </div>
      ) : null}

      <nav className="flex-1 overflow-y-auto px-2 py-3 text-sm">
        <ul className="grid gap-0.5">
          {topItemsFor(user.role).map((item, i) => (
            <li key={item.to}>
              <NavLink item={item} active={isActive(item.to, pathname)} count={i === 0 ? pendingCount : 0} onClick={onNavigate} />
            </li>
          ))}
        </ul>
        {sectionsFor(user.role).map((section) => (
          <Section
            key={section.id}
            listId={`${idPrefix}-${section.id}`}
            section={section}
            pathname={pathname}
            open={open[section.id] ?? (section.defaultOpen || section.items.some((i) => isActive(i.to, pathname)))}
            onToggle={(value) => setOpen(section.id, value)}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <div className="shrink-0 border-t p-2">
        <DropdownMenu>
          <DropdownMenuTrigger className={cn('flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted', FOCUS)}>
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
    </>
  )
}

const THEME_MODES = [
  { mode: 'light', icon: Sun },
  { mode: 'dark', icon: Moon },
  { mode: 'system', icon: Monitor },
] as const satisfies readonly { mode: ThemeMode; icon: unknown }[]

/** Logo y nombre del taller (lleva a Inicio); sin logo, una llave. */
export function WorkshopBrand({ workshop, onClick }: { workshop?: Workshop; onClick?: () => void }) {
  return (
    <Link
      to="/"
      onClick={onClick}
      className={cn('flex min-w-0 items-center gap-2 rounded-md font-semibold touch:min-h-11', FOCUS)}
      title={workshop?.name}
    >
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

function Section({
  listId,
  section,
  pathname,
  open,
  onToggle,
  onNavigate,
}: {
  listId: string
  section: NavSection
  pathname: string
  open: boolean
  onToggle: (open: boolean) => void
  onNavigate?: () => void
}) {
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => onToggle(!open)}
        className={cn('flex min-h-8 w-full items-center rounded-md px-2 font-medium hover:bg-muted touch:min-h-11 touch:text-base', FOCUS)}
      >
        {section.label}
        <ChevronDown className={cn('ml-auto size-4 text-muted-foreground transition-transform motion-reduce:transition-none', !open && '-rotate-90')} aria-hidden />
      </button>
      {open ? (
        <ul id={listId} className="mt-0.5 grid gap-0.5">
          {section.items.map((item) => (
            <li key={item.to}>
              <NavLink item={item} active={isActive(item.to, pathname)} onClick={onNavigate} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function NavLink({ item, active, count = 0, onClick }: { item: NavItem; active: boolean; count?: number; onClick?: () => void }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-8 items-center gap-2.5 rounded-md px-2 text-muted-foreground hover:bg-muted hover:text-foreground touch:min-h-11 touch:text-base',
        FOCUS,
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
