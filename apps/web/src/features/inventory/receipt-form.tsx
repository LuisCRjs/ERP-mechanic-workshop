import {
  addDays,
  costAmount,
  PAYMENT_TERMS_LABELS,
  purchaseTotal,
  type CfdiMatch,
  costSchema,
  formatMoney,
  formatReceiptNumber,
  type Part,
  type PartSummary,
  type SupplierFormValues,
  IVA_RATE_PERCENT,
  PART_UNIT_LABELS,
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
import { CheckCircle2, Receipt as ReceiptIcon, X } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { SupplierDialog } from '@/features/suppliers/supplier-dialog'
import { SupplierPicker } from '@/features/suppliers/supplier-picker'
import { workshopQueryOptions } from '@/features/workshop/api'
import type { CfdiInvoice } from './cfdi'
import { CfdiButton, type PendingConcept, PendingConcepts, type ProposalsState } from './cfdi-import'
import { ExpectedParts, useExpectedParts } from './expected-parts'
import { proposeParts, useSaveReceipt } from './api'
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
          supplierId: receipt.supplier.id,
          supplierInvoice: receipt.supplierInvoice ?? '',
          receivedOn: receipt.receivedOn,
          paymentTerms: receipt.paymentTerms,
          dueOn: receipt.dueOn,
          invoiceTotal: receipt.invoiceTotal ?? '',
          cfdiUuid: receipt.cfdiUuid,
          notes: receipt.notes ?? '',
          lines: receipt.lines.map((l) => ({ partId: l.part.id, quantity: l.quantity, unitCost: l.unitCost })),
        }
      : { supplierId: '', supplierInvoice: '', receivedOn: today(), paymentTerms: 'cash', dueOn: null, invoiceTotal: '', cfdiUuid: null, notes: '', lines: [] },
  })
  const [supplier, setSupplier] = useState<{ name: string; creditDays: number | null } | null>(
    receipt ? { name: receipt.supplier.name, creditDays: null } : null,
  )
  const {
    register,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = form
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'lines' })
  // Del XML: conceptos que falta ligar a una refacción, y el proveedor por dar de alta.
  const [pending, setPending] = useState<PendingConcept[]>([])
  const [proposals, setProposals] = useState<ProposalsState>('unavailable')
  const [fromPdf, setFromPdf] = useState(false)
  // La factura cargada y los conceptos que van a Gastos (índices en la factura).
  const [invoiceLoaded, setInvoiceLoaded] = useState<CfdiInvoice | null>(null)
  const [toExpense, setToExpense] = useState<{ at: number; item: PendingConcept }[]>([])
  const navigate = useNavigate()
  const [newSupplier, setNewSupplier] = useState<Partial<SupplierFormValues> | null>(null)
  const { data: workshop } = useQuery(workshopQueryOptions)
  const cfdiUuid = watch('cfdiUuid')
  const lines = watch('lines')
  const terms = watch('paymentTerms')
  const expected = useExpectedParts(watch('supplierId')).filter((r) => !lines.some((l) => l.partId === r.part.id))
  const receivedOn = watch('receivedOn')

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
    if (workshop?.rfc && invoice.receiverRfc && workshop.rfc.toUpperCase() !== invoice.receiverRfc) {
      toast.warning(`Ojo: la factura está a nombre del RFC ${invoice.receiverRfc}, no del taller`)
    }
    setWithVat(false)
    form.setValue('supplierInvoice', invoice.invoice ?? '')
    form.setValue('invoiceTotal', invoice.total)
    form.setValue('cfdiUuid', invoice.uuid)
    const known = invoice.lines.flatMap((l, i) => {
      const part = match.lines[i]?.part
      return part ? [{ l, part }] : []
    })
    setInfo((m) => ({ ...m, ...Object.fromEntries(known.map(({ part }) => [part.id, infoOf(part)])) }))
    replace(known.map(({ l, part }) => ({ partId: part.id, quantity: l.quantity, unitCost: l.unitCost, supplierCode: l.code })))
    setInvoiceLoaded(invoice)
    setToExpense([])
    const unknown = invoice.lines.filter((_, i) => !match.lines[i]?.part)
    setPending(unknown.map((line) => ({ line, proposal: null })))
    setFromPdf(invoice.source === 'pdf')
    void loadProposals(invoice, unknown)
    if (match.supplier) {
      if (!match.supplier.active) toast.warning(`${match.supplier.name} está inactivo: actívalo o elige otro proveedor`)
      pickSupplier(match.supplier)
    } else {
      setSupplier(null)
      form.setValue('supplierId', '')
      setNewSupplier({ name: invoice.issuer.name ?? invoice.issuer.rfc, legalName: invoice.issuer.name ?? '', rfc: invoice.issuer.rfc })
    }
    toast.success(
      `${invoice.source === 'pdf' ? 'PDF leído por la IA' : 'XML leído'}: ${known.length} de ${invoice.lines.length} conceptos reconocidos`,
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
    append({ partId: part.id, quantity: l.quantity, unitCost: l.unitCost, supplierCode: l.code })
    setPending((ps) => ps.filter((_, i) => i !== index))
  }

  /** Agrega una pieza que se esperaba de este proveedor; si viene de un concepto de la factura, con sus datos. */
  function addExpected(r: PartRequest, from?: PendingConcept['line']) {
    const p = r.part
    // La misma pieza puede esperarse para varias órdenes: va en un solo renglón.
    const total = expected.filter((x) => x.part.id === p.id).reduce((n, x) => n + Number(x.quantity), 0)
    setInfo((m) => ({ ...m, [p.id]: { code: p.code, name: p.name, detail: [p.brandName, p.partNumber].filter(Boolean).join(' '), unit: p.unit } }))
    append({ partId: p.id, quantity: from?.quantity ?? String(total), unitCost: from?.unitCost ?? r.quotedCost ?? '', supplierCode: from?.code })
  }

  /** Al elegir proveedor se propone contado o crédito con su plazo. */
  function pickSupplier(s: { id: string; name: string; creditDays: number }) {
    setSupplier({ name: s.name, creditDays: s.creditDays })
    form.setValue('supplierId', s.id)
    form.clearErrors('supplierId')
    setTerms(s.creditDays > 0 ? 'credit' : 'cash', s.creditDays)
  }

  function setTerms(t: 'cash' | 'credit', days = supplier?.creditDays ?? 30) {
    form.setValue('paymentTerms', t)
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(receivedOn)
    form.setValue('dueOn', t === 'credit' && valid ? addDays(receivedOn, days || 30) : null)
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
    void navigate({ to: '/expenses/new', state: { expenseFromInvoice: { invoice: invoiceLoaded, lineIndexes } } })
  }

  // Toda la factura es gasto (nada se reconoció y la IA no ve refacciones): no hace falta entrada.
  const allExpense =
    invoiceLoaded !== null &&
    lines.length === 0 &&
    pending.length + toExpense.length === invoiceLoaded.lines.length &&
    pending.every((p) => p.proposal?.kind === 'expense')

  const onSubmit = form.handleSubmit(async (data) => {
    if (pending.length) {
      toast.error('Liga o descarta los conceptos de la factura que faltan')
      return
    }
    const payload = withVat ? { ...data, lines: data.lines.map((l) => ({ ...l, unitCost: removeVat(l.unitCost, IVA_RATE_PERCENT) })) } : data
    try {
      const saved = await save.mutateAsync({ id: receipt?.id, data: payload })
      if (toExpense.length) {
        toast.success(`Entrada ${formatReceiptNumber(saved.number)} guardada en borrador; ahora registra el gasto de la misma factura`)
        openExpense(toExpense.map((x) => x.at).sort((a, b) => a - b))
        return
      }
      toast.success('Entrada guardada en borrador')
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Entrada de mercancía" className="grid gap-6">
      {!receipt ? (
        <div className="flex flex-wrap items-center gap-3">
          <CfdiButton onLoaded={applyCfdi} />
          {cfdiUuid ? (
            <span className="text-sm text-muted-foreground">
              Folio fiscal <span className="font-mono text-xs">{cfdiUuid}</span>
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">o captura la entrada a mano.</span>
          )}
        </div>
      ) : null}
      <section className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field id="receipt-supplier" label="Proveedor" error={errors.supplierId?.message}>
            {supplier ? (
              <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-1.5 text-sm">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-success" aria-hidden />
                  <span className="font-medium">{supplier.name}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSupplier(null)}>
                  Cambiar
                </Button>
              </div>
            ) : (
              <SupplierPicker id="receipt-supplier" autoFocus invalid={!!errors.supplierId} onPick={pickSupplier} />
            )}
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

      <section className="grid gap-4 sm:grid-cols-6">
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">Pago</legend>
          <div className="flex gap-4 text-sm">
            {(['cash', 'credit'] as const).map((t) => (
              <label key={t} className="flex items-center gap-2">
                <input type="radio" name="paymentTerms" checked={terms === t} onChange={() => setTerms(t)} />
                {PAYMENT_TERMS_LABELS[t]}
              </label>
            ))}
          </div>
        </fieldset>
        {terms === 'credit' ? (
          <div className="sm:col-span-2">
            <Field id="receipt-dueOn" label="Vence" error={errors.dueOn?.message}>
              <Input id="receipt-dueOn" type="date" {...register('dueOn')} />
            </Field>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <Field id="receipt-invoiceTotal" label="Total de la factura con IVA (opcional)" error={errors.invoiceTotal?.message}>
            <Input id="receipt-invoiceTotal" inputMode="decimal" autoComplete="off" placeholder={formatMoney(withTax)} {...register('invoiceTotal')} />
          </Field>
        </div>
      </section>

      {fromPdf ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          La IA leyó esta factura del PDF. Revisa cantidades, costos y total antes de guardar. Si tienes el archivo XML, úsalo: los datos salen exactos.
        </p>
      ) : null}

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
          <span className="font-semibold tabular-nums">{formatMoney(total.toFixed(2))}</span> · Con IVA{' '}
          <span className="font-semibold tabular-nums">{formatMoney(withTax)}</span>
        </p>
      </section>

      <Field id="receipt-notes" label="Notas (opcional)" error={errors.notes?.message}>
        <Textarea id="receipt-notes" rows={2} {...register('notes')} />
      </Field>

      <SupplierDialog
        open={newSupplier !== null}
        defaults={newSupplier ?? undefined}
        onClose={() => setNewSupplier(null)}
        onSaved={(s) => pickSupplier(s)}
      />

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
