import { type Cliente, type ClienteFormulario, type ClienteInput, clienteInputSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { type FieldPath, useForm } from 'react-hook-form'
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
import { Textarea } from '@/components/ui/textarea'
import { leerErrorApi } from '@/lib/api'
import { useGuardarCliente } from './api'

const vacio: ClienteFormulario = { nombre: '', telefono: '', email: '', rfc: '', direccion: '', notas: '' }

function aFormulario(c: Cliente): ClienteFormulario {
  return {
    nombre: c.nombre,
    telefono: c.telefono,
    email: c.email ?? '',
    rfc: c.rfc ?? '',
    direccion: c.direccion ?? '',
    notas: c.notas ?? '',
  }
}

export function ClienteDialog({
  abierto,
  onCerrar,
  cliente,
}: {
  abierto: boolean
  onCerrar: () => void
  /** Si viene, el diálogo edita; si no, da de alta. */
  cliente?: Cliente
}) {
  const guardar = useGuardarCliente()
  const editando = !!cliente

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ClienteFormulario, unknown, ClienteInput>({
    resolver: zodResolver(clienteInputSchema),
    defaultValues: vacio,
  })

  useEffect(() => {
    if (abierto) reset(cliente ? aFormulario(cliente) : vacio)
  }, [abierto, cliente, reset])

  const onSubmit = handleSubmit(async (datos) => {
    try {
      const guardado = await guardar.mutateAsync({ id: cliente?.id, datos })
      toast.success(editando ? 'Cliente actualizado' : `Cliente ${guardado.nombre} dado de alta`)
      onCerrar()
    } catch (err) {
      const { mensaje, campos } = leerErrorApi(err)
      if (campos) {
        for (const [campo, msgs] of Object.entries(campos)) {
          setError(campo as FieldPath<ClienteFormulario>, { message: msgs[0] })
        }
      } else {
        toast.error(mensaje)
      }
    }
  })

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>
            {editando ? cliente.nombre : 'Solo el nombre y el teléfono son obligatorios.'}
          </DialogDescription>
        </DialogHeader>
        <form id="cliente-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Campo id="nombre" etiqueta="Nombre o razón social" error={errors.nombre?.message}>
              <Input id="nombre" autoFocus autoComplete="off" aria-invalid={!!errors.nombre} {...register('nombre')} />
            </Campo>
          </div>
          <Campo id="telefono" etiqueta="Teléfono" error={errors.telefono?.message}>
            <Input
              id="telefono"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="55 1234 5678"
              aria-invalid={!!errors.telefono}
              {...register('telefono')}
            />
          </Campo>
          <Campo id="email" etiqueta="Correo (opcional)" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} />
          </Campo>
          <Campo id="rfc" etiqueta="RFC (opcional)" error={errors.rfc?.message}>
            <Input id="rfc" autoComplete="off" className="uppercase" aria-invalid={!!errors.rfc} {...register('rfc')} />
          </Campo>
          <Campo id="direccion" etiqueta="Dirección (opcional)" error={errors.direccion?.message}>
            <Input id="direccion" autoComplete="off" aria-invalid={!!errors.direccion} {...register('direccion')} />
          </Campo>
          <div className="sm:col-span-2">
            <Campo id="notas" etiqueta="Notas (opcional)" error={errors.notas?.message}>
              <Textarea id="notas" rows={3} aria-invalid={!!errors.notas} {...register('notas')} />
            </Campo>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="cliente-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editando ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
