import { createFileRoute } from '@tanstack/react-router'
import { useUsuarioActual } from '@/features/auth/sesion'
import { HealthCard } from '@/features/health/health-card'

export const Route = createFileRoute('/_app/')({
  component: Inicio,
})

function Inicio() {
  const usuario = useUsuarioActual()
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hola, {usuario.name}</h1>
        <p className="text-muted-foreground">Aquí vivirán clientes, vehículos y órdenes.</p>
      </div>
      <HealthCard />
    </div>
  )
}
