import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** Parte de una tarjeta de Taller: qué es a la izquierda y sus datos a la derecha. */
export function SettingsSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-4 border-t px-4 py-6 first:border-t-0 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]"
    >
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** El guardar de cada pestaña. En celular queda fijo abajo mientras haya cambios. */
export function SaveBar({
  label,
  dirty,
  saving,
  onDiscard,
  onSave,
}: {
  label: string
  dirty: boolean
  saving: boolean
  onDiscard: () => void
  /** Sin esto, el botón envía el formulario. */
  onSave?: () => void
}) {
  return (
    <div
      data-dirty={dirty}
      className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-4 max-sm:data-[dirty=true]:fixed max-sm:data-[dirty=true]:inset-x-0 max-sm:data-[dirty=true]:bottom-0 max-sm:data-[dirty=true]:z-20 max-sm:data-[dirty=true]:bg-background max-sm:data-[dirty=true]:pt-3 max-sm:data-[dirty=true]:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
    >
      {dirty ? (
        <>
          <p className="mr-auto text-sm text-muted-foreground max-sm:w-full">Tienes cambios sin guardar.</p>
          <Button type="button" variant="ghost" disabled={saving} onClick={onDiscard}>
            Descartar
          </Button>
        </>
      ) : null}
      <Button type={onSave ? 'button' : 'submit'} className="max-sm:flex-1" disabled={!dirty || saving} onClick={onSave}>
        {saving ? 'Guardando…' : label}
      </Button>
    </div>
  )
}
