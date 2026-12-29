import { useBlocker } from '@tanstack/react-router'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/*
 * Una sola pregunta para no perder lo escrito:
 * - `useUnsavedChanges`: formularios que son una pantalla (menú, Atrás, Cancelar, cerrar la pestaña).
 * - `useCloseGuard`: formularios dentro de una ventana (Cancelar, la X, Escape).
 * - `useConfirmLeave`: acciones que sacan de la pantalla antes de navegar (cerrar sesión).
 *
 * `isDirty` debe leerse al dibujar (`const { isDirty } = form.formState`): React Hook
 * Form solo lo calcula si alguien lo lee ahí. Lo que se escribe con `setValue`
 * cuenta como cambio solo con `{ shouldDirty: true }`.
 */

/** "¿Salir sin guardar?". Lo principal es quedarse. */
export function LeaveDialog({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onStay()}>
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        className="sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          stay.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>¿Salir sin guardar?</DialogTitle>
          <DialogDescription>Se perderá lo que escribiste.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" className="text-destructive" onClick={onLeave}>
            Salir sin guardar
          </Button>
          <Button ref={stay} type="button" onClick={onStay}>
            Seguir aquí
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Pantallas abiertas con cambios sin guardar (para `useConfirmLeave`). */
const pending = new Set<{ allowLeaving: () => void }>()

/**
 * Pregunta antes de salir de una pantalla con cambios. Llama a `allowLeaving`
 * al guardar, justo antes de navegar, y dibuja `leaveDialog` en la pantalla.
 */
export function useUnsavedChanges(
  isDirty: boolean,
  {
    enabled = true,
    includeSearch = false,
  }: {
    enabled?: boolean
    /** Preguntar también si solo cambia la búsqueda de la dirección (pestañas). */
    includeSearch?: boolean
  } = {},
): { allowLeaving: () => void; leaveDialog: ReactNode } {
  const allowed = useRef(false)
  const blocks = enabled && isDirty
  const blocker = useBlocker({
    shouldBlockFn: useCallback(
      ({ current, next }: { current: { pathname: string; search: unknown }; next: { pathname: string; search: unknown } }) =>
        blocks &&
        !allowed.current &&
        (current.pathname !== next.pathname || (includeSearch && JSON.stringify(current.search) !== JSON.stringify(next.search))),
      [blocks, includeSearch],
    ),
    // Por omisión el navegador preguntaría siempre, aunque no haya cambios.
    enableBeforeUnload: useCallback(() => blocks && !allowed.current, [blocks]),
    withResolver: true,
  })
  const allowLeaving = useCallback(() => {
    allowed.current = true
  }, [])

  useEffect(() => {
    if (!blocks) return
    const entry = { allowLeaving }
    pending.add(entry)
    return () => {
      pending.delete(entry)
    }
  }, [blocks, allowLeaving])

  return {
    allowLeaving,
    leaveDialog: <LeaveDialog open={blocker.status === 'blocked'} onStay={() => blocker.reset?.()} onLeave={() => blocker.proceed?.()} />,
  }
}

/** Pregunta antes de cerrar una ventana con cambios. Usa `requestClose` en Cancelar y en `onOpenChange`. */
export function useCloseGuard(isDirty: boolean, onClose: () => void): { requestClose: () => void; leaveDialog: ReactNode } {
  const [asking, setAsking] = useState(false)
  return {
    requestClose: () => (isDirty ? setAsking(true) : onClose()),
    leaveDialog: (
      <LeaveDialog
        open={asking}
        onStay={() => setAsking(false)}
        onLeave={() => {
          setAsking(false)
          onClose()
        }}
      />
    ),
  }
}

/** Para acciones que terminan en otra pantalla: pregunta primero si algo quedó sin guardar. */
export function useConfirmLeave(action: () => void): { run: () => void; leaveDialog: ReactNode } {
  const [asking, setAsking] = useState(false)
  return useMemo(
    () => ({
      run: () => (pending.size > 0 ? setAsking(true) : action()),
      leaveDialog: (
        <LeaveDialog
          open={asking}
          onStay={() => setAsking(false)}
          onLeave={() => {
            setAsking(false)
            for (const p of pending) p.allowLeaving()
            action()
          }}
        />
      ),
    }),
    [asking, action],
  )
}
