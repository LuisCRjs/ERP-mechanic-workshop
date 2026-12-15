import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { Wrench } from 'lucide-react'
import { z } from 'zod'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LoginForm } from '@/features/auth/login-form'
import { sessionQueryOptions } from '@/features/auth/session'

/** Solo rutas internas, para no redirigir a otro sitio tras el login. */
const internalPath = z
  .string()
  .refine((r) => r.startsWith('/') && !r.startsWith('//'))
  .optional()
  .catch(undefined)

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: internalPath }),
  beforeLoad: async ({ context, search }) => {
    const user = await context.queryClient.ensureQueryData(sessionQueryOptions)
    if (user) throw redirect({ to: search.redirect ?? '/' })
  },
  component: LoginPage,
})

function LoginPage() {
  const { redirect: destination } = Route.useSearch()
  const { queryClient } = Route.useRouteContext()
  const router = useRouter()

  async function onLogin() {
    await queryClient.resetQueries({ queryKey: sessionQueryOptions.queryKey })
    await router.navigate({ to: destination ?? '/' })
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
          <LoginForm onSuccess={onLogin} />
        </CardContent>
      </Card>
    </div>
  )
}
