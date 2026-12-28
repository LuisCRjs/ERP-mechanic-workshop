import {
  type CfdiMatch,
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
  hundredthsOf,
  PAYMENT_TERMS_LABELS,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Plus, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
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
import { InvoiceSource, PdfNotice, readFromText, SupplierField, useSupplierDocument, invoiceTax, useIncomingInvoice } from '@/features/suppliers/supplier-document'
import { today } from '@/lib/dates'
import { expenseByCfdi, useSaveExpense } from './api'

/** Factura que llega desde otra pantalla (la entrada) para registrarla, o parte de ella, como gasto. */
export type ExpenseFromInvoice = {
  invoice: CfdiInvoice
  /** Solo estos conceptos (los que no van al almacén); sin esto, todos. */
  lineIndexes?: number[]
}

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
  const doc = useSupplierDocument(
    {
      setSupplierId: (id) => {
        setValue('supplierId', id)
        form.clearErrors('supplierId')
      },
      terms: {
        date: () => form.getValues('spentOn'),
        set: (terms, dueOn) => {
          setValue('paymentTerms', terms)
          setValue('dueOn', dueOn)
        },
      },
    },
    expense ? { id: expense.supplier.id, name: expense.supplier.name, creditDays: null } : null,
  )
  const [aiNote, setAiNote] = useState<{ category: ExpenseCategory | null; parts: string[] } | null>(null)

  const lines = watch('lines')
  const terms = watch('paymentTerms')
  const cfdiUuid = watch('cfdiUuid')
  const tax = watch('tax')
  const subtotal = lines.reduce((sum, l) => sum + hundredthsOf(l.amount), 0)
  const total = subtotal + hundredthsOf(tax)

  /** Llena el gasto con la factura: proveedor, fecha, conceptos, IVA y la categoría que propone la IA. */
  async function applyInvoice(invoice: CfdiInvoice, { match, lineIndexes }: { match?: CfdiMatch; lineIndexes?: number[] } = {}) {
    if (invoice.uuid) {
      const dup = await expenseByCfdi(invoice.uuid).catch(() => null)
      if (dup) {
        toast.error(`Esa factura ya se registró en el gasto ${formatExpenseNumber(dup.number)}`)
        return
      }
    }
    doc.checkReceiver(invoice, 'factura')
    const chosen = invoice.lines.filter((_, i) => !lineIndexes || lineIndexes.includes(i))
    const amounts = chosen.map((l) => amountOf(l.quantity, l.unitCost))
    replace(chosen.map((l, i) => ({ description: l.description, amount: amounts[i]! })))
    // Si solo es parte de la factura, su total no dice cuánto IVA le toca: 16%.
    const whole = chosen.length === invoice.lines.length
    setValue('tax', whole ? invoiceTax(invoice.total, amounts) : expenseTax(fromHundredths(amounts.reduce((sum, a) => sum + toHundredths(a), 0))))
    setValue('spentOn', invoice.issuedOn)
    setValue('supplierInvoice', invoice.invoice ?? '')
    setValue('cfdiUuid', invoice.uuid)

    const found = match ?? (await matchCfdi({ issuerRfc: invoice.issuer.rfc, uuid: null, codes: [] }).catch(() => null))
    doc.recognize(invoice, found?.supplier ?? null)
    toast.success(readFromText(invoice))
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

  // Factura que llega desde la entrada.
  useIncomingInvoice(fromInvoice, ({ invoice, lineIndexes }) => applyInvoice(invoice, { lineIndexes }))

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
        <InvoiceSource button={<CfdiButton onLoaded={(invoice, match) => void applyInvoice(invoice, { match })} />} cfdiUuid={cfdiUuid} hint="o captura el gasto a mano." />
      ) : null}

      <PdfNotice doc={doc}>
        La IA leyó esta factura del PDF. Revisa qué incluye, los importes y el IVA antes de guardar.
      </PdfNotice>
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
          <SupplierField id="expense-supplier" doc={doc} error={errors.supplierId?.message} />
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
                <input type="radio" name="paymentTerms" checked={terms === t} onChange={() => doc.setTerms(t)} />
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
