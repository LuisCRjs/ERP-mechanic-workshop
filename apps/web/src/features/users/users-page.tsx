import { ROLE_LABELS, type User } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { EllipsisVertical, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { DataList, InTable, rowLinkClass } from '@/components/data-list'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { useUpdateUser, usersQueryOptions } from './api'
import { PasswordDialog } from './password-dialog'
import { UserDialog } from './user-dialog'

type DialogState = { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'password'; user: User } | null

export function UsersPage() {
  const me = useCurrentUser()
  const { data: users, status } = useQuery(usersQueryOptions)
  const update = useUpdateUser()
  const [dialog, setDialog] = useState<DialogState>(null)

  async function toggleActive(u: User) {
    try {
      await update.mutateAsync({ id: u.id, active: !u.active })
      toast.success(u.active ? `${u.name} ya no puede entrar` : `${u.name} ya puede entrar`)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="text-muted-foreground">Quién puede entrar al sistema.</p>
        </div>
        <Button className="max-sm:w-full" onClick={() => setDialog({ kind: 'create' })}>
          <Plus aria-hidden /> Nuevo usuario
        </Button>
      </div>

      <DataList
        label="Usuarios"
        rows={users}
        rowKey={(u) => u.id}
        status={status}
        errorMessage="No se pudieron cargar los usuarios."
        empty="Todavía no hay usuarios."
        rowClassName={(u) => (u.active ? undefined : 'text-muted-foreground')}
        columns={[
          {
            header: 'Nombre',
            slot: 'title',
            cell: (u) => (
              <>
                <button type="button" className={rowLinkClass} onClick={() => setDialog({ kind: 'edit', user: u })}>
                  {u.name}
                </button>
                {u.id === me.id ? <span className="ml-2 text-sm text-muted-foreground">(tú)</span> : null}
              </>
            ),
          },
          { header: 'Correo', slot: 'detail', className: 'wrap-anywhere', cell: (u) => u.email },
          { header: 'Puesto', slot: 'extra', cell: (u) => ROLE_LABELS[u.role] },
          { header: 'Estado', slot: 'extra', cell: (u) => (u.active ? <InTable>Activo</InTable> : <span className="text-destructive">De baja</span>) },
          {
            header: 'Acciones',
            hideHeader: true,
            slot: 'action',
            cell: (u) => (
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
                        {u.active ? 'Dar de baja' : 'Volver a dar de alta'}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          },
        ]}
      />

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
