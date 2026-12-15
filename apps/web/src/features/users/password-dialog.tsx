import { type ChangePasswordInput, changePasswordSchema, type User } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { readApiError } from '@/lib/api'
import { useChangePassword } from './api'

export function PasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const change = useChangePassword()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema), defaultValues: { password: '' } })

  useEffect(() => {
    if (user) reset({ password: '' })
  }, [user, reset])

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!user) return
    try {
      await change.mutateAsync({ id: user.id, password })
      toast.success(`Contraseña de ${user.name} actualizada`)
      onClose()
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  })

  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambiar contraseña</DialogTitle>
          <DialogDescription>{user?.name} — {user?.email}</DialogDescription>
        </DialogHeader>
        <form id="password-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="nueva-password" label="Nueva contraseña" error={errors.password?.message}>
            <Input
              id="nueva-password"
              type="password"
              autoComplete="new-password"
              autoFocus
              aria-invalid={!!errors.password}
              {...register('password')}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="password-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Cambiar contraseña'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
