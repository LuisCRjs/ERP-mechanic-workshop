import { type BankAccount, type BankAccountInput, bankAccountInputSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { DataList } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCloseGuard } from '@/components/unsaved-changes'
import { showServerErrors } from '@/features/orders/server-errors'
import { bankAccountsQueryOptions, useSaveBankAccount } from './api'

/** Cuentas de banco del taller, para saber a cuál cayó cada transferencia. */
export function AccountsCard() {
  const { data, status } = useQuery(bankAccountsQueryOptions)
  const [editing, setEditing] = useState<BankAccount | 'new' | null>(null)
  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus aria-hidden /> Agregar cuenta
    </Button>
  )
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">Donde te depositan tus clientes.</p>
        {data?.length ? add : null}
      </div>
      <DataList
        label="Cuentas de banco"
        rows={data}
        rowKey={(a) => a.id}
        status={status}
        errorMessage="No se pudieron cargar las cuentas."
        rowClassName={(a) => (a.active ? undefined : 'text-muted-foreground')}
        empty={
          <EmptyState title="Todavía no hay cuentas" action={add}>
            Agrega las cuentas donde recibes transferencias.
          </EmptyState>
        }
        columns={[
          { header: 'Cuenta', slot: 'title', cell: (a) => a.name },
          { header: 'Tipo', slot: 'detail', cell: (a) => (a.fiscal ? 'Fiscal: lo que entra se factura' : 'No es fiscal') },
          { header: 'Estado', slot: 'extra', cell: (a) => (a.active ? 'En uso' : 'Ya no se usa') },
          {
            header: 'Acciones',
            hideHeader: true,
            slot: 'action',
            cell: (a) => (
              <Button variant="ghost" size="icon" aria-label={`Editar ${a.name}`} onClick={() => setEditing(a)}>
                <Pencil aria-hidden />
              </Button>
            ),
          },
        ]}
      />
      {editing ? <AccountDialog account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

function AccountDialog({ account, onClose }: { account: BankAccount | null; onClose: () => void }) {
  const save = useSaveBankAccount()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BankAccountInput>({
    resolver: zodResolver(bankAccountInputSchema),
    defaultValues: { name: account?.name ?? '', fiscal: account?.fiscal ?? true, active: account?.active ?? true },
  })
  const { requestClose, leaveDialog } = useCloseGuard(isDirty, onClose)

  const onSubmit = handleSubmit(async (data) => {
    try {
      await save.mutateAsync({ id: account?.id ?? null, data })
      toast.success('Cuenta guardada')
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <Dialog open onOpenChange={(o) => !o && requestClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? 'Editar cuenta' : 'Agregar cuenta'}</DialogTitle>
          <DialogDescription>Es fiscal si está a nombre de quien factura en el taller.</DialogDescription>
        </DialogHeader>
        <form id="account-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field id="account-name" label="Nombre" error={errors.name?.message}>
            <Input id="account-name" autoComplete="off" autoFocus placeholder="Ej. BBVA del taller" {...register('name')} />
          </Field>
          <div className="grid">
            <label className="flex min-h-9 items-center gap-2 text-sm touch:min-h-11">
              <input type="checkbox" className="size-4 accent-primary" {...register('fiscal')} /> Es cuenta fiscal
            </label>
            {account ? (
              <label className="flex min-h-9 items-center gap-2 text-sm touch:min-h-11">
                <input type="checkbox" className="size-4 accent-primary" {...register('active')} /> Se sigue usando
              </label>
            ) : null}
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={requestClose}>
            Cancelar
          </Button>
          <Button type="submit" form="account-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar cuenta'}
          </Button>
        </DialogFooter>
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}
