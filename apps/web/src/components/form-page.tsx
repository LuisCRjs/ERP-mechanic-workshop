import { Link, type LinkProps } from '@tanstack/react-router'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/** Formulario que ocupa la pantalla: su barra de acciones (`FormActions`) queda siempre al fondo. */
export const formPageClass = 'flex min-h-[calc(100svh-5.5rem)] min-w-0 flex-col gap-5 md:min-h-[calc(100svh-2rem)]'

/** Regreso, título y, si hace falta, un botón a la derecha. */
export function FormHeader({
  back,
  title,
  description,
  children,
}: {
  back: { to: LinkProps['to']; label: string }
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="grid gap-2">
      <div>
        <Link to={back.to} className="-my-2.5 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> {back.label}
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {children}
      </div>
    </div>
  )
}

/** Tarjeta de un formulario; sus partes se separan con una línea. */
export function FormCard({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('min-w-0 divide-y rounded-xl border bg-card text-card-foreground shadow-sm', className)}>{children}</div>
}

export function FormPart({ title, action, children, label }: { title?: ReactNode; action?: ReactNode; label?: string; children?: ReactNode }) {
  return (
    <section aria-label={label} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:px-6 sm:py-5">
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="flex items-center gap-2.5 font-semibold">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/**
 * Parte de un formulario que empieza cerrada ("Más datos"). Se abre sola si
 * alguno de sus datos tiene error, y cerrada dice cuántos hay por corregir.
 */
export function MoreFields({
  title,
  summary,
  errors = 0,
  inset = true,
  children,
}: {
  title: string
  /** Qué hay adentro, o lo que ya se llenó. */
  summary: string
  /** Cuántos de sus datos tienen error. */
  errors?: number
  /** Con el margen de una parte de la tarjeta; si no, a ras del contenido. */
  inset?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (errors) setOpen(true)
  }, [errors])
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group min-w-0">
      <summary
        className={cn(
          'flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-md py-3 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden',
          inset && 'px-4 sm:px-6',
        )}
      >
        <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
        <span className="grid min-w-0">
          <span className="font-semibold">{title}</span>
          {errors ? (
            <span className="text-sm text-destructive">{errors === 1 ? 'Hay 1 dato por corregir' : `Hay ${errors} datos por corregir`}</span>
          ) : (
            <span className="text-sm text-muted-foreground">{summary}</span>
          )}
        </span>
      </summary>
      <div className={cn('border-t', !inset && 'pt-4')}>{children}</div>
    </details>
  )
}
