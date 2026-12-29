import {
  CUSTOMER_IMPORT_COLUMNS,
  type CustomerImportResult,
  type ImportResult,
  VEHICLE_IMPORT_COLUMNS,
} from '@erp/shared'
import { Check, Download, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useImportCustomers } from '@/features/customers/api'
import { useImport } from '@/features/inventory/api'
import { downloadCsv, parseCsv } from '@/features/inventory/csv'
import { useImportVehicles } from '@/features/vehicles/api'
import { readApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Qué se puede subir: su plantilla y cómo se leen sus renglones. */
type Import<Row> = {
  title: string
  description: string
  file: string
  header: readonly string[]
  example: readonly string[]
  /** "cliente agregado" / "clientes agregados" */
  added: { one: string; many: string }
  /** Lanza un `Error` con el motivo si el archivo no es el esperado. */
  toRows: (csv: string[][]) => Row[]
}

/** Renglones del CSV como objetos encabezado → texto; falla si no trae la columna principal. */
const byHeader =
  (required: string) =>
  ([header = [], ...data]: string[][]) => {
    const names = header.map((h) => h.trim())
    if (!names.includes(required)) throw new Error(`Falta la columna “${required}”`)
    return data.map((r) => Object.fromEntries(names.map((h, i) => [h, r[i] ?? ''])))
  }

/** Renglones por posición; si el primero es el encabezado de la plantilla, se salta. */
const byPosition =
  <Row,>(toRow: (cells: string[]) => Row) =>
  (csv: string[][]) =>
    (csv[0]?.[0]?.toLowerCase().startsWith('refaccion') ? csv.slice(1) : csv).map(toRow)

const CUSTOMERS: Import<Record<string, string>> = {
  title: 'Clientes',
  description: 'Los que ya tienes no se repiten.',
  file: 'plantilla-clientes.csv',
  header: Object.values(CUSTOMER_IMPORT_COLUMNS),
  example: ['JUAN PÉREZ LÓPEZ', 'PELJ800101AB1', '9611234567', 'juan@correo.com', 'Pago inmediato', 'MENUDEO', 'CALLE 3 ORIENTE', '530', 'TUXTLA GUTIÉRREZ'],
  added: { one: 'cliente agregado', many: 'clientes agregados' },
  toRows: byHeader(CUSTOMER_IMPORT_COLUMNS.name),
}

const VEHICLES: Import<Record<string, string>> = {
  title: 'Vehículos',
  description: 'Sube primero los clientes. Los que ya tienes no se repiten.',
  file: 'plantilla-vehiculos.csv',
  header: Object.values(VEHICLE_IMPORT_COLUMNS),
  example: ['JUAN PÉREZ LÓPEZ', 'ECO-12', 'ABC123D', '3N1CN7AD5KL812345', 'Nissan', 'Versa', '2019', 'Rojo', '1.6L Advance', ''],
  added: { one: 'vehículo agregado', many: 'vehículos agregados' },
  toRows: byHeader(VEHICLE_IMPORT_COLUMNS.customer),
}

const APPLICATIONS: Import<unknown> = {
  title: 'A qué vehículos les queda cada refacción',
  description: 'Refacción, marca, modelo y años.',
  file: 'plantilla-aplicaciones.csv',
  header: ['refaccion', 'marca', 'modelo', 'año_desde', 'año_hasta', 'nota'],
  example: ['GP-153', 'Nissan', 'Tsuru', '1992', '2017', 'Motor 1.6'],
  added: { one: 'renglón agregado', many: 'renglones agregados' },
  toRows: byPosition((c) => ({
    part: c[0] ?? '',
    make: c[1] ?? '',
    model: c[2] ?? '',
    yearFrom: c[3]?.trim() || null,
    yearTo: c[4]?.trim() || null,
    note: c[5]?.trim() || null,
  })),
}

const EQUIVALENCES: Import<unknown> = {
  title: 'Refacciones equivalentes',
  description: 'Dos refacciones que sirven igual.',
  file: 'plantilla-equivalencias.csv',
  header: ['refaccion_a', 'refaccion_b'],
  example: ['GP-153', 'PH-2870'],
  added: { one: 'renglón agregado', many: 'renglones agregados' },
  toRows: byPosition((c) => ({ a: c[0] ?? '', b: c[1] ?? '' })),
}

/**
 * Importar desde Excel: se descarga la plantilla, se llena en Excel, se guarda
 * como CSV y se sube. La refacción va por su código o número de parte.
 */
export function ImportSection() {
  const customers = useImportCustomers()
  const vehicles = useImportVehicles()
  const applications = useImport('applications')
  const equivalences = useImport('equivalences')
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Descarga la plantilla, llénala en Excel, guárdala como “CSV” y súbela aquí.
      </p>
      <Card className="gap-0 divide-y py-0">
        <ImportRow config={CUSTOMERS} pending={customers.isPending} run={customers.mutateAsync} />
        <ImportRow config={VEHICLES} pending={vehicles.isPending} run={vehicles.mutateAsync} />
        <ImportRow config={APPLICATIONS} pending={applications.isPending} run={applications.mutateAsync} />
        <ImportRow config={EQUIVALENCES} pending={equivalences.isPending} run={equivalences.mutateAsync} />
      </Card>
    </div>
  )
}

