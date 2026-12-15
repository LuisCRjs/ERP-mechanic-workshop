import { type CambiarPasswordInput, cambiarPasswordSchema, type Usuario } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Campo } from '@/components/campo'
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
import { leerErrorApi } from '@/lib/api'
import { useCambiarPassword } from './api'

export function PasswordDialog({ usuario, onCerrar }: { usuario: Usuario | null; onCerrar: () => void }) {
  const cambiar = useCambiarPassword()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CambiarPasswordInput>({ resolver: zodResolver(cambiarPasswordSchema), defaultValues: { password: '' } })

  useEffect(() => {
    if (usuario) reset({ password: '' })
  }, [usuario, reset])

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!usuario) return
    try {
      await cambiar.mutateAsync({ id: usuario.id, password })
      toast.success(`Contraseña de ${usuario.name} actualizada`)
      onCerrar()
    } catch (err) {
      toast.error(leerErrorApi(err).mensaje)
    }
  })

  return (
    <Dialog open={!!usuario} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambiar contraseña</DialogTitle>
          <DialogDescription>{usuario?.name} — {usuario?.email}</DialogDescription>
        </DialogHeader>
        <form id="password-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Campo id="nueva-password" etiqueta="Nueva contraseña" error={errors.password?.message}>
            <Input
              id="nueva-password"
              type="password"
              autoComplete="new-password"
              autoFocus
              aria-invalid={!!errors.password}
              {...register('password')}
            />
          </Campo>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} type="button">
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
