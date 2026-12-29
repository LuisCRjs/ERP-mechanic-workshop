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
  fromHundredths,
  hundredthsOf,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Plus, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { errorProps, Field, FieldError } from '@/components/field'
import { FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass } from '@/components/form-page'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { matchCfdi, proposeParts } from '@/features/inventory/api'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { CfdiButton } from '@/features/inventory/cfdi-import'
import { showServerErrors } from '@/features/orders/server-errors'
import { DocumentTotals, InvoiceSource, PaymentTermsField, PdfNotice, readFromText, SupplierField, useSupplierDocument, invoiceTax, useIncomingInvoice } from '@/features/suppliers/supplier-document'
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
  const doc = useSupplierDocument(
    {
      setSupplierId: (id) => {
        setValue('supplierId', id, { shouldDirty: true })
        form.clearErrors('supplierId')
      },
      terms: {
        date: () => form.getValues('spentOn'),
        set: (terms, dueOn) => {
          setValue('paymentTerms', terms, { shouldDirty: true })
          setValue('dueOn', dueOn, { shouldDirty: true })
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
      allowLeaving()
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Gasto" className={formPageClass}>
      <FormHeader
        back={{ to: '/expenses', label: 'Gastos' }}
        title={expense ? <>Editar gasto <span className="font-mono">{formatExpenseNumber(expense.number)}</span></> : 'Nuevo gasto'}
      >
        {expense ? null : (
          <InvoiceSource button={<CfdiButton onLoaded={(invoice, match) => void applyInvoice(invoice, { match })} />} cfdiUuid={cfdiUuid} />
        )}
      </FormHeader>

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

      <FormCard>
        <FormPart title="Factura">
          <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-6">
            <div className="col-span-2 min-w-0 sm:col-span-3">
              <SupplierField id="expense-supplier" doc={doc} error={errors.supplierId?.message} />
            </div>
            <div className="col-span-2 sm:col-span-3">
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
            <div className="sm:col-span-3">
              <Field id="expense-supplierInvoice" label="Número (opcional)" error={errors.supplierInvoice?.message}>
                <Input id="expense-supplierInvoice" autoComplete="off" {...register('supplierInvoice')} />
              </Field>
            </div>
            <div className="sm:col-span-3">
              <Field id="expense-spentOn" label="Fecha" error={errors.spentOn?.message}>
                <Input id="expense-spentOn" type="date" {...register('spentOn')} />
              </Field>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <PaymentTermsField doc={doc} terms={terms}>
                {terms === 'credit' ? <p className="text-sm text-muted-foreground">Lo verás en Por pagar hasta que lo pagues.</p> : null}
              </PaymentTermsField>
            </div>
            {terms === 'credit' ? (
              <div className="max-sm:col-span-2 sm:col-span-3">
                <Field id="expense-dueOn" label="Vence" error={errors.dueOn?.message}>
                  <Input id="expense-dueOn" type="date" {...register('dueOn')} />
                </Field>
              </div>
            ) : null}
          </div>
        </FormPart>

        <FormPart
          title="Qué se compró"
          action={
            <Button type="button" variant="outline" onClick={() => append({ description: '', amount: '' })}>
              <Plus aria-hidden /> Agregar renglón
            </Button>
          }
        >
          <ul className="grid gap-3">
            {fields.map((f, i) => {
              const err = errors.lines?.[i]
              const id = `expense-line-${i}`
              return (
                <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
                  <div className="grid gap-1.5 max-sm:col-span-2">
                    <Input
                      aria-label={`Descripción ${i + 1}`}
                      placeholder="Gasolina, comida, torneado de discos…"
                      {...errorProps(`${id}-description`, err?.description)}
                      {...register(`lines.${i}.description`)}
                    />
                    <FieldError id={`${id}-description`}>{err?.description?.message}</FieldError>
                  </div>
                  <div className="grid gap-1.5">
                    <Input
                      aria-label={`Importe sin IVA ${i + 1}`}
                      inputMode="decimal"
                      placeholder="$0.00 sin IVA"
                      className="text-right"
                      {...errorProps(`${id}-amount`, err?.amount)}
                      {...register(`lines.${i}.amount`)}
                    />
                    <FieldError id={`${id}-amount`}>{err?.amount?.message}</FieldError>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Quitar renglón ${i + 1}`} disabled={fields.length === 1} onClick={() => remove(i)}>
                    <X aria-hidden />
                  </Button>
                </li>
              )
            })}
          </ul>
          <FieldError id="expense-lines">{errors.lines?.message ?? errors.lines?.root?.message}</FieldError>
          <DocumentTotals
            id="expense-tax"
            subtotal={subtotal}
            total={total}
            totalLabel="Total"
            taxField={register('tax')}
            taxError={errors.tax?.message}
            onStandardTax={() => setValue('tax', expenseTax(fromHundredths(subtotal)), { shouldDirty: true, shouldValidate: !!errors.tax })}
          />
        </FormPart>

        <FormPart>
          <Field id="expense-notes" label="Notas (opcional)" error={errors.notes?.message}>
            <Textarea id="expense-notes" rows={2} {...register('notes')} />
          </Field>
        </FormPart>
      </FormCard>

      <FormActions control={control} submitting={isSubmitting} submitLabel={expense ? 'Guardar cambios' : 'Registrar gasto'} onCancel={onCancel} />
      {leaveDialog}
    </form>
  )
}
