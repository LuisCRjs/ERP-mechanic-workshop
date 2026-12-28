import {
  addDays,
  costAmount,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type Expense,
  type ExpenseCategory,
  type ExpenseFormValues,
  type ExpenseInput,
  expenseInputSchema,
  expenseTax,
  formatExpenseNumber,
  formatMoney,
  fromHundredths,
  moneySchema,
  PAYMENT_TERMS_LABELS,
  type SupplierFormValues,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { matchCfdi, proposeParts } from '@/features/inventory/api'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { CfdiButton } from '@/features/inventory/cfdi-import'
import { showServerErrors } from '@/features/orders/server-errors'
import { SupplierDialog } from '@/features/suppliers/supplier-dialog'
import { SupplierPicker } from '@/features/suppliers/supplier-picker'
import { workshopQueryOptions } from '@/features/workshop/api'
import { expenseByCfdi, useSaveExpense } from './api'

/** Factura que llega desde otra pantalla (la entrada) para registrarla, o parte de ella, como gasto. */
export type ExpenseFromInvoice = {
  invoice: CfdiInvoice
  /** Solo estos conceptos (los que no van al almacén); sin esto, todos. */
  lineIndexes?: number[]
}

const today = () => new Date().toLocaleDateString('en-CA')
const amountOf = (quantity: string, unitCost: string) => fromHundredths(toHundredths(costAmount(quantity, unitCost)))

/** Captura o edición de un gasto, a mano o desde la factura (XML o PDF) con ayuda de la IA. */
export function ExpenseForm({
  expense,
  fromInvoice,
  onSaved,
  onCancel,
}: {
  expense?: Expense
  fromInvoice?: ExpenseFromInvoice
  onSaved: (e: Expense) => void
  onCancel: () => void
}) {
  const save = useSaveExpense()
  const { data: workshop } = useQuery(workshopQueryOptions)
  const form = useForm<ExpenseFormValues, unknown, ExpenseInput>({
    resolver: zodResolver(expenseInputSchema),
    defaultValues: expense
      ? {
          supplierId: expense.supplier.id,
          spentOn: expense.spentOn,
          category: expense.category,
          supplierInvoice: expense.supplierInvoice ?? '',
          paymentTerms: expense.paymentTerms,
          dueOn: expense.dueOn,
          tax: expense.tax,
          cfdiUuid: expense.cfdiUuid,
          notes: expense.notes ?? '',
          lines: expense.lines,
        }
      : {
          supplierId: '',
          spentOn: today(),
          category: 'other',
          supplierInvoice: '',
          paymentTerms: 'cash',
          dueOn: null,
          tax: '',
          cfdiUuid: null,
          notes: '',
          lines: [{ description: '', amount: '' }],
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
  const [supplier, setSupplier] = useState<{ name: string; creditDays: number | null } | null>(
    expense ? { name: expense.supplier.name, creditDays: null } : null,
  )
  const [newSupplier, setNewSupplier] = useState<Partial<SupplierFormValues> | null>(null)
  const [aiNote, setAiNote] = useState<{ category: ExpenseCategory | null; parts: string[] } | null>(null)
  const [fromPdf, setFromPdf] = useState(false)

  const lines = watch('lines')
  const terms = watch('paymentTerms')
  const spentOn = watch('spentOn')
  const cfdiUuid = watch('cfdiUuid')
  const tax = watch('tax')
  const subtotal = lines.reduce((s, l) => s + (moneySchema().safeParse(l.amount).success ? toHundredths(moneySchema().parse(l.amount)) : 0), 0)
  const taxValue = moneySchema().safeParse(tax)
  const total = subtotal + (taxValue.success ? toHundredths(taxValue.data) : 0)

  function pickSupplier(s: { id: string; name: string; creditDays: number }) {
    setSupplier({ name: s.name, creditDays: s.creditDays })
    setValue('supplierId', s.id)
    form.clearErrors('supplierId')
    setTerms(s.creditDays > 0 ? 'credit' : 'cash', s.creditDays)
  }

  function setTerms(t: 'cash' | 'credit', days = supplier?.creditDays ?? 30) {
    setValue('paymentTerms', t)
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(spentOn)
    setValue('dueOn', t === 'credit' && valid ? addDays(spentOn, days || 30) : null)
  }

  /** Llena el gasto con la factura: proveedor, fecha, conceptos, IVA y la categoría que propone la IA. */
  async function applyInvoice(invoice: CfdiInvoice, lineIndexes?: number[]) {
    if (invoice.uuid) {
      const dup = await expenseByCfdi(invoice.uuid).catch(() => null)
      if (dup) {
        toast.error(`Esa factura ya se registró en el gasto ${formatExpenseNumber(dup.number)}`)
        return
      }
    }
    if (workshop?.rfc && invoice.receiverRfc && workshop.rfc.toUpperCase() !== invoice.receiverRfc) {
      toast.warning(`Ojo: la factura está a nombre del RFC ${invoice.receiverRfc}, no del taller`)
    }
    const chosen = invoice.lines.filter((_, i) => !lineIndexes || lineIndexes.includes(i))
    replace(chosen.map((l) => ({ description: l.description, amount: amountOf(l.quantity, l.unitCost) })))
    const sub = chosen.reduce((s, l) => s + toHundredths(amountOf(l.quantity, l.unitCost)), 0)
    // Toda la factura es gasto: el IVA es lo que falta para su total (respeta IEPS y exentos). Si es parte, 16%.
    const whole = chosen.length === invoice.lines.length
    const rest = toHundredths(invoice.total) - sub
    setValue('tax', whole && rest >= 0 ? fromHundredths(rest) : expenseTax(fromHundredths(sub)))
    setValue('spentOn', invoice.issuedOn)
    setValue('supplierInvoice', invoice.invoice ?? '')
    setValue('cfdiUuid', invoice.uuid)
    setFromPdf(invoice.source === 'pdf')

    const match = await matchCfdi({ issuerRfc: invoice.issuer.rfc, uuid: null, codes: [] }).catch(() => null)
    if (match?.supplier) {
      if (!match.supplier.active) toast.warning(`${match.supplier.name} está inactivo: actívalo o elige otro proveedor`)
      pickSupplier(match.supplier)
    } else {
      setSupplier(null)
      setValue('supplierId', '')
      setNewSupplier({ name: invoice.issuer.name ?? invoice.issuer.rfc, legalName: invoice.issuer.name ?? '', rfc: invoice.issuer.rfc })
    }
    toast.success(invoice.source === 'pdf' ? 'PDF leído por la IA' : 'XML leído')
    void suggestCategory(invoice, chosen)
  }

  /** La IA dice en qué categoría va y avisa si la factura trae refacciones (esas van en una entrada). */
  async function suggestCategory(invoice: CfdiInvoice, chosen: CfdiInvoice['lines']) {
    try {
      const proposals = await proposeParts({
        issuer: invoice.issuer,
        lines: chosen.map((l) => ({ code: l.code, description: l.description, unit: l.unit, satUnitKey: l.satUnitKey, satProductKey: l.satProductKey })),
      })
      const counts = new Map<ExpenseCategory, number>()
      for (const p of proposals) if (p.expenseCategory) counts.set(p.expenseCategory, (counts.get(p.expenseCategory) ?? 0) + 1)
      const category = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      if (category) setValue('category', category)
      setAiNote({ category, parts: proposals.filter((p) => p.kind === 'part').map((p) => p.name) })
    } catch {
      setAiNote(null)
    }
  }

  // Factura que llega desde la entrada: se aplica una sola vez.
  const applied = useRef(false)
  useEffect(() => {
    if (fromInvoice && !applied.current) {
      applied.current = true
      void applyInvoice(fromInvoice.invoice, fromInvoice.lineIndexes)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromInvoice])

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await save.mutateAsync({ id: expense?.id, data })
      toast.success(expense ? 'Gasto actualizado' : `Gasto ${formatExpenseNumber(saved.number)} registrado`)
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Gasto" className="grid gap-6">
      {!expense ? (
        <div className="flex flex-wrap items-center gap-3">
          <CfdiButton onLoaded={(invoice) => void applyInvoice(invoice)} />
          {cfdiUuid ? (
            <span className="text-sm text-muted-foreground">
              Folio fiscal <span className="font-mono text-xs">{cfdiUuid}</span>
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">o captura el gasto a mano.</span>
          )}
        </div>
      ) : null}

      {fromPdf ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          La IA leyó esta factura del PDF. Revisa qué incluye, los importes y el IVA antes de guardar.
        </p>
      ) : null}
      {aiNote ? (
        <div className="grid gap-1 rounded-md border border-dashed px-3 py-2 text-sm" aria-label="Propuesta de la IA">
          {aiNote.category ? (
            <p className="flex items-center gap-1.5">
              <Sparkles className="size-3.5" aria-hidden /> La IA propone la categoría <span className="font-medium">{EXPENSE_CATEGORY_LABELS[aiNote.category]}</span>.
            </p>
          ) : null}
          {aiNote.parts.length ? (
            <p className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              Esta factura trae refacciones ({aiNote.parts.join(', ')}). Regístralas en Entradas para que se sumen al almacén y quítalas de aquí.
            </p>
          ) : null}
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field id="expense-supplier" label="Proveedor" error={errors.supplierId?.message}>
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
              <SupplierPicker id="expense-supplier" invalid={!!errors.supplierId} onPick={pickSupplier} />
            )}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field id="expense-category" label="Categoría" error={errors.category?.message}>
            <NativeSelect id="expense-category" {...register('category')}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className="sm:col-span-1">
          <Field id="expense-spentOn" label="Fecha" error={errors.spentOn?.message}>
            <Input id="expense-spentOn" type="date" {...register('spentOn')} />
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
          {terms === 'credit' ? <p className="text-xs text-muted-foreground">Lo verás en Por pagar hasta que lo pagues.</p> : null}
        </fieldset>
        {terms === 'credit' ? (
          <div className="sm:col-span-2">
            <Field id="expense-dueOn" label="Vence" error={errors.dueOn?.message}>
              <Input id="expense-dueOn" type="date" {...register('dueOn')} />
            </Field>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <Field id="expense-supplierInvoice" label="Factura (opcional)" error={errors.supplierInvoice?.message}>
            <Input id="expense-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
          </Field>
        </div>
      </section>

      <section className="grid gap-3" aria-label="Conceptos">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium">Conceptos</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => append({ description: '', amount: '' })}>
            <Plus aria-hidden /> Agregar concepto
          </Button>
        </div>
        {fields.map((f, i) => (
          <div key={f.id} className="grid grid-cols-[1fr_10rem_auto] items-start gap-2">
            <div>
              <Input
                aria-label={`Concepto ${i + 1}`}
                placeholder="Gasolina, comida, torneado de discos…"
                aria-invalid={!!errors.lines?.[i]?.description}
                {...register(`lines.${i}.description`)}
              />
              {errors.lines?.[i]?.description ? <p className="mt-1 text-xs text-destructive">{errors.lines[i]?.description?.message}</p> : null}
            </div>
            <div>
              <Input
                aria-label={`Importe sin IVA ${i + 1}`}
                inputMode="decimal"
                placeholder="$0.00"
                className="text-right"
                aria-invalid={!!errors.lines?.[i]?.amount}
                {...register(`lines.${i}.amount`)}
              />
              {errors.lines?.[i]?.amount ? <p className="mt-1 text-xs text-destructive">{errors.lines[i]?.amount?.message}</p> : null}
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label={`Quitar concepto ${i + 1}`} disabled={fields.length === 1} onClick={() => remove(i)}>
              <X aria-hidden />
            </Button>
          </div>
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
            <label htmlFor="expense-tax" className="text-muted-foreground">
              IVA
            </label>
            <span className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => setValue('tax', expenseTax(fromHundredths(subtotal)))}>
                16%
              </Button>
              <Input id="expense-tax" inputMode="decimal" className="w-32 text-right" aria-invalid={!!errors.tax} {...register('tax')} />
            </span>
          </div>
          {errors.tax ? <p className="text-right text-xs text-destructive">{errors.tax.message}</p> : null}
          <div className="flex justify-between border-t pt-2 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(fromHundredths(total))}</span>
          </div>
        </div>
      </section>

      <Field id="expense-notes" label="Notas (opcional)" error={errors.notes?.message}>
        <Textarea id="expense-notes" rows={2} {...register('notes')} />
      </Field>

      <SupplierDialog open={newSupplier !== null} defaults={newSupplier ?? undefined} onClose={() => setNewSupplier(null)} onSaved={(s) => pickSupplier(s)} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {expense ? 'Guardar cambios' : 'Registrar gasto'}
        </Button>
      </div>
    </form>
  )
}
