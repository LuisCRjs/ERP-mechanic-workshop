import {
  costAmount,
  purchaseTotal,
  type CfdiMatch,
  costSchema,
  formatMoney,
  formatReceiptNumber,
  type Part,
  type PartSummary,
  IVA_RATE_PERCENT,
  partUnitText,
  type PartRequest,
  type PartUnit,
  type Receipt,
  type ReceiptFormValues,
  type ReceiptInput,
  receiptInputSchema,
  removeVat,
  stockQuantitySchema,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { PackagePlus, Receipt as ReceiptIcon, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { type UseFormRegisterReturn, useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { errorProps, Field, FieldError } from '@/components/field'
import { FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass } from '@/components/form-page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { showServerErrors } from '@/features/orders/server-errors'
import { InvoiceSource, PaymentTermsField, PdfNotice, readFromText, SupplierField, useSupplierDocument } from '@/features/suppliers/supplier-document'
import { today } from '@/lib/dates'
import type { CfdiInvoice } from './cfdi'
import { CfdiButton, type PendingConcept, PendingConcepts, type ProposalsState } from './cfdi-import'
import { ExpectedParts, useExpectedParts } from './expected-parts'
import { proposeParts, useSaveReceipt } from './api'
import { PartPicker } from './part-picker'
import { shortCost } from './short-cost'
import { StoreReceiptDialog, useStoreReceipt } from './store-receipt'

/** Datos de la refacción para mostrar en el renglón (no se mandan a la API). */
type LineInfo = { code: string; name: string; detail: string; unit: PartUnit }

/** Captura o edición de una entrada: se mete al almacén al guardar, o se deja en borrador. */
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
          supplierId: receipt.supplier.id,
          supplierInvoice: receipt.supplierInvoice ?? '',
          receivedOn: receipt.receivedOn,
          paymentTerms: receipt.paymentTerms,
          dueOn: receipt.dueOn,
          invoiceTotal: receipt.invoiceTotal ?? '',
          cfdiUuid: receipt.cfdiUuid,
          notes: receipt.notes ?? '',
          lines: receipt.lines.map((l) => ({ partId: l.part.id, quantity: String(Number(l.quantity)), unitCost: shortCost(l.unitCost) })),
        }
      : { supplierId: '', supplierInvoice: '', receivedOn: today(), paymentTerms: 'cash', dueOn: null, invoiceTotal: '', cfdiUuid: null, notes: '', lines: [] },
    shouldFocusError: false,
  })
  const doc = useSupplierDocument(
    {
      setSupplierId: (id) => {
        form.setValue('supplierId', id, { shouldDirty: true })
        form.clearErrors('supplierId')
      },
      terms: {
        date: () => form.getValues('receivedOn'),
        set: (terms, dueOn) => {
          form.setValue('paymentTerms', terms, { shouldDirty: true })
          form.setValue('dueOn', dueOn, { shouldDirty: true })
        },
      },
    },
    receipt ? { id: receipt.supplier.id, name: receipt.supplier.name, creditDays: null } : null,
  )
  const {
    register,
    control,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = form
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' })
  // Del XML: conceptos que falta ligar a una refacción, y el proveedor por dar de alta.
  const [pending, setPending] = useState<PendingConcept[]>([])
  const [proposals, setProposals] = useState<ProposalsState>('unavailable')
  // La factura cargada y los conceptos que van a Gastos (índices en la factura).
  const [invoiceLoaded, setInvoiceLoaded] = useState<CfdiInvoice | null>(null)
  const [toExpense, setToExpense] = useState<{ at: number; item: PendingConcept }[]>([])
  const navigate = useNavigate()
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty)
  const store = useStoreReceipt()
  /** Lo que se va a meter al almacén, mientras se confirma. */
  const [confirming, setConfirming] = useState<ReceiptInput | null>(null)
  const [storing, setStoring] = useState(false)
  // El estado tarda en pintarse: sin esto, un doble clic guardaría dos entradas.
  const busy = useRef(false)
  const cfdiUuid = watch('cfdiUuid')
  const lines = watch('lines')
  const terms = watch('paymentTerms')
  const allExpected = useExpectedParts(watch('supplierId'))
  const isLine = (r: PartRequest) => lines.some((l) => l.partId === r.part.id)
  const expected = allExpected.filter((r) => !isLine(r))

  const amountOf = (quantity: unknown, unitCost: unknown) => {
    const q = stockQuantitySchema().safeParse(quantity)
    const c = costSchema().safeParse(unitCost)
    if (!q.success || !c.success) return null
    return costAmount(q.data, withVat ? removeVat(c.data, IVA_RATE_PERCENT) : c.data)
  }
  const total = lines.reduce((sum, l) => sum + Number(amountOf(l.quantity, l.unitCost) ?? 0), 0)
  const withTax = purchaseTotal(total.toFixed(2), null)

  const infoOf = (p: PartSummary | Part): LineInfo => ({
    code: p.code,
    name: p.name,
    detail: [p.brand?.name, p.partNumber].filter(Boolean).join(' '),
    unit: p.unit,
  })

  /** Llena la entrada con el XML: datos de la factura, proveedor y los conceptos reconocidos. */
  function applyCfdi(invoice: CfdiInvoice, match: CfdiMatch) {
    if (match.duplicate) {
      toast.error(`Esa factura ya se capturó en la entrada ${formatReceiptNumber(match.duplicate.number)}`)
      return
    }
    doc.checkReceiver(invoice, 'factura')
    setWithVat(false)
    form.setValue('supplierInvoice', invoice.invoice ?? '')
    form.setValue('invoiceTotal', invoice.total)
    form.setValue('cfdiUuid', invoice.uuid)
    const known = invoice.lines.flatMap((l, i) => {
      const part = match.lines[i]?.part
      return part ? [{ l, part }] : []
    })
    setInfo((m) => ({ ...m, ...Object.fromEntries(known.map(({ part }) => [part.id, infoOf(part)])) }))
    replace(known.map(({ l, part }) => ({ partId: part.id, quantity: l.quantity, unitCost: shortCost(l.unitCost), supplierCode: l.code })))
    setInvoiceLoaded(invoice)
    setToExpense([])
    const unknown = invoice.lines.filter((_, i) => !match.lines[i]?.part)
    setPending(unknown.map((line) => ({ line, proposal: null })))
    void loadProposals(invoice, unknown)
    doc.recognize(invoice, match.supplier)
    toast.success(
      `${readFromText(invoice)}: ${known.length} de ${invoice.lines.length} conceptos reconocidos`,
    )
  }

  /** Pide a la IA qué es cada concepto que no se reconoció; sin IA, se ligan a mano como siempre. */
  async function loadProposals(invoice: CfdiInvoice, unknown: CfdiInvoice['lines']) {
    if (unknown.length === 0) return
    setProposals('loading')
    try {
      const result = await proposeParts({
        issuer: invoice.issuer,
        lines: unknown.map((l) => ({
          code: l.code,
          description: l.description,
          unit: l.unit,
          satUnitKey: l.satUnitKey,
          satProductKey: l.satProductKey,
        })),
      })
      // Solo si siguen siendo los mismos conceptos (pudo cargarse otra factura mientras).
      setPending((ps) => (ps.length === unknown.length && ps.every((p, i) => p.line === unknown[i]) ? ps.map((p, i) => ({ ...p, proposal: result[i] ?? null })) : ps))
      setProposals('ready')
    } catch {
      setProposals('unavailable')
    }
  }

  function linkPending(index: number, part: PartSummary | Part) {
    const { line: l } = pending[index]!
    setInfo((m) => ({ ...m, [part.id]: infoOf(part) }))
    append({ partId: part.id, quantity: l.quantity, unitCost: shortCost(l.unitCost), supplierCode: l.code })
    setPending((ps) => ps.filter((_, i) => i !== index))
  }

  /** Agrega una pieza que se esperaba de este proveedor; si viene de un concepto de la factura, con sus datos. */
  function addExpected(r: PartRequest, from?: PendingConcept['line']) {
    const p = r.part
    // La misma pieza puede esperarse para varias órdenes: va en un solo renglón.
    const total = expected.filter((x) => x.part.id === p.id).reduce((n, x) => n + Number(x.quantity), 0)
    setInfo((m) => ({ ...m, [p.id]: { code: p.code, name: p.name, detail: [p.brandName, p.partNumber].filter(Boolean).join(' '), unit: p.unit } }))
    append({ partId: p.id, quantity: from?.quantity ?? String(total), unitCost: shortCost(from?.unitCost ?? r.quotedCost ?? ''), supplierCode: from?.code })
  }

  /** El concepto es gasto: sale de la entrada y se registrará en Gastos. */
  function moveToExpense(index: number) {
    const item = pending[index]!
    const at = invoiceLoaded?.lines.indexOf(item.line) ?? -1
    if (at >= 0) setToExpense((xs) => [...xs, { at, item }])
    setPending((ps) => ps.filter((_, i) => i !== index))
  }

  /** Abre el gasto llenado con los conceptos que no van al almacén. */
  function openExpense(lineIndexes: number[]) {
    if (!invoiceLoaded) return
    allowLeaving()
    void navigate({ to: '/expenses/new', state: { expenseFromInvoice: { invoice: invoiceLoaded, lineIndexes } } })
  }

  // Toda la factura es gasto (nada se reconoció y la IA no ve refacciones): no hace falta entrada.
  const allExpense =
    invoiceLoaded !== null &&
    lines.length === 0 &&
    pending.length + toExpense.length === invoiceLoaded.lines.length &&
    pending.every((p) => p.proposal?.kind === 'expense')

  /** Con cosas de la factura sin identificar no se guarda. */
  const ready = () => {
    if (pending.length) toast.error('Primero di qué son las cosas de la factura que faltan')
    return pending.length === 0
  }

  /** Guarda la entrada (en borrador) y, si se pide, mete sus piezas al almacén. */
  async function saveAll(data: ReceiptInput, { intoStock }: { intoStock: boolean }) {
    if (busy.current) return
    busy.current = true
    const payload = withVat ? { ...data, lines: data.lines.map((l) => ({ ...l, unitCost: removeVat(l.unitCost, IVA_RATE_PERCENT) })) } : data
    try {
      const saved = await save.mutateAsync({ id: receipt?.id, data: payload })
      const folio = formatReceiptNumber(saved.number)
      const stored = intoStock ? await store(saved.id) : null
      // Ya se guardó: pase lo que pase con el almacén, no se vuelve a guardar desde aquí.
      allowLeaving()
      const expense = toExpense.length ? { invoice: invoiceLoaded!, lineIndexes: toExpense.map((x) => x.at).sort((a, b) => a - b) } : undefined
      if (stored && !stored.ok) {
        await navigate({
          to: '/receipts/$receiptId',
          params: { receiptId: saved.id },
          state: { receiptNotStored: stored.message, expenseFromInvoice: expense },
        })
        return
      }
      const done = stored ? `Entrada ${folio}: las piezas ya están en el almacén` : `Entrada ${folio} guardada en borrador`
      toast.success(expense ? `${done}. Ahora registra el gasto de la misma factura.` : done)
      if (expense) await navigate({ to: '/expenses/new', state: { expenseFromInvoice: expense } })
      else onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    } finally {
      busy.current = false
    }
  }

  const onSubmit = form.handleSubmit((data) => {
    if (ready()) setConfirming(data)
  })
  const saveDraft = form.handleSubmit(async (data) => {
    if (ready()) await saveAll(data, { intoStock: false })
  })

  async function confirmStore() {
    if (!confirming || busy.current) return
    setStoring(true)
    await saveAll(confirming, { intoStock: true })
    setStoring(false)
    setConfirming(null)
  }

  const linesError = errors.lines?.message ?? errors.lines?.root?.message
  const purchase = purchaseTotal(total.toFixed(2), confirming?.invoiceTotal ?? null)

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Entrada de mercancía" className={formPageClass}>
      <FormHeader
        back={{ to: '/receipts', label: 'Entradas' }}
        title={receipt ? <>Editar entrada <span className="font-mono">{formatReceiptNumber(receipt.number)}</span></> : 'Nueva entrada'}
      >
        {receipt ? null : <InvoiceSource button={<CfdiButton onLoaded={applyCfdi} />} cfdiUuid={cfdiUuid} />}
      </FormHeader>

      <PdfNotice doc={doc}>
        La IA leyó esta factura del PDF. Revisa cantidades, costos y total antes de guardar. Si tienes el archivo XML, úsalo: los datos salen exactos.
      </PdfNotice>

      {allExpense ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/30 bg-brand-soft p-4">
          <p className="text-sm">
            <span className="font-medium">Esta factura es un gasto</span>, no mercancía para el almacén. Regístrala en Gastos.
          </p>
          <Button type="button" onClick={() => openExpense(invoiceLoaded.lines.map((_, i) => i))}>
            <ReceiptIcon aria-hidden /> Registrar como gasto
          </Button>
        </div>
      ) : null}

      <PendingConcepts
        items={pending}
        proposals={proposals}
        onLink={linkPending}
        onSkip={(i) => setPending((ps) => ps.filter((_, j) => j !== i))}
        onExpense={moveToExpense}
        expected={expected}
        onExpected={(index, r) => {
          addExpected(r, pending[index]!.line)
          setPending((ps) => ps.filter((_, j) => j !== index))
        }}
      />

      <ExpectedParts rows={expected} onAdd={(r) => addExpected(r)} />

      {toExpense.length && !allExpense ? (
        <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
          {toExpense.length === 1 ? '1 cosa de la factura va' : `${toExpense.length} cosas de la factura van`} a Gastos. Al guardar la entrada se abre
          el gasto ya llenado.{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setPending((ps) => [...ps, ...toExpense.map((x) => x.item)])
              setToExpense([])
            }}
          >
            Deshacer
          </button>
        </p>
      ) : null}

      <FormCard>
        <FormPart title="Factura">
          <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-6">
            <div className="col-span-2 min-w-0 sm:col-span-3">
              <SupplierField id="receipt-supplier" doc={doc} error={errors.supplierId?.message} autoFocus />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <Field id="receipt-supplierInvoice" label="Número (opcional)" error={errors.supplierInvoice?.message}>
                <Input id="receipt-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field id="receipt-receivedOn" label="Fecha" error={errors.receivedOn?.message}>
                <Input id="receipt-receivedOn" type="date" {...register('receivedOn')} />
              </Field>
            </div>
            <div className="col-span-2">
              <PaymentTermsField doc={doc} terms={terms} />
            </div>
            {terms === 'credit' ? (
              <div className="col-span-2">
                <Field id="receipt-dueOn" label="Vence" error={errors.dueOn?.message}>
                  <Input id="receipt-dueOn" type="date" {...register('dueOn')} />
                </Field>
              </div>
            ) : null}
            <div className="col-span-2">
              <Field id="receipt-invoiceTotal" label="Total con IVA (opcional)" error={errors.invoiceTotal?.message}>
                <Input id="receipt-invoiceTotal" inputMode="decimal" autoComplete="off" placeholder={formatMoney(withTax)} {...register('invoiceTotal')} />
              </Field>
            </div>
          </div>
        </FormPart>

        <FormPart
          title="Refacciones"
          action={
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={withVat} onChange={(e) => setWithVat(e.target.checked)} />
              Los costos incluyen IVA ({IVA_RATE_PERCENT}%)
            </label>
          }
        >
          <div className="grid gap-2">
            <label htmlFor="receipt-part" className="sr-only">
              Refacciones
            </label>
            <PartPicker
              id="receipt-part"
              {...errorProps('receipt-part', linesError)}
              onPick={(p) => {
                setInfo((m) => ({ ...m, [p.id]: infoOf(p) }))
                append({ partId: p.id, quantity: '1', unitCost: shortCost(p.lastCost ?? '') })
              }}
            />
            <FieldError id="receipt-part">{linesError}</FieldError>
          </div>
          {fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">Busca y elige las refacciones de la factura.</p>
          ) : (
            <div className="text-sm">
              <div className={`${lineGrid} pb-2 font-medium max-sm:hidden`} aria-hidden>
                <span>Refacción</span>
                <span>Cantidad</span>
                <span>Costo {withVat ? 'con IVA' : 'sin IVA'}</span>
                <span className="text-right">Importe</span>
              </div>
              <ul className="divide-y border-y">
                {fields.map((f, i) => {
                  const err = errors.lines?.[i]
                  return (
                    <ReceiptLine
                      key={f.id}
                      id={`receipt-line-${i}`}
                      part={info[lines[i]?.partId ?? '']}
                      quantity={String(lines[i]?.quantity ?? '')}
                      amount={amountOf(lines[i]?.quantity, lines[i]?.unitCost)}
                      costLabel={withVat ? 'Costo con IVA' : 'Costo sin IVA'}
                      quantityField={register(`lines.${i}.quantity`)}
                      costField={register(`lines.${i}.unitCost`)}
                      errors={{ part: err?.partId?.message, quantity: err?.quantity?.message, cost: err?.unitCost?.message }}
                      onRemove={() => remove(i)}
                    />
                  )
                })}
              </ul>
              <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 pt-3 tabular-nums sm:ml-auto sm:w-64">
                <dt className="text-muted-foreground">Sin IVA</dt>
                <dd className="text-right">{formatMoney(total.toFixed(2))}</dd>
                <dt className="text-muted-foreground">Con IVA</dt>
                <dd className="text-right font-semibold">{formatMoney(withTax)}</dd>
              </dl>
            </div>
          )}
        </FormPart>

        <FormPart>
          <Field id="receipt-notes" label="Notas (opcional)" error={errors.notes?.message}>
            <Textarea id="receipt-notes" rows={2} {...register('notes')} />
          </Field>
        </FormPart>
      </FormCard>

      <FormActions
        control={control}
        submitting={isSubmitting || storing}
        submitLabel="Guardar y meter al almacén"
        submitIcon={<PackagePlus aria-hidden />}
        secondary={{ label: 'Guardar borrador', onClick: () => void saveDraft() }}
        onCancel={onCancel}
        info={
          pending.length ? (
            <p className="text-warning">{pending.length === 1 ? 'Falta 1 cosa por identificar' : `Faltan ${pending.length} cosas por identificar`}</p>
          ) : fields.length ? (
            <p>
              <span className="font-medium">{fields.length === 1 ? '1 refacción' : `${fields.length} refacciones`}</span>, {formatMoney(withTax)} con IVA
            </p>
          ) : null
        }
      />
      <StoreReceiptDialog
        open={confirming !== null}
        busy={storing}
        count={fields.length}
        supplierName={doc.supplier?.name ?? ''}
        total={purchase}
        dueOn={confirming?.paymentTerms === 'credit' ? confirming.dueOn : null}
        expected={allExpected.filter(isLine)}
        onClose={() => setConfirming(null)}
        onConfirm={() => void confirmStore()}
      />
      {leaveDialog}
    </form>
  )
}

