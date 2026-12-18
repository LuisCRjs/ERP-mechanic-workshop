import { CUSTOMER_IMPORT_COLUMNS, type CustomerImportResult, type ImportResult, VEHICLE_IMPORT_COLUMNS } from '@erp/shared'
import { Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { readApiError } from '@/lib/api'
import { useImportCustomers } from '@/features/customers/api'
import { useImportVehicles } from '@/features/vehicles/api'
import { useImport } from '@/features/inventory/api'
import { downloadCsv, parseCsv } from '@/features/inventory/csv'

const TEMPLATES = {
  applications: {
    title: 'Aplicaciones (a qué vehículos le queda)',
    file: 'plantilla-aplicaciones.csv',
    header: ['refaccion', 'marca', 'modelo', 'año_desde', 'año_hasta', 'nota'],
    example: ['GP-153', 'Nissan', 'Tsuru', '1992', '2017', 'Motor 1.6'],
    toRow: (c: string[]) => ({
      part: c[0] ?? '',
      make: c[1] ?? '',
      model: c[2] ?? '',
      yearFrom: c[3]?.trim() || null,
      yearTo: c[4]?.trim() || null,
      note: c[5]?.trim() || null,
    }),
  },
  equivalences: {
    title: 'Equivalencias (dos refacciones que sirven igual)',
    file: 'plantilla-equivalencias.csv',
    header: ['refaccion_a', 'refaccion_b'],
    example: ['GP-153', 'PH-2870'],
    toRow: (c: string[]) => ({ a: c[0] ?? '', b: c[1] ?? '' }),
  },
} as const

const CUSTOMER_HEADER = Object.values(CUSTOMER_IMPORT_COLUMNS)

/** Renglones del CSV como objetos encabezado → texto; null si falta la columna principal. */
function rowsByHeader(rows: string[][], required: string) {
  const [header = [], ...data] = rows
  const names = header.map((h) => h.trim())
  if (!names.includes(required)) return null
  return data.map((r) => Object.fromEntries(names.map((h, i) => [h, r[i] ?? ''])))
}

/**
 * Importar desde Excel: se descarga la plantilla, se llena en Excel, se guarda
 * como CSV y se sube. La refacción va por su código o número de parte.
 */
export function ImportSection() {
  const customers = useImportCustomers()
  const vehicles = useImportVehicles()
  return (
    <section className="grid gap-3 rounded-lg border bg-background p-4">
      <div>
        <h2 className="font-medium">Importar desde Excel</h2>
        <p className="text-sm text-muted-foreground">
          Descarga la plantilla, llénala en Excel y guárdala como “CSV”. En aplicaciones y equivalencias la refacción se indica por su código (P-000123) o número de parte.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <HeaderImportBox config={CUSTOMERS} run={customers} />
        <HeaderImportBox config={VEHICLES} run={vehicles} />
        <ImportBox kind="applications" />
        <ImportBox kind="equivalences" />
      </div>
    </section>
  )
}

function ResultList({ title, items, className }: { title: string; items: { row: number; message: string }[]; className?: string }) {
  if (!items.length) return null
  return (
    <details className={className}>
      <summary className="cursor-pointer">
        {title}: {items.length}
      </summary>
      <ul className="mt-1 max-h-40 overflow-y-auto">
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

type HeaderImport = {
  title: string
  description: string
  file: string
  columns: readonly string[]
  /** Columna sin la cual el archivo no es el esperado. */
  required: string
  example: string[]
  noun: string
}

const CUSTOMERS: HeaderImport = {
  title: 'Clientes',
  description:
    'Nombre, RFC, teléfono, correo, dirección y lista de precios. Los que ya existen (mismo RFC o nombre) se omiten, así que se puede repetir sin duplicar. Lo que no sea válido (teléfono incompleto, RFC mal escrito) se guarda en las notas del cliente.',
  file: 'plantilla-clientes.csv',
  columns: CUSTOMER_HEADER,
  required: CUSTOMER_IMPORT_COLUMNS.name,
  example: ['JUAN PÉREZ LÓPEZ', 'PELJ800101AB1', '9611234567', 'juan@correo.com', 'Pago inmediato', 'MENUDEO', 'CALLE 3 ORIENTE', '530', 'TUXTLA GUTIÉRREZ'],
  noun: 'clientes',
}

const VEHICLES: HeaderImport = {
  title: 'Vehículos',
  description:
    'Cada vehículo se liga a su cliente por nombre, así que importa primero los clientes. Marca y modelo crecen el catálogo solos. Los que ya existen (mismo VIN o placas) se omiten.',
  file: 'plantilla-vehiculos.csv',
  columns: Object.values(VEHICLE_IMPORT_COLUMNS),
  required: VEHICLE_IMPORT_COLUMNS.customer,
  example: ['JUAN PÉREZ LÓPEZ', 'ECO-12', 'ABC123D', '3N1CN7AD5KL812345', 'Nissan', 'Versa', '2019', 'Rojo', '1.6L Advance', ''],
  noun: 'vehículos',
}

/** Importación de un CSV que se lee por nombre de columna y la API limpia (clientes, vehículos). */
function HeaderImportBox({ config, run }: { config: HeaderImport; run: ReturnType<typeof useImportCustomers> }) {
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<CustomerImportResult | null>(null)

  async function onFile(file: File) {
    const data = rowsByHeader(parseCsv(await file.text()), config.required)
    if (!data) return toast.error(`Falta la columna “${config.required}”`)
    if (!data.length) return toast.error('El archivo no tiene renglones')
    try {
      const r = await run.mutateAsync(data)
      setResult(r)
      toast.success(`${r.imported} ${config.noun} importados${r.skipped.length ? `, ${r.skipped.length} ya existían` : ''}${r.errors.length ? `, ${r.errors.length} con error` : ''}`)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="grid content-start gap-2 rounded-md border p-3">
      <span className="text-sm font-medium">{config.title}</span>
      <p className="text-xs text-muted-foreground">{config.description}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => downloadCsv(config.file, [[...config.columns], config.example])}>
          <Download aria-hidden /> Plantilla
        </Button>
        <Button size="sm" disabled={run.isPending} onClick={() => input.current?.click()}>
          <Upload aria-hidden /> {run.isPending ? 'Importando…' : 'Subir CSV'}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label={`Archivo de ${config.noun}`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void onFile(f)
          }}
        />
      </div>
      {result ? (
        <div className="text-sm">
          <p>
            {result.imported} importados · {result.skipped.length} ya existían · {result.errors.length} con error
          </p>
          <ResultList title="Con error" items={result.errors} className="text-destructive" />
          <ResultList title="Avisos" items={result.warnings} className="text-muted-foreground" />
          <ResultList title="Omitidos" items={result.skipped} className="text-muted-foreground" />
        </div>
      ) : null}
    </div>
  )
}

function ImportBox({ kind }: { kind: keyof typeof TEMPLATES }) {
  const t = TEMPLATES[kind]
  const run = useImport(kind)
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  async function onFile(file: File) {
    const rows = parseCsv(await file.text())
    // Si la primera fila es el encabezado de la plantilla, se salta.
    const data = rows[0]?.[0]?.toLowerCase().startsWith('refaccion') ? rows.slice(1) : rows
    if (!data.length) return toast.error('El archivo no tiene renglones')
    try {
      const toRow: (c: string[]) => unknown = t.toRow
      const r = await run.mutateAsync(data.map((c) => toRow(c)))
      setResult(r)
      toast.success(`${r.imported} importados${r.errors.length ? `, ${r.errors.length} con error` : ''}`)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="grid content-start gap-2 rounded-md border p-3">
      <span className="text-sm font-medium">{t.title}</span>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => downloadCsv(t.file, [[...t.header], [...t.example]])}>
          <Download aria-hidden /> Plantilla
        </Button>
        <Button size="sm" disabled={run.isPending} onClick={() => input.current?.click()}>
          <Upload aria-hidden /> {run.isPending ? 'Importando…' : 'Subir CSV'}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label={`Archivo de ${t.title}`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void onFile(f)
          }}
        />
      </div>
      {result ? (
        <div className="text-sm">
          <p>
            {result.imported} importados · {result.errors.length} con error
          </p>
          {result.errors.length ? (
            <ul className="mt-1 max-h-40 overflow-y-auto text-destructive">
              {result.errors.map((e) => (
                <li key={e.row}>
                  Renglón {e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
