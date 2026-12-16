import { type CfdiMatch, formatCost, formatQuantity, type Part, type PartSummary } from '@erp/shared'
import { FileUp, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { readApiError } from '@/lib/api'
import { matchCfdi } from './api'
import { type CfdiInvoice, type CfdiLine, parseCfdi } from './cfdi'
import { PartForm } from './part-form'
import { PartPicker } from './part-picker'

/** Botón para elegir el XML de la factura: lo lee y le pide al servidor reconocer proveedor y refacciones. */
export function CfdiButton({ onLoaded }: { onLoaded: (invoice: CfdiInvoice, match: CfdiMatch) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function load(file: File) {
    setBusy(true)
    try {
      const invoice = parseCfdi(await file.text())
      const match = await matchCfdi({ issuerRfc: invoice.issuer.rfc, uuid: invoice.uuid, codes: invoice.lines.map((l) => l.code) })
      onLoaded(invoice, match)
    } catch (err) {
      toast.error(err instanceof Error && !('isAxiosError' in err) ? err.message : readApiError(err).message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xml,text/xml,application/xml"
        className="hidden"
        aria-label="XML de la factura"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void load(file)
        }}
      />
      <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        <FileUp aria-hidden /> {busy ? 'Leyendo…' : 'Cargar XML de la factura'}
      </Button>
    </>
  )
}

/**
 * Conceptos del XML que no se reconocieron: se ligan a una refacción del
 * catálogo (o se da de alta). Al guardar la entrada, la clave del proveedor
 * queda recordada para la próxima factura.
 */
export function PendingConcepts({
  lines,
  onLink,
  onSkip,
}: {
  lines: CfdiLine[]
  onLink: (index: number, part: PartSummary | Part) => void
  onSkip: (index: number) => void
}) {
  const [creating, setCreating] = useState<number | null>(null)
  if (lines.length === 0) return null
  return (
    <section className="grid gap-3 rounded-lg border border-amber-300 bg-amber-50/60 p-4 dark:bg-amber-950/20" aria-label="Conceptos por ligar">
      <div>
        <h2 className="font-medium">Conceptos por ligar ({lines.length})</h2>
        <p className="text-sm text-muted-foreground">
          No se reconocieron en el catálogo. Elige la refacción de cada uno o dala de alta; la próxima factura de este proveedor ya los reconocerá.
        </p>
      </div>
      {lines.map((l, i) => (
        <div key={`${i}-${l.code}-${l.description}`} className="grid gap-2 rounded-md border bg-background p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <span className="font-medium">{l.description}</span>
              {l.code ? <span className="ml-2 font-mono text-xs text-muted-foreground">{l.code}</span> : null}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {formatQuantity(l.quantity)} × {formatCost(l.unitCost)}
            </span>
          </div>
          <PartPicker
            id={`pending-${i}`}
            onPick={(p) => onLink(i, p)}
            footer={() => (
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => setCreating(i)}>
                <Plus className="size-4" aria-hidden /> Nueva refacción “{l.description}”
              </button>
            )}
          />
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreating(i)}>
              <Plus aria-hidden /> Nueva refacción
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onSkip(i)}>
              No va a inventario
            </Button>
          </div>
        </div>
      ))}
      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Nueva refacción</DialogTitle>
            <DialogDescription>Alta rápida desde la factura; los demás datos se completan después en Refacciones.</DialogDescription>
          </DialogHeader>
          {creating !== null ? (
            <PartForm
              compact
              defaultName={lines[creating]?.description}
              onSaved={(p) => {
                onLink(creating, p)
                setCreating(null)
              }}
              onCancel={() => setCreating(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
