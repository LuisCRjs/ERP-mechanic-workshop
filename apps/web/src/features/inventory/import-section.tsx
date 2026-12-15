import type { ImportResult } from '@erp/shared'
import { Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { readApiError } from '@/lib/api'
import { useImport } from './api'
import { downloadCsv, parseCsv } from './csv'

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

/**
 * Importar desde Excel: se descarga la plantilla, se llena en Excel, se guarda
 * como CSV y se sube. La refacción va por su código o número de parte.
 */
export function ImportSection() {
  return (
    <section className="grid gap-3 rounded-lg border bg-background p-4 md:col-span-2">
      <div>
        <h2 className="font-medium">Importar desde Excel</h2>
        <p className="text-sm text-muted-foreground">
          Descarga la plantilla, llénala en Excel y guárdala como “CSV”. La refacción se indica por su código (P-000123) o número de parte.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ImportBox kind="applications" />
        <ImportBox kind="equivalences" />
      </div>
    </section>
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
