import { addDays, expenseTax, formatMoney, fromHundredths, PAYMENT_TERMS_LABELS, type SupplierFormValues, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorProps, Field, FieldError } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { workshopQueryOptions } from '@/features/workshop/api'
import { SupplierDialog } from './supplier-dialog'
import { SupplierPicker } from './supplier-picker'

/*
 * Lo que tienen en común los documentos de un proveedor (entrada, gasto y nota
 * de crédito) al capturarlos a mano o desde su factura: quién es el proveedor,
 * cuándo se paga, el IVA y los avisos. Los renglones son de cada formulario.
 */

type DocumentSupplier = { id: string; name: string; creditDays: number | null }
type PaymentTerms = 'cash' | 'credit'

/** Cómo escribe este módulo en el formulario de cada documento. */
export type DocumentForm = {
  setSupplierId: (id: string) => void
  /** Solo los que se pagan: la fecha del documento se lee al momento, no la del último dibujo. */
  terms?: { date: () => string; set: (terms: PaymentTerms, dueOn: string | null) => void }
}

/** Vencimiento propuesto; sin plazo conocido, 30 días. */
export const proposedDueOn = (date: string, terms: PaymentTerms, creditDays: number | null) =>
  terms === 'credit' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? addDays(date, creditDays || 30) : null

/** IVA leído de la factura: lo que falta para su total (respeta IEPS y exentos); si no cuadra, 16%. */
export function invoiceTax(invoiceTotal: string, amounts: string[]) {
  const subtotal = amounts.reduce((sum, a) => sum + toHundredths(a), 0)
  const rest = toHundredths(invoiceTotal) - subtotal
  return rest >= 0 ? fromHundredths(rest) : expenseTax(fromHundredths(subtotal))
}

export function useSupplierDocument(form: DocumentForm, initial: DocumentSupplier | null = null) {
  const [supplier, setSupplier] = useState(initial)
  const [newSupplier, setNewSupplier] = useState<Partial<SupplierFormValues> | null>(null)
  const [fromPdf, setFromPdf] = useState(false)
  const { data: workshop } = useQuery(workshopQueryOptions)

  function setTerms(terms: PaymentTerms, creditDays = supplier?.creditDays ?? null) {
    form.terms?.set(terms, proposedDueOn(form.terms.date(), terms, creditDays))
  }

  /** Al elegir proveedor se propone contado o crédito con su plazo. */
  function pick(s: { id: string; name: string; creditDays: number }) {
    setSupplier({ id: s.id, name: s.name, creditDays: s.creditDays })
    form.setSupplierId(s.id)
    setTerms(s.creditDays > 0 ? 'credit' : 'cash', s.creditDays)
  }

  /** Lo que se ve y lo que se guarda se vacían juntos. */
  function clear() {
    setSupplier(null)
    form.setSupplierId('')
  }

  return {
    supplier,
    pick,
    clear,
    setTerms,
    fromPdf,
    newSupplier,
    closeNewSupplier: () => setNewSupplier(null),

    /** Avisa si la factura está a nombre de otro. */
    checkReceiver(invoice: CfdiInvoice, what: 'factura' | 'nota') {
      if (workshop?.rfc && invoice.receiverRfc && workshop.rfc.toUpperCase() !== invoice.receiverRfc) {
        toast.warning(`Ojo: la ${what} está a nombre del RFC ${invoice.receiverRfc}, no del taller`)
      }
    },

    /**
     * Pone el proveedor reconocido por su RFC; si no está registrado, abre su
     * alta ya llenada. La fecha del documento ya debe estar en el formulario.
     */
    recognize(invoice: CfdiInvoice, match: { id: string; name: string; active: boolean; creditDays?: number } | null) {
      setFromPdf(invoice.source === 'pdf')
      if (match) {
        if (!match.active) toast.warning(`${match.name} está dado de baja: vuelve a darlo de alta o elige otro proveedor`)
        pick({ ...match, creditDays: match.creditDays ?? 0 })
        return
      }
      clear()
      const name = invoice.issuer.name
      setNewSupplier({ name: name ?? invoice.issuer.rfc, legalName: name ?? '', rfc: invoice.issuer.rfc })
    },
  }
}

export type SupplierDocument = ReturnType<typeof useSupplierDocument>

export const readFromText = (invoice: CfdiInvoice) => (invoice.source === 'pdf' ? 'PDF leído por la IA' : 'XML leído')

