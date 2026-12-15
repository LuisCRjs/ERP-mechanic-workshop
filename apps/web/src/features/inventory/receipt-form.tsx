import {
  costAmount,
  costSchema,
  formatMoney,
  IVA_RATE_PERCENT,
  PART_UNIT_LABELS,
  type PartUnit,
  type Receipt,
  type ReceiptFormValues,
  type ReceiptInput,
  receiptInputSchema,
  removeVat,
  stockQuantitySchema,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { useSaveReceipt } from './api'
import { PartPicker } from './part-picker'

/** Datos de la refacción para mostrar en el renglón (no se mandan a la API). */
type LineInfo = { code: string; name: string; detail: string; unit: PartUnit }

const today = () => new Date().toLocaleDateString('en-CA')

/** Captura o edición de una entrada en borrador. */
export function ReceiptForm({ receipt, onSaved, onCancel }: { receipt?: Receipt; onSaved: (r: Receipt) => void; onCancel: () => void }) {
  const save = useSaveReceipt()
  const [info, setInfo] = useState<Record<string, LineInfo>>(() =>
    Object.fromEntries(
      (receipt?.lines ?? []).map((l) => [
        l.part.id,
        { code: l.part.code, name: l.part.name, detail: [l.part.brandName, l.part.partNumber].filter(Boolean).join(' '), unit: l.part.unit },
      ]),
    ),
  )
  // Si la factura trae los costos con IVA, se capturan así y se convierten al guardar.
  const [withVat, setWithVat] = useState(false)
  const form = useForm<ReceiptFormValues, unknown, ReceiptInput>({
    resolver: zodResolver(receiptInputSchema),
    defaultValues: receipt
      ? {
          supplierName: receipt.supplierName ?? '',
          supplierInvoice: receipt.supplierInvoice ?? '',
          receivedOn: receipt.receivedOn,
          notes: receipt.notes ?? '',
          lines: receipt.lines.map((l) => ({ partId: l.part.id, quantity: l.quantity, unitCost: l.unitCost })),
        }
      : { supplierName: '', supplierInvoice: '', receivedOn: today(), notes: '', lines: [] },
  })
  const {
    register,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = form
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const lines = watch('lines')

  const amountOf = (quantity: unknown, unitCost: unknown) => {
    const q = stockQuantitySchema().safeParse(quantity)
    const c = costSchema().safeParse(unitCost)
    if (!q.success || !c.success) return null
    return costAmount(q.data, withVat ? removeVat(c.data, IVA_RATE_PERCENT) : c.data)
  }
  const total = lines.reduce((sum, l) => sum + Number(amountOf(l.quantity, l.unitCost) ?? 0), 0)

  const onSubmit = form.handleSubmit(async (data) => {
    const payload = withVat ? { ...data, lines: data.lines.map((l) => ({ ...l, unitCost: removeVat(l.unitCost, IVA_RATE_PERCENT) })) } : data
    try {
      const saved = await save.mutateAsync({ id: receipt?.id, data: payload })
      toast.success('Entrada guardada en borrador')
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Entrada de mercancía" className="grid gap-6">
      <section className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field id="receipt-supplierName" label="Proveedor (opcional)" error={errors.supplierName?.message}>
            <Input id="receipt-supplierName" autoComplete="off" autoFocus {...register('supplierName')} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field id="receipt-supplierInvoice" label="Factura (opcional)" error={errors.supplierInvoice?.message}>
            <Input id="receipt-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
          </Field>
        </div>
        <div className="sm:col-span-1">
          <Field id="receipt-receivedOn" label="Fecha" error={errors.receivedOn?.message}>
            <Input id="receipt-receivedOn" type="date" {...register('receivedOn')} />
          </Field>
        </div>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Refacciones</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withVat} onChange={(e) => setWithVat(e.target.checked)} />
            Los costos incluyen IVA ({IVA_RATE_PERCENT}%)
          </label>
        </div>
        <PartPicker
          id="receipt-part"
          invalid={!!errors.lines?.root || !!errors.lines?.message}
          onPick={(p) => {
            setInfo((m) => ({
              ...m,
              [p.id]: { code: p.code, name: p.name, detail: [p.brand?.name, p.partNumber].filter(Boolean).join(' '), unit: p.unit },
            }))
            append({ partId: p.id, quantity: '1', unitCost: p.lastCost ?? '' })
          }}
        />
        {errors.lines?.message ? <p className="text-sm text-destructive">{errors.lines.message}</p> : null}
        <div className="rounded-lg border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Refacción</TableHead>
                <TableHead className="w-32">Cantidad</TableHead>
                <TableHead className="w-40">Costo unitario {withVat ? '(con IVA)' : '(sin IVA)'}</TableHead>
                <TableHead className="text-right">Importe</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Quitar</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fields.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                    Busca y elige las refacciones de la factura.
                  </TableCell>
                </TableRow>
              ) : (
                fields.map((f, i) => {
                  const part = info[lines[i]?.partId ?? '']
                  const amount = amountOf(lines[i]?.quantity, lines[i]?.unitCost)
                  const err = errors.lines?.[i]
                  return (
                    <TableRow key={f.id}>
                      <TableCell>
                        <div className="font-medium">{part?.name ?? 'Refacción'}</div>
                        <div className="text-xs text-muted-foreground">
                          <span className="font-mono">{part?.code}</span> {part?.detail}
                        </div>
                        {err?.partId ? <p className="text-sm text-destructive">{err.partId.message}</p> : null}
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={`Cantidad ${part?.name ?? ''}`}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-invalid={!!err?.quantity}
                          {...register(`lines.${i}.quantity`)}
                        />
                        <span className="block text-xs text-muted-foreground">{part ? PART_UNIT_LABELS[part.unit] : null}</span>
                        {err?.quantity ? <p className="text-sm text-destructive">{err.quantity.message}</p> : null}
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={`Costo ${part?.name ?? ''}`}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-invalid={!!err?.unitCost}
                          {...register(`lines.${i}.unitCost`)}
                        />
                        {err?.unitCost ? <p className="text-sm text-destructive">{err.unitCost.message}</p> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{amount ? formatMoney(amount) : '—'}</TableCell>
                      <TableCell>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${part?.name ?? ''}`} onClick={() => remove(i)}>
                          <X aria-hidden />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
        <p className="text-right text-sm">
          {fields.length} {fields.length === 1 ? 'renglón' : 'renglones'} · Total sin IVA{' '}
          <span className="font-semibold tabular-nums">{formatMoney(total.toFixed(2))}</span>
        </p>
      </section>

      <Field id="receipt-notes" label="Notas (opcional)" error={errors.notes?.message}>
        <Textarea id="receipt-notes" rows={2} {...register('notes')} />
      </Field>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Guardando…' : 'Guardar borrador'}
        </Button>
      </div>
    </form>
  )
}
