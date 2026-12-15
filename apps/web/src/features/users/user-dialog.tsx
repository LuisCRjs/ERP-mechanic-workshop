import {
  type CreateUserInput,
  createUserSchema,
  ROLE_LABELS,
  ROLES,
  type User,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { readApiError } from '@/lib/api'
import { useUpdateUser, useCreateUser } from './api'

// Al editar no se cambia el correo ni la contraseña (la contraseña tiene su propio diálogo),
// así que esos campos no se validan. Misma forma que crear para compartir el formulario.
const editSchema = createUserSchema.extend({ email: z.string(), password: z.string() })
type Formulario = CreateUserInput

const empty: Formulario = { name: '', email: '', password: '', role: 'mechanic' }

export function UserDialog({
  open,
  onClose,
  user,
  isSelf,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el diálogo edita; si no, crea. */
  user?: User
  isSelf?: boolean
}) {
  const create = useCreateUser()
  const update = useUpdateUser()
  const editing = !!user

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Formulario>({
    resolver: zodResolver(editing ? editSchema : createUserSchema),
    defaultValues: empty,
  })

  useEffect(() => {
    if (open) reset(user ? { ...empty, name: user.name, email: user.email, role: user.role } : empty)
  }, [open, user, reset])

  const onSubmit = handleSubmit(async (data) => {
    try {
      if (user) {
        await update.mutateAsync({ id: user.id, name: data.name, role: data.role })
        toast.success('Usuario actualizado')
      } else {
        await create.mutateAsync(data)
        toast.success(`Usuario ${data.email} creado`)
      }
      onClose()
    } catch (err) {
      const { message, fields } = readApiError(err)
      if (fields) {
        for (const [field, msgs] of Object.entries(fields)) {
          setError(field as FieldPath<Formulario>, { message: msgs[0] })
        }
      }
      if (/correo/i.test(message)) setError('email', { message })
      else toast.error(message)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar usuario' : 'Nuevo usuario'}</DialogTitle>
          <DialogDescription>
            {editing ? user.email : 'La persona podrá entrar con este correo y contraseña.'}
          </DialogDescription>
        </DialogHeader>
        <form id="user-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="name" label="Nombre" error={errors.name?.message}>
            <Input id="name" autoFocus aria-invalid={!!errors.name} {...register('name')} />
          </Field>
          {editing ? null : (
            <>
              <Field id="email" label="Correo" error={errors.email?.message}>
                <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} />
              </Field>
              <Field id="password" label="Contraseña inicial" error={errors.password?.message}>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!errors.password}
                  {...register('password')}
                />
              </Field>
            </>
          )}
          <Field id="role" label="Rol" error={errors.role?.message}>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={isSelf}>
                  <SelectTrigger id="role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {isSelf ? (
              <p className="text-sm text-muted-foreground">No puedes cambiar tu propio rol.</p>
            ) : null}
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="user-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
