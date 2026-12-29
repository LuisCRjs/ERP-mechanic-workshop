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
  formatQuantity,
  formatReceiptNumber,
  fromHundredths,
  type Payable,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type UseFormReturn, useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { errorProps, Field, FieldError } from '@/components/field'
import { FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass } from '@/components/form-page'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { receiptsQueryOptions } from '@/features/inventory/api'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { InvoiceFileButton } from '@/features/inventory/cfdi-import'
import { formatDay } from '@/features/inventory/receipts-page'
import { showServerErrors } from '@/features/orders/server-errors'
import { today } from '@/lib/dates'
import { AllocationsTable, allocatedTotal, distribute } from './allocations'
import { matchCreditNote, payablesQueryOptions, returnableQueryOptions, supplierQueryOptions, useCreateCreditNote } from './api'
import { DocumentTotals, InvoiceSource, PdfNotice, readFromText, SupplierField, useSupplierDocument, invoiceTax, useIncomingInvoice } from './supplier-document'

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
    shouldFocusError: false,
  })
  const {
    register,
    control,
    watch,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = form
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty)
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' })
  const doc = useSupplierDocument({
    setSupplierId: (id) => {
      // El que ya venía en la dirección no es un cambio de la persona.
      setValue('supplierId', id, { shouldDirty: id !== (initialSupplierId ?? '') })
      form.clearErrors('supplierId')
    },
  })
  const [hints, setHints] = useState<Hint[]>([null])
  const [aiUnavailable, setAiUnavailable] = useState(false)
  /** Facturas que relaciona la nota (del XML): se les abona primero. */
  const [related, setRelated] = useState<string[] | null>(null)
  /** Entradas relacionadas que quizá no estén entre las recientes del proveedor. */
  const [extraReceipts, setExtraReceipts] = useState<{ id: string; number: number }[]>([])

  const supplierId = watch('supplierId')
  const lines = watch('lines')
  const tax = watch('tax')
  const cfdiUuid = watch('cfdiUuid')
  const { subtotal, total } = creditNoteTotals(lines, tax)
  const allocated = allocatedTotal(watch('allocations'))

  // El proveedor que llega en la URL (desde su detalle). Si ya se cambió, no regresa.
  const fromUrl = !!initialSupplierId && supplierId === initialSupplierId && !doc.supplier
  const { data: initialSupplier } = useQuery({ ...supplierQueryOptions(initialSupplierId ?? ''), enabled: fromUrl })
  useEffect(() => {
    if (fromUrl && initialSupplier) doc.pick(initialSupplier)
  }, [fromUrl, initialSupplier, doc])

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

  /** Llena la nota con lo leído y lo que reconoce el servidor (y la IA). */
  async function applyInvoice(invoice: CfdiInvoice) {
    if (invoice.type !== 'E') {
      toast.warning('Este documento no es una nota de crédito (CFDI de egreso): las facturas se capturan como entrada o gasto.')
      return
    }
    doc.checkReceiver(invoice, 'nota')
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
    setValue('tax', invoiceTax(invoice.total, newLines.map((l) => l.amount)))
    setValue('issuedOn', invoice.issuedOn)
    setValue('supplierInvoice', invoice.invoice ?? '')
    setValue('cfdiUuid', invoice.uuid)
    setAiUnavailable(match.aiUnavailable)
    setExtraReceipts([...new Map(match.returnable.map((r) => [r.receiptId, { id: r.receiptId, number: r.receiptNumber }])).values()])

    doc.recognize(invoice, match.supplier)
    setRelated(match.related.map(keyOf))
    if (invoice.relatedUuids.length > 0 && match.related.length === 0) {
      toast.warning('La nota relaciona una factura que no está registrada: elige a qué factura se abona, o déjalo a favor.')
    }
    toast.success(readFromText(invoice))
  }

  // Nota que llega desde la entrada o el gasto.
  useIncomingInvoice(fromInvoice, applyInvoice)

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await create.mutateAsync(data)
      toast.success(`Nota de crédito ${formatCreditNoteNumber(saved.number)} registrada`)
      allowLeaving()
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Nota de crédito" className={formPageClass}>
      <FormHeader back={{ to: '/credit-notes', label: 'Notas de crédito' }} title="Nueva nota de crédito">
        <InvoiceSource button={<InvoiceFileButton label="Cargar nota" onRead={applyInvoice} />} cfdiUuid={cfdiUuid} />
      </FormHeader>

      <PdfNotice doc={doc}>
        La IA leyó esta nota del PDF. Revisa qué incluye, los importes y el IVA antes de guardar.
      </PdfNotice>
      {aiUnavailable ? (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          La IA no está disponible. Indica tú si cada renglón es una devolución de piezas o un descuento.
        </p>
      ) : null}

      <FormCard>
        <FormPart title="Nota">
          <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-6">
            <div className="col-span-2 min-w-0 sm:col-span-3">
              <SupplierField id="note-supplier" doc={doc} error={errors.supplierId?.message} />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <Field id="note-supplierInvoice" label="Número (opcional)" error={errors.supplierInvoice?.message}>
                <Input id="note-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field id="note-issuedOn" label="Fecha" error={errors.issuedOn?.message}>
                <Input id="note-issuedOn" type="date" {...register('issuedOn')} />
              </Field>
            </div>
          </div>
        </FormPart>

        <FormPart
          title="Qué incluye"
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                append(blankLine())
                setHints((h) => [...h, null])
              }}
            >
              <Plus aria-hidden /> Agregar renglón
            </Button>
          }
        >
          <div className="grid gap-4 divide-y [&>*:not(:last-child)]:pb-4">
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
          </div>
          <FieldError id="note-lines">{errors.lines?.message ?? errors.lines?.root?.message}</FieldError>
          <DocumentTotals
            id="note-tax"
            subtotal={subtotal}
            total={total}
            totalLabel="Total de la nota"
            taxField={register('tax')}
            taxError={errors.tax?.message}
            onStandardTax={() => setValue('tax', expenseTax(fromHundredths(subtotal)), { shouldDirty: true, shouldValidate: !!errors.tax })}
          />
        </FormPart>

        <Allocations form={form} payables={supplierId ? payables : undefined} total={total} allocated={allocated} />

        <FormPart>
          <Field id="note-notes" label="Notas (opcional)" error={errors.notes?.message}>
            <Textarea id="note-notes" rows={2} {...register('notes')} />
          </Field>
        </FormPart>
      </FormCard>

      <FormActions control={control} submitting={isSubmitting} submitLabel="Registrar nota de crédito" onCancel={onCancel} />
      {leaveDialog}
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
    <div className="grid min-w-0 gap-2" role="group" aria-label={`Renglón ${i + 1}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_9rem_auto]">
        <NativeSelect
          className="max-sm:col-span-2"
          aria-label={`Tipo del renglón ${i + 1}`}
          value={kind}
          onChange={(e) => {
            const next = e.target.value as 'return' | 'discount'
            setValue(`lines.${i}.kind`, next, { shouldDirty: true })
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
        <div className="grid gap-1.5 max-sm:col-span-2">
          <Input
            aria-label={`Descripción ${i + 1}`}
            placeholder={kind === 'return' ? 'Devolución de balatas…' : 'Bonificación, pronto pago…'}
            {...errorProps(`note-line-${i}-description`, err?.description)}
            {...register(`lines.${i}.description`)}
          />
          <FieldError id={`note-line-${i}-description`}>{err?.description?.message}</FieldError>
        </div>
        <div className="grid gap-1.5">
          <Input
            aria-label={`Importe sin IVA ${i + 1}`}
            inputMode="decimal"
            placeholder="$0.00 sin IVA"
            className="text-right"
            {...errorProps(`note-line-${i}-amount`, err?.amount)}
            {...register(`lines.${i}.amount`)}
          />
          <FieldError id={`note-line-${i}-amount`}>{err?.amount?.message}</FieldError>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar renglón ${i + 1}`} disabled={!canRemove} onClick={onRemove}>
          <X aria-hidden />
        </Button>
      </div>

      {kind === 'return' ? (
        <div className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_9rem]">
          <div className="grid content-start gap-1.5">
            <NativeSelect
              aria-label={`Entrada de donde sale la pieza ${i + 1}`}
              value={receiptId ?? ''}
              {...errorProps(`note-line-${i}-receiptId`, err?.receiptId)}
              disabled={!supplierId}
              onChange={(e) => {
                setValue(`lines.${i}.receiptId`, e.target.value || null, { shouldDirty: true })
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
            <FieldError id={`note-line-${i}-receiptId`}>{err?.receiptId?.message}</FieldError>
          </div>
          <div className="grid content-start gap-1.5">
            <NativeSelect
              aria-label={`Refacción que se devuelve ${i + 1}`}
              value={partId ?? ''}
              {...errorProps(`note-line-${i}-partId`, err?.partId)}
              disabled={!receiptId}
              onChange={(e) => setValue(`lines.${i}.partId`, e.target.value || null, { shouldDirty: true })}
            >
              <option value="">{receiptId ? 'Refacción…' : 'Elige la entrada'}</option>
              {returnable?.map((r) => (
                <option key={r.part.id} value={r.part.id} disabled={Number(r.available) <= 0}>
                  {r.part.code} · {r.part.name} (quedan {formatQuantity(r.available)})
                </option>
              ))}
            </NativeSelect>
            <FieldError id={`note-line-${i}-partId`}>{err?.partId?.message}</FieldError>
          </div>
          <div className="grid content-start gap-1.5">
            <Input
              aria-label={`Cantidad devuelta ${i + 1}`}
              inputMode="decimal"
              placeholder="Cantidad"
              className="text-right"
              {...errorProps(`note-line-${i}-quantity`, err?.quantity)}
              {...register(`lines.${i}.quantity`)}
            />
            <FieldError id={`note-line-${i}-quantity`}>{err?.quantity?.message}</FieldError>
          </div>
          {row ? (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              Entraron {formatQuantity(row.received)}, ya se devolvieron {formatQuantity(row.returned)}. Sale del almacén a {formatCost(row.unitCost)} c/u.
            </p>
          ) : null}
        </div>
      ) : null}

      {hint ? (
        <div className="grid gap-1 text-xs" role="group" aria-label={`Cómo se reconoció el renglón ${i + 1}`}>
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
    <FormPart
      label="Se abona a"
      title="Se abona a"
      action={
        payables?.length ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => distribute(fromHundredths(total), payables).forEach((amount, i) => setValue(`allocations.${i}.amount`, amount, { shouldDirty: true }))}
          >
            Repartir de la más antigua
          </Button>
        ) : null
      }
    >
      {!payables?.length ? (
        <p className="text-sm text-muted-foreground">
          {payables ? 'No le debes nada a este proveedor: todo queda a tu favor.' : 'Elige el proveedor para ver sus facturas por pagar.'}
        </p>
      ) : (
        <AllocationsTable payables={payables} field={(i) => register(`allocations.${i}.amount`)} errors={errors.allocations} />
      )}
      <p className="text-right text-sm">
        Se abona <span className="font-semibold tabular-nums">{formatMoney(fromHundredths(allocated))}</span>
        {' · '}
        Queda a favor{' '}
        <span className={`font-semibold tabular-nums ${left < 0 ? 'text-destructive' : ''}`}>{formatMoney(fromHundredths(Math.max(left, 0)))}</span>
        {left < 0 ? <span className="text-destructive"> (lo abonado pasa del total)</span> : null}
      </p>
    </FormPart>
  )
}