function ImportRow<Row>({
  config,
  pending,
  run,
}: {
  config: Import<Row>
  pending: boolean
  run: (rows: Row[]) => Promise<ImportResult | CustomerImportResult>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<ImportResult | CustomerImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onFile(file: File) {
    setResult(null)
    setError(null)
    let rows: Row[]
    try {
      rows = config.toRows(parseCsv(await file.text()))
      if (!rows.length) throw new Error('El archivo no tiene renglones')
    } catch (err) {
      return setError((err as Error).message)
    }
    try {
      const done = await run(rows)
      setResult(done)
      if (done.imported) toast.success(addedText(config, done.imported))
    } catch (err) {
      setError(readApiError(err).message)
    }
  }

  return (
    <section
      aria-label={config.title}
      className="grid items-center gap-x-6 gap-y-3 px-4 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6"
    >
      <div>
        <h2 className="font-semibold">{config.title}</h2>
        <p className="text-sm text-muted-foreground">{config.description}</p>
      </div>
      <div className="flex gap-2 max-sm:grid max-sm:grid-cols-2">
        <Button type="button" variant="ghost" onClick={() => downloadCsv(config.file, [[...config.header], [...config.example]])}>
          <Download aria-hidden /> Plantilla
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
          <Upload aria-hidden /> {pending ? 'Subiendo…' : 'Subir archivo'}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label={`Archivo: ${config.title}`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void onFile(f)
          }}
        />
      </div>
      <div role="status" className="grid gap-1 text-sm empty:hidden sm:col-span-2">
        {error ? (
          <p className="flex items-start gap-2 text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
          </p>
        ) : null}
        {result ? <ImportSummary config={config} result={result} /> : null}
      </div>
    </section>
  )
}

const addedText = (config: Pick<Import<never>, 'added'>, n: number) => `${n} ${n === 1 ? config.added.one : config.added.many}`

function ImportSummary({ config, result }: { config: Pick<Import<never>, 'added'>; result: ImportResult | CustomerImportResult }) {
  const skipped = 'skipped' in result ? result.skipped : []
  const warnings = 'warnings' in result ? result.warnings : []
  return (
    <>
      <p className={cn('flex items-start gap-2 font-medium', result.imported > 0 && 'text-success')}>
        {result.imported > 0 ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}
        <span>
          {addedText(config, result.imported)}.{skipped.length ? ` ${skipped.length} ya ${skipped.length === 1 ? 'estaba' : 'estaban'}.` : ''}
        </span>
      </p>
      <RowList title={result.errors.length === 1 ? '1 renglón con error' : `${result.errors.length} renglones con error`} items={result.errors} className="text-destructive" />
      <RowList title={warnings.length === 1 ? '1 aviso' : `${warnings.length} avisos`} items={warnings} />
      <RowList title="Los que ya estaban" items={skipped} />
    </>
  )
}

function RowList({ title, items, className }: { title: string; items: { row: number; message: string }[]; className?: string }) {
  if (!items.length) return null
  return (
    <details>
      <summary
        className={cn(
          'w-fit cursor-pointer rounded-sm py-1 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring touch:py-3',
          className,
        )}
      >
        {title}
      </summary>
      <ul className="max-h-40 overflow-y-auto text-muted-foreground">
        {items.map((e, i) => (
          <li key={i}>
            {e.row ? `Renglón ${e.row}: ` : ''}
            {e.message}
          </li>
        ))}
      </ul>
    </details>
  )
}
