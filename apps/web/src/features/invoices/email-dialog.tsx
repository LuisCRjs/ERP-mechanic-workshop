import { type EmailDocumentInput, emailDocumentSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { customerQueryOptions } from '@/features/customers/api'
import { readApiError } from '@/lib/api'
import { useEmailDocument } from './api'

type Props = {
  kind: 'invoice' | 'complement'
  id: string
  folio: string
  customerId: string
  test: boolean
  open: boolean
  onClose: () => void
}

/** Mandarle al cliente su factura o complemento, a su correo o al que se escriba. */
export function EmailDocumentDialog({ open, onClose, ...props }: Props) {
  const { data: customer, isError } = useQuery({ ...customerQueryOptions(props.customerId), enabled: open })
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar {props.folio} por correo</DialogTitle>
          <DialogDescription>
            Se mandan el PDF y el XML.{props.test ? ' Es de prueba: no tiene validez fiscal.' : ''}
          </DialogDescription>
        </DialogHeader>
        {customer || isError ? (
          <EmailForm {...props} email={customer?.email ?? null} onClose={onClose} />
        ) : (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

function EmailForm({ kind, id, email, onClose }: Omit<Props, 'open'> & { email: string | null }) {
  const send = useEmailDocument(kind, id)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(emailDocumentSchema), defaultValues: { to: email ?? '' } })

  async function submit(data: EmailDocumentInput) {
    try {
      await send.mutateAsync(data)
      toast.success(`Enviado a ${data.to}`)
      onClose()
    } catch (err) {
      setError('to', { message: readApiError(err).message })
    }
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.stopPropagation()
        void handleSubmit(submit)(e)
      }}
    >
      <Field id="email-to" label="Correo del cliente" error={errors.to?.message}>
        <Input id="email-to" type="email" inputMode="email" autoComplete="off" {...register('to')} />
      </Field>
      {email ? null : <p className="text-sm text-muted-foreground">Se guarda en el cliente para la próxima.</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Volver
        </Button>
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? 'Enviando…' : 'Enviar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
