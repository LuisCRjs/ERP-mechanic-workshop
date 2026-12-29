import { FieldError } from '@/components/field'

const OPTIONS = [
  { value: true, label: 'Sí' },
  { value: false, label: 'No' },
]

/** "¿Quiere factura?": se contesta al cobrar o en la sección Factura de la orden. */
export function InvoiceChoice({
  id,
  value,
  onChange,
  error,
  disabled,
}: {
  id: string
  value: boolean | null
  onChange: (wants: boolean) => void
  error?: string
  disabled?: boolean
}) {
  return (
    <fieldset className="grid gap-2" disabled={disabled} aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-sm leading-none font-medium">¿Quiere factura?</legend>
      <div className="grid min-w-44 grid-cols-2 gap-2 sm:max-w-60">
        {OPTIONS.map((o) => (
          <label
            key={o.label}
            className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm font-medium shadow-xs has-checked:border-primary has-checked:bg-brand-soft has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-60 touch:h-11"
          >
            <input type="radio" name={id} className="accent-primary" checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      <FieldError id={id}>{error}</FieldError>
    </fieldset>
  )
}
