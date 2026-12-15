import { type LoginInput, loginSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Campo } from '@/components/campo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authClient, mensajeErrorAuth } from '@/lib/auth-client'

export function LoginForm({ onExito }: { onExito: () => Promise<void> | void }) {
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })

  const onSubmit = handleSubmit(async (datos) => {
    setErrorGeneral(null)
    const { error } = await authClient.signIn.email(datos)
    if (error) {
      setErrorGeneral(mensajeErrorAuth(error))
      return
    }
    await onExito()
  })

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {errorGeneral ? (
        <Alert variant="destructive">
          <AlertDescription>{errorGeneral}</AlertDescription>
        </Alert>
      ) : null}
      <Campo id="email" etiqueta="Correo" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="username" autoFocus aria-invalid={!!errors.email} {...register('email')} />
      </Campo>
      <Campo id="password" etiqueta="Contraseña" error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={!!errors.password}
          {...register('password')}
        />
      </Campo>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  )
}
