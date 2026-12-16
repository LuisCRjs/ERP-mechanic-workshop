import { createFileRoute } from '@tanstack/react-router'
import { useCurrentUser } from '@/features/auth/session'
import { HealthCard } from '@/features/health/health-card'

export const Route = createFileRoute('/_app/')({
  component: Inicio,
})

function Inicio() {
  const user = useCurrentUser()
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hola, {user.name}</h1>
        <p className="text-muted-foreground">Usa el menú de la izquierda para moverte por el sistema; la lupa de arriba abre la Consulta por placas o vehículo.</p>
      </div>
      <HealthCard />
    </div>
  )
}
