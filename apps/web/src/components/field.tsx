import { CircleAlert } from 'lucide-react'
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'

const OPTIONAL = ' (opcional)'

/** Id del mensaje de error de un campo; el campo lo nombra en `aria-describedby`. */
export const errorId = (id: string) => `${id}-error`

/** Atributos del control de un campo con error: así el lector de pantalla lee el error junto con el campo. */
export const errorProps = (id: string, error?: unknown) => ({
  'aria-invalid': !!error,
  'aria-describedby': error ? errorId(id) : undefined,
})

/** Mensaje de error debajo de su campo. */
export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null
  return (
    <p id={errorId(id)} className="flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

/** Un control (o un componente que lo dibuja), no una caja con varias cosas. */
const isControl = (node: ReactNode): node is ReactElement<object> =>
  isValidElement(node) && (typeof node.type !== 'string' || ['input', 'select', 'textarea'].includes(node.type))

/** El texto de una etiqueta; "(opcional)" va más tenue. */
export function LabelText({ children: label }: { children: string }) {
  if (!label.endsWith(OPTIONAL)) return label
  return (
    <>
      <span>{label.slice(0, -OPTIONAL.length)}</span>{' '}
      <span className="font-normal text-muted-foreground">(opcional)</span>
    </>
  )
}

/** Etiqueta + control + mensaje de error, para formularios con React Hook Form. */
export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 content-start gap-2">
      <Label htmlFor={id} className="justify-between">
        <LabelText>{label}</LabelText>
      </Label>
      {error && isControl(children) ? cloneElement(children, errorProps(id, error)) : children}
      <FieldError id={id}>{error}</FieldError>
    </div>
  )
}
