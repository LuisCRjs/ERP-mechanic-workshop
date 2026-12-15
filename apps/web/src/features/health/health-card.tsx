import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useHealth } from './api'

function Row({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  const Icono = ok ? CircleCheck : CircleAlert
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className={`flex items-center gap-1.5 font-medium ${ok ? 'text-emerald-600' : 'text-destructive'}`}>
        <Icono className="size-4" aria-hidden />
        {text}
      </span>
    </div>
  )
}

export function HealthCard() {
  const { data, isPending, isError, refetch, isFetching } = useHealth()

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Estado del sistema</CardTitle>
        <CardDescription>Conexión entre la web, la API y la base de datos.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y text-sm">
        {isPending ? (
          <div className="flex items-center gap-2 py-2 text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Consultando…
          </div>
        ) : isError ? (
          <Row label="API" ok={false} text="Sin respuesta" />
        ) : (
          <>
            <Row label="API" ok text="En línea" />
            <Row label="Base de datos" ok={data.db === 'ok'} text={data.db === 'ok' ? 'Conectada' : 'Sin conexión'} />
            <div className="flex items-center justify-between py-2">
              <span className="text-muted-foreground">Versión</span>
              <span className="font-mono text-xs">{data.version}</span>
            </div>
          </>
        )}
        <div className="pt-4">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Actualizando…' : 'Volver a comprobar'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
