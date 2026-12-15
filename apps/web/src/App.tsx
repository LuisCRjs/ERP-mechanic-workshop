import { Wrench } from 'lucide-react'
import { HealthCard } from '@/features/health/health-card'

export function App() {
  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Wrench className="size-5" aria-hidden />
          <span className="font-semibold">ERP Taller</span>
        </div>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-16">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Bienvenido</h1>
          <p className="text-muted-foreground">El esqueleto está andando. Aquí vivirán clientes, vehículos y órdenes.</p>
        </div>
        <HealthCard />
      </main>
    </div>
  )
}
