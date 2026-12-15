import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { Wrench } from 'lucide-react'
import { z } from 'zod'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LoginForm } from '@/features/auth/login-form'
import { sesionQueryOptions } from '@/features/auth/sesion'

/** Solo rutas internas, para no redirigir a otro sitio tras el login. */
const rutaInterna = z
  .string()
  .refine((r) => r.startsWith('/') && !r.startsWith('//'))
  .optional()
  .catch(undefined)

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: rutaInterna }),
  beforeLoad: async ({ context, search }) => {
    const usuario = await context.queryClient.ensureQueryData(sesionQueryOptions)
    if (usuario) throw redirect({ to: search.redirect ?? '/' })
  },
  component: LoginPage,
})

function LoginPage() {
  const { redirect: destino } = Route.useSearch()
  const { queryClient } = Route.useRouteContext()
  const router = useRouter()

  async function alEntrar() {
    await queryClient.resetQueries({ queryKey: sesionQueryOptions.queryKey })
    await router.navigate({ to: destino ?? '/' })
  }

  return (
    <div className="grid min-h-svh place-items-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
            <Wrench className="size-5" aria-hidden />
          </div>
          <CardTitle className="text-xl">ERP Taller</CardTitle>
          <CardDescription>Inicia sesión para continuar</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm onExito={alEntrar} />
        </CardContent>
      </Card>
    </div>
  )
}
