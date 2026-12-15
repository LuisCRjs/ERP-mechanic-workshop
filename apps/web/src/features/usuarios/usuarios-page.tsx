import { ROL_ETIQUETAS, type Usuario } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { EllipsisVertical, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useUsuarioActual } from '@/features/auth/sesion'
import { leerErrorApi } from '@/lib/api'
import { useActualizarUsuario, usuariosQueryOptions } from './api'
import { PasswordDialog } from './password-dialog'
import { UsuarioDialog } from './usuario-dialog'

type Dialogo = { tipo: 'crear' } | { tipo: 'editar'; usuario: Usuario } | { tipo: 'password'; usuario: Usuario } | null

export function UsuariosPage() {
  const yo = useUsuarioActual()
  const { data: usuarios, isPending, isError } = useQuery(usuariosQueryOptions)
  const actualizar = useActualizarUsuario()
  const [dialogo, setDialogo] = useState<Dialogo>(null)

  async function cambiarActivo(u: Usuario) {
    try {
      await actualizar.mutateAsync({ id: u.id, activo: !u.activo })
      toast.success(u.activo ? `${u.name} desactivado` : `${u.name} reactivado`)
    } catch (err) {
      toast.error(leerErrorApi(err).mensaje)
    }
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="text-muted-foreground">Personas que pueden entrar al sistema y qué rol tienen.</p>
        </div>
        <Button onClick={() => setDialogo({ tipo: 'crear' })}>
          <Plus aria-hidden /> Nuevo usuario
        </Button>
      </div>

      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Cargando…
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-destructive">
                  No se pudieron cargar los usuarios.
                </TableCell>
              </TableRow>
            ) : (
              usuarios.map((u) => (
                <TableRow key={u.id} className={u.activo ? undefined : 'text-muted-foreground'}>
                  <TableCell className="font-medium">
                    {u.name}
                    {u.id === yo.id ? <span className="ml-2 text-xs text-muted-foreground">(tú)</span> : null}
                  </TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Badge variant={u.role === 'admin' ? 'default' : 'secondary'}>{ROL_ETIQUETAS[u.role]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={u.activo ? 'outline' : 'destructive'}>{u.activo ? 'Activo' : 'Inactivo'}</Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones para ${u.name}`}>
                          <EllipsisVertical aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setDialogo({ tipo: 'editar', usuario: u })}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDialogo({ tipo: 'password', usuario: u })}>
                          Cambiar contraseña
                        </DropdownMenuItem>
                        {u.id === yo.id ? null : (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant={u.activo ? 'destructive' : 'default'}
                              onSelect={() => cambiarActivo(u)}
                            >
                              {u.activo ? 'Desactivar' : 'Reactivar'}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <UsuarioDialog
        abierto={dialogo?.tipo === 'crear' || dialogo?.tipo === 'editar'}
        usuario={dialogo?.tipo === 'editar' ? dialogo.usuario : undefined}
        esUnoMismo={dialogo?.tipo === 'editar' && dialogo.usuario.id === yo.id}
        onCerrar={() => setDialogo(null)}
      />
      <PasswordDialog usuario={dialogo?.tipo === 'password' ? dialogo.usuario : null} onCerrar={() => setDialogo(null)} />
    </div>
  )
}
