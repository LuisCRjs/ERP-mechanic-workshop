import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Estado de UI del menú lateral (nunca datos del servidor):
 * - qué secciones dejó abiertas o cerradas el usuario (se recuerda entre visitas);
 * - si el menú está abierto en pantallas chicas (no se recuerda).
 */
type SidebarState = {
  /** Sin valor = la sección sigue su estado por omisión (abierta si contiene la pantalla actual). */
  open: Record<string, boolean>
  setOpen: (id: string, open: boolean) => void
  mobileOpen: boolean
  setMobileOpen: (open: boolean) => void
}

export const useSidebar = create<SidebarState>()(
  persist(
    (set) => ({
      open: {},
      setOpen: (id, open) => set((s) => ({ open: { ...s.open, [id]: open } })),
      mobileOpen: false,
      setMobileOpen: (mobileOpen) => set({ mobileOpen }),
    }),
    { name: 'erp-sidebar', partialize: (s) => ({ open: s.open }) },
  ),
)