/** Aplica una sola vez la factura que llega desde otra pantalla. */
export function useIncomingInvoice<T>(incoming: T | undefined, apply: (incoming: T) => Promise<void>) {
  const applied = useRef(false)
  useEffect(() => {
    if (incoming === undefined || applied.current) return
    applied.current = true
    apply(incoming).catch(() => toast.error('No se pudo leer la factura: cárgala otra vez'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])
}

/** Botón para cargar el archivo y, ya leído, su folio fiscal. */
export function InvoiceSource({ button, cfdiUuid, hint }: { button: ReactNode; cfdiUuid: string | null | undefined; hint?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {button}
      {cfdiUuid ? (
        <span className="text-sm text-muted-foreground">
          Folio fiscal <span className="font-mono text-xs wrap-anywhere">{cfdiUuid}</span>
        </span>
      ) : hint ? (
        <span className="text-sm text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  )
}

/** Aviso de que los datos los leyó la IA de un PDF. */
export function PdfNotice({ doc, children }: { doc: SupplierDocument; children: ReactNode }) {
  return doc.fromPdf ? <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">{children}</p> : null
}

/** Subtotal, IVA (editable) y total de un gasto o una nota. Importes en centésimas. */
export function DocumentTotals({
  id,
  subtotal,
  total,
  totalLabel,
  taxField,
  taxError,
  onStandardTax,
}: {
  /** Id del campo del IVA. */
  id: string
  subtotal: number
  total: number
  totalLabel: string
  taxField: UseFormRegisterReturn
  taxError?: string
  onStandardTax: () => void
}) {
  return (
    <div className="grid gap-2 border-t pt-4 text-sm sm:ml-auto sm:w-80">
      <div className="flex justify-between">
        <span className="text-muted-foreground">Sin IVA</span>
        <span className="tabular-nums">{formatMoney(fromHundredths(subtotal))}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-muted-foreground">
          IVA
        </label>
        <span className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" aria-label="Calcular IVA del 16%" onClick={onStandardTax}>
            16%
          </Button>
          <Input id={id} inputMode="decimal" className="w-32 text-right" {...errorProps(id, taxError)} {...taxField} />
        </span>
      </div>
      <FieldError id={id}>{taxError}</FieldError>
      <div className="flex justify-between border-t pt-2 font-semibold">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{formatMoney(fromHundredths(total))}</span>
      </div>
    </div>
  )
}

/** De contado o a crédito. */
export function PaymentTermsField({ doc, terms, children }: { doc: SupplierDocument; terms: PaymentTerms; children?: ReactNode }) {
  return (
    <fieldset className="grid min-w-0 content-start gap-2">
      <legend className="mb-2 text-sm leading-none font-medium">Pago</legend>
      <div className="flex h-9 rounded-md border p-0.5 touch:h-11">
        {(['cash', 'credit'] as const).map((t) => (
          <label
            key={t}
            className="grid flex-1 cursor-pointer place-items-center rounded-sm px-2 text-sm font-medium hover:bg-muted has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background touch:min-h-0"
          >
            <input type="radio" name="paymentTerms" className="sr-only" checked={terms === t} onChange={() => doc.setTerms(t)} />
            {PAYMENT_TERMS_LABELS[t]}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  )
}

/** Proveedor elegido (con "Cambiar") o su buscador, y el alta del que trae la factura. */
export function SupplierField({ id, doc, error, autoFocus }: { id: string; doc: SupplierDocument; error?: string; autoFocus?: boolean }) {
  return (
    <>
      <Field id={id} label="Proveedor" error={error}>
        {doc.supplier ? (
          <div className="flex items-center justify-between gap-2 min-h-9 rounded-md border py-0.5 pr-0.5 pl-3 text-sm touch:min-h-11">
            <span className="flex min-w-0 items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
              <span className="truncate font-medium">{doc.supplier.name}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={doc.clear}>
              Cambiar
            </Button>
          </div>
        ) : (
          <SupplierPicker id={id} autoFocus={autoFocus} invalid={!!error} onPick={doc.pick} />
        )}
      </Field>
      <SupplierDialog open={doc.newSupplier !== null} defaults={doc.newSupplier ?? undefined} onClose={doc.closeNewSupplier} onSaved={doc.pick} />
    </>
  )
}
