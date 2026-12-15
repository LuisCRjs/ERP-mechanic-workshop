import {
  type CrearUsuarioInput,
  crearUsuarioSchema,
  ROL_ETIQUETAS,
  ROLES,
  type Usuario,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { leerErrorApi } from '@/lib/api'
import { useActualizarUsuario, useCrearUsuario } from './api'

// Al editar no se cambia el correo ni la contraseña (la contraseña tiene su propio diálogo),
// así que esos campos no se validan. Misma forma que crear para compartir el formulario.
const editarSchema = crearUsuarioSchema.extend({ email: z.string(), password: z.string() })
type Formulario = CrearUsuarioInput

const vacio: Formulario = { name: '', email: '', password: '', role: 'mecanico' }

export function UsuarioDialog({
  abierto,
  onCerrar,
  usuario,
  esUnoMismo,
}: {
  abierto: boolean
  onCerrar: () => void
  /** Si viene, el diálogo edita; si no, crea. */
  usuario?: Usuario
  esUnoMismo?: boolean
}) {
  const crear = useCrearUsuario()
  const actualizar = useActualizarUsuario()
  const editando = !!usuario

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Formulario>({
    resolver: zodResolver(editando ? editarSchema : crearUsuarioSchema),
    defaultValues: vacio,
  })

  useEffect(() => {
    if (abierto) reset(usuario ? { ...vacio, name: usuario.name, email: usuario.email, role: usuario.role } : vacio)
  }, [abierto, usuario, reset])

  const onSubmit = handleSubmit(async (datos) => {
    try {
      if (usuario) {
        await actualizar.mutateAsync({ id: usuario.id, name: datos.name, role: datos.role })
        toast.success('Usuario actualizado')
      } else {
        await crear.mutateAsync(datos)
        toast.success(`Usuario ${datos.email} creado`)
      }
      onCerrar()
    } catch (err) {
      const { mensaje, campos } = leerErrorApi(err)
      if (campos) {
        for (const [campo, msgs] of Object.entries(campos)) {
          setError(campo as FieldPath<Formulario>, { message: msgs[0] })
        }
      }
      if (/correo/i.test(mensaje)) setError('email', { message: mensaje })
      else toast.error(mensaje)
    }
  })

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar usuario' : 'Nuevo usuario'}</DialogTitle>
          <DialogDescription>
            {editando ? usuario.email : 'La persona podrá entrar con este correo y contraseña.'}
          </DialogDescription>
        </DialogHeader>
        <form id="usuario-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Campo id="name" etiqueta="Nombre" error={errors.name?.message}>
            <Input id="name" autoFocus aria-invalid={!!errors.name} {...register('name')} />
          </Campo>
          {editando ? null : (
            <>
              <Campo id="email" etiqueta="Correo" error={errors.email?.message}>
                <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} />
              </Campo>
              <Campo id="password" etiqueta="Contraseña inicial" error={errors.password?.message}>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!errors.password}
                  {...register('password')}
                />
              </Campo>
            </>
          )}
          <Campo id="role" etiqueta="Rol" error={errors.role?.message}>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={esUnoMismo}>
                  <SelectTrigger id="role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROL_ETIQUETAS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {esUnoMismo ? (
              <p className="text-sm text-muted-foreground">No puedes cambiar tu propio rol.</p>
            ) : null}
          </Campo>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="usuario-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
