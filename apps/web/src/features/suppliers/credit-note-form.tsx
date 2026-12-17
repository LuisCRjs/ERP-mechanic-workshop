import {
  costAmount,
  CREDIT_NOTE_LINE_KIND_LABELS,
  type CreditNote,
  type CreditNoteFormValues,
  type CreditNoteInput,
  creditNoteInputSchema,
  type CreditNoteMatch,
  creditNoteTotals,
  expenseTax,
  formatCost,
  formatCreditNoteNumber,
  formatMoney,
  formatPayableNumber,
  formatQuantity,
  formatReceiptNumber,
  fromHundredths,
  type Payable,
  type SupplierFormValues,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type UseFormReturn, useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { receiptsQueryOptions } from '@/features/inventory/api'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { InvoiceFileButton } from '@/features/inventory/cfdi-import'
import { formatDay } from '@/features/inventory/receipts-page'
import { showServerErrors } from '@/features/orders/server-errors'
import { workshopQueryOptions } from '@/features/workshop/api'
import { matchCreditNote, payablesQueryOptions, returnableQueryOptions, supplierQueryOptions, useCreateCreditNote } from './api'
import { distribute } from './payment-dialog'
import { SupplierDialog } from './supplier-dialog'
import { SupplierPicker } from './supplier-picker'

const today = () => new Date().toLocaleDateString('en-CA')
const amountOf = (quantity: string, unitCost: string) => fromHundredths(toHundredths(costAmount(quantity, unitCost)))
const keyOf = (p: { kind: string; documentId: string }) => `${p.kind}:${p.documentId}`

type Form = UseFormReturn<CreditNoteFormValues, unknown, CreditNoteInput>
/** Cómo se reconoció cada concepto leído de la nota (para mostrarlo junto al concepto). */
type Hint = Pick<CreditNoteMatch['lines'][number], 'matchedBy' | 'warnings'> | null

const MATCHED_BY_TEXT: Record<NonNullable<Hint>['matchedBy'] & string, string> = {
  supplier_code: 'Reconocida por la clave del proveedor',
  part_number: 'Reconocida por el número de parte',
  ai: 'Propuesta de la IA: confírmala',
}

const blankLine = (): CreditNoteFormValues['lines'][number] => ({
  kind: 'discount',
  description: '',
  amount: '',
  receiptId: null,
  partId: null,
  quantity: null,
})

/**
 * Registro de una nota de crédito del proveedor, a mano o desde su XML o PDF.
 * Al cargarla se reconoce el proveedor, la factura que relaciona y, por
 * concepto, qué pieza se devuelve (por clave o número de parte; si no, la IA
 * propone entre las piezas de esa entrada). Se abona a facturas del proveedor;
 * lo que no, queda a favor.
 */
export function CreditNoteForm({
  fromInvoice,
  supplierId: initialSupplierId,
  onSaved,
  onCancel,
}: {
  fromInvoice?: CfdiInvoice
  supplierId?: string
  onSaved: (n: CreditNote) => void
  onCancel: () => void
}) {
  const create = useCreateCreditNote()
  const { data: workshop } = useQuery(workshopQueryOptions)
  const form: Form = useForm<CreditNoteFormValues, unknown, CreditNoteInput>({
    resolver: zodResolver(creditNoteInputSchema),
    defaultValues: {
      supplierId: initialSupplierId ?? '',
      issuedOn: today(),
      supplierInvoice: '',
      cfdiUuid: null,
      tax: '',
      notes: '',
      lines: [blankLine()],
      allocations: [],
    },
  })
  const {
    register,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = form
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' })
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(null)
  const [newSupplier, setNewSupplier] = useState<Partial<SupplierFormValues> | null>(null)
  const [hints, setHints] = useState<Hint[]>([null])
  const [fromPdf, setFromPdf] = useState(false)
  const [aiUnavailable, setAiUnavailable] = useState(false)
  /** Facturas que relaciona la nota (del XML): se les abona primero. */
  const [related, setRelated] = useState<string[] | null>(null)
  /** Entradas relacionadas que quizá no estén entre las recientes del proveedor. */
  const [extraReceipts, setExtraReceipts] = useState<{ id: string; number: number }[]>([])

  const supplierId = watch('supplierId')
  const lines = watch('lines')
  const tax = watch('tax')
  const cfdiUuid = watch('cfdiUuid')
  const allocations = watch('allocations')
  const { subtotal, total } = creditNoteTotals(lines, tax)
  const allocated = allocations.reduce((s, a) => s + (/^\d+(\.\d{1,2})?$/.test(String(a.amount).trim()) ? toHundredths(String(a.amount).trim()) : 0), 0)

  // El proveedor que llega en la URL (desde su detalle).
  const { data: initialSupplier } = useQuery({ ...supplierQueryOptions(initialSupplierId ?? ''), enabled: !!initialSupplierId && !supplier })
  useEffect(() => {
    if (initialSupplier && !supplier) setSupplier({ id: initialSupplier.id, name: initialSupplier.name })
  }, [initialSupplier, supplier])

  // Las facturas del proveedor con saldo son los renglones de "Se abona a".
  const { data: payables } = useQuery({ ...payablesQueryOptions({ supplierId }), enabled: !!supplierId })
  useEffect(() => {
    if (!payables) return
    const previous = new Map(form.getValues('allocations').map((a) => [keyOf(a), String(a.amount)]))
    setValue(
      'allocations',
      payables.map((p) => ({ kind: p.kind, documentId: p.documentId, amount: previous.get(keyOf(p)) ?? '' })),
    )
  }, [payables, form, setValue])

  // Al cargar la nota: lo total se abona a las facturas relacionadas que tienen saldo.
  useEffect(() => {
    if (!payables || related === null) return
    const targets = payables.filter((p) => related.includes(keyOf(p)))
    const amounts = new Map(targets.map((p, i) => [keyOf(p), distribute(fromHundredths(total), targets)[i]!]))
    payables.forEach((p, i) => setValue(`allocations.${i}.amount`, amounts.get(keyOf(p)) ?? ''))
    setRelated(null)
  }, [payables, related, total, setValue])

  function pickSupplier(s: { id: string; name: string }) {
    setSupplier({ id: s.id, name: s.name })
    setValue('supplierId', s.id)
    form.clearErrors('supplierId')
  }

  /** Llena la nota con lo leído y lo que reconoce el servidor (y la IA). */
  async function applyInvoice(invoice: CfdiInvoice) {
    if (invoice.type !== 'E') {
      toast.warning('Este documento no es una nota de crédito (CFDI de egreso): las facturas se capturan como entrada o gasto.')
      return
    }
    if (workshop?.rfc && invoice.receiverRfc && workshop.rfc.toUpperCase() !== invoice.receiverRfc) {
      toast.warning(`Ojo: la nota está a nombre del RFC ${invoice.receiverRfc}, no del taller`)
    }
    const match = await matchCreditNote({
      issuerRfc: invoice.issuer.rfc,
      uuid: invoice.uuid,
      relatedUuids: invoice.relatedUuids,
      lines: invoice.lines.map((l) => ({ code: l.code, description: l.description || 'Concepto', quantity: l.quantity, unitCost: l.unitCost })),
    })
    if (match.duplicate) {
      toast.error(`Esa nota ya se registró: ${formatCreditNoteNumber(match.duplicate.number)}`)
      return
    }
    const newLines = invoice.lines.map((l, i) => {
      const m = match.lines[i]!
      return {
        kind: m.kind,
        description: l.description,
        amount: amountOf(l.quantity, l.unitCost),
        receiptId: m.receiptId,
        partId: m.partId,
        quantity: m.quantity,
      }
    })
    replace(newLines)
    setHints(match.lines.map((m) => (m.matchedBy || m.warnings.length ? { matchedBy: m.matchedBy, warnings: m.warnings } : null)))
    const sub = newLines.reduce((s, l) => s + toHundredths(l.amount), 0)
    const rest = toHundredths(invoice.total) - sub
    setValue('tax', rest >= 0 ? fromHundredths(rest) : expenseTax(fromHundredths(sub)))
    setValue('issuedOn', invoice.issuedOn)
    setValue('supplierInvoice', invoice.invoice ?? '')
    setValue('cfdiUuid', invoice.uuid)
    setFromPdf(invoice.source === 'pdf')
    setAiUnavailable(match.aiUnavailable)
    setExtraReceipts([...new Map(match.returnable.map((r) => [r.receiptId, { id: r.receiptId, number: r.receiptNumber }])).values()])

    if (match.supplier) {
      if (!match.supplier.active) toast.warning(`${match.supplier.name} está inactivo`)
      pickSupplier(match.supplier)
    } else {
      setSupplier(null)
      setValue('supplierId', '')
      setNewSupplier({ name: invoice.issuer.name ?? invoice.issuer.rfc, legalName: invoice.issuer.name ?? '', rfc: invoice.issuer.rfc })
    }
    setRelated(match.related.map(keyOf))
    if (invoice.relatedUuids.length > 0 && match.related.length === 0) {
      toast.warning('La nota relaciona una factura que no está registrada: elige a qué factura se abona, o déjalo a favor.')
    }
    toast.success(invoice.source === 'pdf' ? 'PDF leído por la IA' : 'XML leído')
  }

  // Nota que llega desde la entrada o el gasto: se aplica una sola vez.
  const applied = useRef(false)
  useEffect(() => {
    if (fromInvoice && !applied.current) {
      applied.current = true
      void applyInvoice(fromInvoice).catch(() => toast.error('No se pudo reconocer la nota'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromInvoice])

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await create.mutateAsync(data)
      toast.success(`Nota de crédito ${formatCreditNoteNumber(saved.number)} registrada`)
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Nota de crédito" className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <InvoiceFileButton label="Cargar nota" onRead={applyInvoice} />
        {cfdiUuid ? (
          <span className="text-sm text-muted-foreground">
            Folio fiscal <span className="font-mono text-xs">{cfdiUuid}</span>
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">o captúrala a mano.</span>
        )}
      </div>

      {fromPdf ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          La IA leyó esta nota del PDF: revisa conceptos, importes e IVA antes de guardar.
        </p>
      ) : null}
      {aiUnavailable ? (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          La IA no está disponible: indica a mano si cada concepto es devolución de piezas o descuento.
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field id="note-supplier" label="Proveedor" error={errors.supplierId?.message}>
            {supplier ? (
              <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-1.5 text-sm">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-success" aria-hidden />
                  <span className="font-medium">{supplier.name}</span>
                </span>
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
              <SupplierPicker id="note-supplier" invalid={!!errors.supplierId} onPick={pickSupplier} />
            )}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field id="note-supplierInvoice" label="Folio de la nota (opcional)" error={errors.supplierInvoice?.message}>
            <Input id="note-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
          </Field>
        </div>
        <div className="sm:col-span-1">
          <Field id="note-issuedOn" label="Fecha" error={errors.issuedOn?.message}>
            <Input id="note-issuedOn" type="date" {...register('issuedOn')} />
          </Field>
        </div>
      </section>

      <section className="grid gap-3" aria-label="Conceptos">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium">Conceptos</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              append(blankLine())
              setHints((h) => [...h, null])
            }}
          >
            <Plus aria-hidden /> Agregar concepto
          </Button>
        </div>
        {fields.map((f, i) => (
          <LineFields
            key={f.id}
            form={form}
            index={i}
            hint={hints[i] ?? null}
            supplierId={supplierId}
            extraReceipts={extraReceipts}
            canRemove={fields.length > 1}
            onRemove={() => {
              remove(i)
              setHints((h) => h.filter((_, j) => j !== i))
            }}
          />
        ))}
        {errors.lines?.message || errors.lines?.root?.message ? (
          <p className="text-sm text-destructive">{errors.lines.message ?? errors.lines.root?.message}</p>
        ) : null}

        <div className="ml-auto grid w-full max-w-sm gap-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{formatMoney(fromHundredths(subtotal))}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="note-tax" className="text-muted-foreground">
              IVA
            </label>
            <span className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => setValue('tax', expenseTax(fromHundredths(subtotal)))}>
                16%
              </Button>
              <Input id="note-tax" inputMode="decimal" className="w-32 text-right" aria-invalid={!!errors.tax} {...register('tax')} />
            </span>
          </div>
          {errors.tax ? <p className="text-right text-xs text-destructive">{errors.tax.message}</p> : null}
          <div className="flex justify-between border-t pt-2 font-semibold">
            <span>Total de la nota</span>
            <span className="tabular-nums">{formatMoney(fromHundredths(total))}</span>
          </div>
        </div>
      </section>

      <Allocations form={form} payables={supplierId ? payables : undefined} total={total} allocated={allocated} />

      <Field id="note-notes" label="Notas (opcional)" error={errors.notes?.message}>
        <Textarea id="note-notes" rows={2} {...register('notes')} />
      </Field>

      <SupplierDialog open={newSupplier !== null} defaults={newSupplier ?? undefined} onClose={() => setNewSupplier(null)} onSaved={(s) => pickSupplier(s)} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Registrar nota de crédito
        </Button>
      </div>
    </form>
  )
}

/** Un concepto: descuento (solo dinero) o devolución de una pieza de una entrada del proveedor. */
function LineFields({
  form,
  index: i,
  hint,
  supplierId,
  extraReceipts,
  canRemove,
  onRemove,
}: {
  form: Form
  index: number
  hint: Hint
  supplierId: string
  extraReceipts: { id: string; number: number }[]
  canRemove: boolean
  onRemove: () => void
}) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = form
  const kind = watch(`lines.${i}.kind`)
  const receiptId = watch(`lines.${i}.receiptId`)
  const partId = watch(`lines.${i}.partId`)
  const err = errors.lines?.[i]
  const { data: receipts } = useQuery({
    ...receiptsQueryOptions({ supplierId, status: 'applied' }),
    enabled: kind === 'return' && !!supplierId,
  })
  const { data: returnable } = useQuery({ ...returnableQueryOptions(receiptId ?? ''), enabled: kind === 'return' && !!receiptId })
  const options = new Map<string, { id: string; number: number; date: string | null }>()
  for (const r of extraReceipts) options.set(r.id, { ...r, date: null })
  for (const r of receipts?.items ?? []) options.set(r.id, { id: r.id, number: r.number, date: r.receivedOn })
  const receiptOptions = [...options.values()].sort((a, b) => b.number - a.number)
  const row = returnable?.find((r) => r.part.id === partId)

  return (
    <div className="grid gap-2 rounded-lg border bg-background p-3" aria-label={`Concepto ${i + 1}`}>
      <div className="grid grid-cols-[12rem_1fr_9rem_auto] items-start gap-2">
        <NativeSelect
          aria-label={`Tipo del concepto ${i + 1}`}
          value={kind}
          onChange={(e) => {
            const next = e.target.value as 'return' | 'discount'
            setValue(`lines.${i}.kind`, next)
            if (next === 'discount') {
              setValue(`lines.${i}.receiptId`, null)
              setValue(`lines.${i}.partId`, null)
              setValue(`lines.${i}.quantity`, null)
            }
          }}
        >
          {(['return', 'discount'] as const).map((k) => (
            <option key={k} value={k}>
              {CREDIT_NOTE_LINE_KIND_LABELS[k]}
            </option>
          ))}
        </NativeSelect>
        <div>
          <Input
            aria-label={`Descripción del concepto ${i + 1}`}
            placeholder={kind === 'return' ? 'Devolución de balatas…' : 'Bonificación, pronto pago…'}
            aria-invalid={!!err?.description}
            {...register(`lines.${i}.description`)}
          />
          {err?.description ? <p className="mt-1 text-xs text-destructive">{err.description.message}</p> : null}
        </div>
        <div>
          <Input
            aria-label={`Importe sin IVA del concepto ${i + 1}`}
            inputMode="decimal"
            placeholder="$0.00"
            className="text-right"
            aria-invalid={!!err?.amount}
            {...register(`lines.${i}.amount`)}
          />
          {err?.amount ? <p className="mt-1 text-xs text-destructive">{err.amount.message}</p> : null}
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar concepto ${i + 1}`} disabled={!canRemove} onClick={onRemove}>
          <X aria-hidden />
        </Button>
      </div>

      {kind === 'return' ? (
        <div className="grid gap-2 sm:grid-cols-[12rem_1fr_9rem]">
          <div>
            <NativeSelect
              aria-label={`Entrada de donde sale la pieza ${i + 1}`}
              value={receiptId ?? ''}
              aria-invalid={!!err?.receiptId}
              disabled={!supplierId}
              onChange={(e) => {
                setValue(`lines.${i}.receiptId`, e.target.value || null)
                setValue(`lines.${i}.partId`, null)
              }}
            >
              <option value="">{supplierId ? 'Entrada…' : 'Elige primero el proveedor'}</option>
              {receiptOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatReceiptNumber(r.number)}
                  {r.date ? ` · ${formatDay(r.date)}` : ''}
                </option>
              ))}
            </NativeSelect>
            {err?.receiptId ? <p className="mt-1 text-xs text-destructive">{err.receiptId.message}</p> : null}
          </div>
          <div>
            <NativeSelect
              aria-label={`Refacción que se devuelve ${i + 1}`}
              value={partId ?? ''}
              aria-invalid={!!err?.partId}
              disabled={!receiptId}
              onChange={(e) => setValue(`lines.${i}.partId`, e.target.value || null)}
            >
              <option value="">{receiptId ? 'Refacción…' : 'Elige la entrada'}</option>
              {returnable?.map((r) => (
                <option key={r.part.id} value={r.part.id} disabled={Number(r.available) <= 0}>
                  {r.part.code} · {r.part.name} (quedan {formatQuantity(r.available)})
                </option>
              ))}
            </NativeSelect>
            {err?.partId ? <p className="mt-1 text-xs text-destructive">{err.partId.message}</p> : null}
          </div>
          <div>
            <Input
              aria-label={`Cantidad devuelta ${i + 1}`}
              inputMode="decimal"
              placeholder="Cantidad"
              className="text-right"
              aria-invalid={!!err?.quantity}
              {...register(`lines.${i}.quantity`)}
            />
            {err?.quantity ? <p className="mt-1 text-xs text-destructive">{err.quantity.message}</p> : null}
          </div>
          {row ? (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              Entraron {formatQuantity(row.received)}, ya se devolvieron {formatQuantity(row.returned)}. Sale del almacén a {formatCost(row.unitCost)} c/u.
            </p>
          ) : null}
        </div>
      ) : null}

      {hint ? (
        <div className="grid gap-1 text-xs" aria-label={`Cómo se reconoció el concepto ${i + 1}`}>
          {hint.matchedBy ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              {hint.matchedBy === 'ai' ? <Sparkles className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5 text-success" aria-hidden />}
              {MATCHED_BY_TEXT[hint.matchedBy]}
            </p>
          ) : null}
          {hint.warnings.map((w) => (
            <p key={w} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** A qué facturas del proveedor se abona la nota; lo que no, queda a favor. */
function Allocations({ form, payables, total, allocated }: { form: Form; payables: Payable[] | undefined; total: number; allocated: number }) {
  const {
    register,
    setValue,
    formState: { errors },
  } = form
  const left = total - allocated
  return (
    <section className="grid gap-2" aria-label="Se abona a">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-medium">Se abona a</h2>
          <p className="text-sm text-muted-foreground">Resta de lo que se le debe. Lo que no se abone queda a favor del taller para otra factura.</p>
        </div>
        {payables?.length ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => distribute(fromHundredths(total), payables).forEach((amount, i) => setValue(`allocations.${i}.amount`, amount))}
          >
            Repartir de la más antigua
          </Button>
        ) : null}
      </div>
      {!payables?.length ? (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {payables ? 'No se le debe nada a este proveedor: la nota queda completa a favor.' : 'Elige el proveedor para ver sus facturas por pagar.'}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">Factura</th>
              <th className="py-1 font-normal">Vence</th>
              <th className="py-1 text-right font-normal">Saldo</th>
              <th className="w-36 py-1 text-right font-normal">Abono</th>
            </tr>
          </thead>
          <tbody>
            {payables.map((p, i) => (
              <tr key={keyOf(p)} className="border-t">
                <td className="py-1.5">
                  <span className="font-mono">{formatPayableNumber(p.kind, p.documentNumber)}</span>
                  {p.supplierInvoice ? <span className="text-muted-foreground"> · {p.supplierInvoice}</span> : null}
                </td>
                <td className={p.overdue ? 'text-destructive' : undefined}>{formatDay(p.dueOn)}</td>
                <td className="text-right tabular-nums">{formatMoney(p.balance)}</td>
                <td className="py-1.5 pl-2">
                  <Input
                    aria-label={`Abono a ${formatPayableNumber(p.kind, p.documentNumber)}`}
                    inputMode="decimal"
                    autoComplete="off"
                    className="text-right"
                    aria-invalid={!!errors.allocations?.[i]?.amount}
                    {...register(`allocations.${i}.amount`)}
                  />
                  {errors.allocations?.[i]?.amount ? <p className="text-xs text-destructive">{errors.allocations[i]?.amount?.message}</p> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {errors.allocations?.message || errors.allocations?.root?.message ? (
        <p className="text-sm text-destructive">{errors.allocations.message ?? errors.allocations.root?.message}</p>
      ) : null}
      <p className="text-right text-sm">
        Se abona <span className="font-semibold tabular-nums">{formatMoney(fromHundredths(allocated))}</span>
        {' · '}
        Queda a favor{' '}
        <span className={`font-semibold tabular-nums ${left < 0 ? 'text-destructive' : ''}`}>{formatMoney(fromHundredths(Math.max(left, 0)))}</span>
        {left < 0 ? <span className="text-destructive"> (lo abonado pasa del total)</span> : null}
      </p>
    </section>
  )
}
