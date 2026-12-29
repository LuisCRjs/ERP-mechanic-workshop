import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useHealth } from './api'

/** Aviso arriba de cualquier pantalla, solo cuando el sistema está fallando. */
export function HealthAlert() {
  const { data, isError, refetch, isFetching } = useHealth()
  if (!isError && (!data || data.db === 'ok')) return null
  return (
    <Alert variant="destructive" className="mb-6">
      <CircleAlert aria-hidden />
      <AlertTitle className="line-clamp-none">{isError ? 'El sistema no responde' : 'No se puede abrir la información del taller'}</AlertTitle>
      <AlertDescription>
        <p>{isError ? 'Revisa tu internet. Por ahora no se guarda nada de lo que hagas.' : 'Por ahora no se guarda nada de lo que hagas.'}</p>
        <Button variant="outline" size="sm" className="mt-2 text-foreground" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Revisando…' : 'Volver a intentar'}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