const lineGrid = 'grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_8rem_9rem_7rem_2.75rem] sm:items-start sm:gap-x-4'

/** Una refacción de la entrada: renglón en computadora; en celular, sus datos uno debajo del otro. */
function ReceiptLine({
  id,
  part,
  quantity,
  amount,
  costLabel,
  quantityField,
  costField,
  errors,
  onRemove,
}: {
  id: string
  part?: LineInfo
  quantity: string
  amount: string | null
  costLabel: string
  quantityField: UseFormRegisterReturn
  costField: UseFormRegisterReturn
  errors: { part?: string; quantity?: string; cost?: string }
  onRemove: () => void
}) {
  const name = part?.name ?? 'Refacción'
  const cell = 'grid content-start gap-1.5'
  return (
    <li className={`${lineGrid} relative py-3`}>
      <div className="col-span-2 min-w-0 pr-11 sm:col-span-1 sm:pr-0">
        <div className="font-medium wrap-anywhere">{name}</div>
        <div className="text-muted-foreground">
          <span className="font-mono text-xs">{part?.code}</span> {part?.detail}
        </div>
        <FieldError id={`${id}-part`}>{errors.part}</FieldError>
      </div>
      <div className={cell}>
        <label htmlFor={`${id}-quantity`} className="font-medium sm:sr-only">
          Cantidad<span className="sr-only"> de {name}</span>
        </label>
        <div className="relative">
          <Input id={`${id}-quantity`} inputMode="decimal" autoComplete="off" className="pr-16" {...errorProps(`${id}-quantity`, errors.quantity)} {...quantityField} />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground" aria-hidden>
            {part ? partUnitText(quantity || '0', part.unit) : null}
          </span>
        </div>
        <FieldError id={`${id}-quantity`}>{errors.quantity}</FieldError>
      </div>
      <div className={cell}>
        <label htmlFor={`${id}-cost`} className="font-medium sm:sr-only">
          {costLabel}
          <span className="sr-only"> de {name}</span>
        </label>
        <Input id={`${id}-cost`} inputMode="decimal" autoComplete="off" {...errorProps(`${id}-cost`, errors.cost)} {...costField} />
        <FieldError id={`${id}-cost`}>{errors.cost}</FieldError>
      </div>
      <div className="flex justify-between tabular-nums max-sm:col-span-2 sm:min-h-9 sm:items-center sm:justify-end">
        <span className="text-muted-foreground sm:hidden">Importe</span>
        <span className="font-medium">{amount ? formatMoney(amount) : '—'}</span>
      </div>
      <Button type="button" variant="ghost" size="icon" className="max-sm:absolute max-sm:top-1.5 max-sm:-right-3" aria-label={`Quitar ${name}`} onClick={onRemove}>
        <X aria-hidden />
      </Button>
    </li>
  )
}
