import { zodResolver } from '@hookform/resolvers/zod'
import {
  type OrderPartsFormValues,
  type OrderPartsInput,
  orderPartsInputSchema,
  PART_ORDER_METHOD_LABELS,
  PART_ORDER_METHODS,
  type PartToOrder,
  supplierMessage,
  whatsappUrl,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SupplierPicker } from '@/features/suppliers/supplier-picker'
import { workshopQueryOptions } from '@/features/workshop/api'
import { useOrderParts } from './parts-api'
import { showServerErrors } from './server-errors'

/** Pide las piezas elegidas a un proveedor: arma el mensaje y las marca como pedidas. */
export function OrderPartsDialog({ rows, onClose }: { rows: PartToOrder[]; onClose: (ordered: boolean) => void }) {
  const { data: workshop } = useQuery(workshopQueryOptions)
  const order = useOrderParts()
  const [supplier, setSupplier] = useState(rows.find((r) => r.supplier)?.supplier ?? null)
  // Mientras no lo editen, el mensaje sale de las piezas elegidas.
  const [edited, setEdited] = useState<string | null>(null)
  const message = edited ?? supplierMessage(rows, workshop?.name ?? 'el taller')
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<OrderPartsFormValues, unknown, OrderPartsInput>({
    resolver: zodResolver(orderPartsInputSchema),
    defaultValues: {
      supplierId: supplier?.id ?? '',
      method: 'whatsapp',
      promisedOn: '',
      arrived: false,
      items: rows.map((r) => ({ orderId: r.order.id, itemId: r.itemId, quantity: r.quantity })),
    },
  })
  const method = watch('method')
  const arrived = watch('arrived')

  const onSubmit = handleSubmit(async (data) => {
    try {
      await order.mutateAsync(data)
      toast.success(data.arrived ? 'Piezas recibidas: el mecánico ya las puede instalar' : 'Piezas marcadas como pedidas')
      onClose(true)
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose(false)}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rows.length === 1 ? `Pedir ${rows[0]!.part.name}` : `Pedir ${rows.length} piezas`}</DialogTitle>
          <DialogDescription>Al guardar, el mecánico ve que ya se pidieron y para cuándo llegan.</DialogDescription>
        </DialogHeader>
        <form id="order-parts" onSubmit={(e) => (e.stopPropagation(), void onSubmit(e))} className="grid gap-4" noValidate>
          <Field id="parts-supplier" label="Proveedor" error={errors.supplierId?.message}>
            {supplier ? (
              <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm">
                <span className="font-medium">{supplier.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSupplier(null)
                    setValue('supplierId', '')
                  }}
                >
                  Cambiar
                </Button>
              </div>
            ) : (
              <SupplierPicker
                id="parts-supplier"
                invalid={!!errors.supplierId}
                onPick={(s) => {
                  setSupplier({ id: s.id, name: s.name, phone: s.phone })
                  setValue('supplierId', s.id)
                  clearErrors('supplierId')
                }}
              />
            )}
          </Field>
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="mb-2 font-medium">Cómo se consigue</legend>
            {PART_ORDER_METHODS.map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input type="radio" value={m} {...register('method')} />
                {PART_ORDER_METHOD_LABELS[m]}
              </label>
            ))}
          </fieldset>
          {method === 'whatsapp' && !arrived ? (
            <div className="grid gap-2">
              <Field id="parts-message" label="Mensaje">
                <Textarea id="parts-message" rows={8} value={message} onChange={(e) => setEdited(e.target.value)} />
              </Field>
              <Button type="button" variant="outline" asChild>
                <a href={whatsappUrl(supplier?.phone ?? null, message)} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden /> Abrir WhatsApp
                </a>
              </Button>
              {supplier && !supplier.phone ? (
                <p className="text-xs text-muted-foreground">{supplier.name} no tiene teléfono guardado: elige el contacto en WhatsApp.</p>
              ) : null}
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...register('arrived')} />
            Ya está en el taller
          </label>
          {!arrived ? (
            <Field id="parts-promisedOn" label="Para cuándo la prometen (opcional)" error={errors.promisedOn?.message}>
              <Input id="parts-promisedOn" type="date" {...register('promisedOn')} />
            </Field>
          ) : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onClose(false)}>
            Volver
          </Button>
          <Button type="submit" form="order-parts" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : arrived ? 'Marcar que ya llegó' : 'Marcar como pedida'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
