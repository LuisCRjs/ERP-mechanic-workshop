import type * as React from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

/** Pestañas (Radix): se cambian con clic o con las flechas del teclado. */
function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn('grid gap-4', className)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn('flex overflow-x-auto overflow-y-hidden border-b', className)}
      {...props}
    />
  )
}

/** La activa: fondo gris y una barrita del color del taller debajo del texto. */
function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'relative inline-flex shrink-0 items-center gap-2 rounded-t-md px-4 py-2.5 touch:min-h-11 text-sm font-medium whitespace-nowrap text-foreground/75 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
        'after:absolute after:inset-x-4 after:bottom-0 after:h-1 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity',
        'data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:after:opacity-100',
        '[&_svg]:size-4 [&_svg]:shrink-0',
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('outline-none', className)} {...props} />
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
