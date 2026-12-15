import { ROLE_LABELS, type User } from '@erp/shared'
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
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { useUpdateUser, usersQueryOptions } from './api'
import { PasswordDialog } from './password-dialog'
import { UserDialog } from './user-dialog'

type DialogState = { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'password'; user: User } | null

export function UsersPage() {
  const me = useCurrentUser()
  const { data: users, isPending, isError } = useQuery(usersQueryOptions)
  const update = useUpdateUser()
  const [dialog, setDialog] = useState<DialogState>(null)

  async function toggleActive(u: User) {
    try {
      await update.mutateAsync({ id: u.id, active: !u.active })
      toast.success(u.active ? `${u.name} desactivado` : `${u.name} reactivado`)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="text-muted-foreground">Personas que pueden entrar al sistema y qué rol tienen.</p>
        </div>
        <Button onClick={() => setDialog({ kind: 'create' })}>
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
              users.map((u) => (
                <TableRow key={u.id} className={u.active ? undefined : 'text-muted-foreground'}>
                  <TableCell className="font-medium">
                    {u.name}
                    {u.id === me.id ? <span className="ml-2 text-xs text-muted-foreground">(tú)</span> : null}
                  </TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Badge variant={u.role === 'admin' ? 'default' : 'secondary'}>{ROLE_LABELS[u.role]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={u.active ? 'outline' : 'destructive'}>{u.active ? 'Activo' : 'Inactivo'}</Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones para ${u.name}`}>
                          <EllipsisVertical aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setDialog({ kind: 'edit', user: u })}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDialog({ kind: 'password', user: u })}>
                          Cambiar contraseña
                        </DropdownMenuItem>
                        {u.id === me.id ? null : (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant={u.active ? 'destructive' : 'default'}
                              onSelect={() => toggleActive(u)}
                            >
                              {u.active ? 'Desactivar' : 'Reactivar'}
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

      <UserDialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        user={dialog?.kind === 'edit' ? dialog.user : undefined}
        isSelf={dialog?.kind === 'edit' && dialog.user.id === me.id}
        onClose={() => setDialog(null)}
      />
      <PasswordDialog user={dialog?.kind === 'password' ? dialog.user : null} onClose={() => setDialog(null)} />
    </div>
  )
}
