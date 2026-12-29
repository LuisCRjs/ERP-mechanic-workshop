import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Filtro que se prende y se apaga. Prendido lleva palomita, no solo color. */
export function FilterToggle({
  pressed,
  onChange,
  className,
  children,
}: {
  pressed: boolean
  onChange: (pressed: boolean) => void
  className?: string
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={pressed}
      className={cn('px-3', pressed && 'border-brand bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand', className)}
      onClick={() => onChange(!pressed)}
    >
      {pressed ? <Check aria-hidden /> : null}
      {children}
    </Button>
  )
}
