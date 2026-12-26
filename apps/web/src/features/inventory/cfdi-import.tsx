import {
  canPaySuppliers,
  type CfdiMatch,
  type CreatePartFormValues,
  formatCost,
  formatQuantity,
  type Part,
  PART_UNIT_LABELS,
  type PartProposal,
  type PartRequest,
  type PartSummary,
} from '@erp/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { AlertTriangle, FileUp, Plus, Receipt, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCurrentUser } from '@/features/auth/session'
import { resolveVehicleModel } from '@/features/vehicles/api'
import { expectedText } from './expected-parts'
import { readApiError } from '@/lib/api'
import { brandsQueryOptions, categoriesQueryOptions, matchCfdi, readInvoicePdf, useAddApplication, useSaveBrand, useSaveCategory } from './api'
import { type CfdiInvoice, type CfdiLine, parseCfdi } from './cfdi'
import { PartForm } from './part-form'
import { PartPicker } from './part-picker'

const NOT_A_PURCHASE: Partial<Record<CfdiInvoice['type'], string>> = {
  P: 'es un complemento de pago, no una compra',
  T: 'es un traslado, no una compra',
  N: 'es un recibo de nómina, no una compra',
}

const isPdfFile = (file: File) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

/**
 * De los archivos elegidos, cuál leer. Las facturas suelen llegar en XML y PDF:
 * si viene el XML se usa ese (exacto y sin gastar IA); el PDF solo si no hay XML.
 */
export function pickInvoiceFile(files: File[]): { file: File } | { error: string } {
  const xmls = files.filter((f) => !isPdfFile(f))
  const pdfs = files.filter(isPdfFile)
  if (xmls.length > 1 || (xmls.length === 0 && pdfs.length > 1)) return { error: 'Carga una factura a la vez (su XML, su PDF o los dos).' }
  const file = xmls[0] ?? pdfs[0]
  return file ? { file } : { error: 'Elige el XML o el PDF de la factura.' }
}

/**
 * Botón para cargar un comprobante (XML, PDF o los dos): el XML se lee aquí
 * mismo; el PDF lo lee la IA en el servidor. Qué hacer con lo leído lo decide `onRead`.
 */
export function InvoiceFileButton({ label, onRead }: { label: string; onRead: (invoice: CfdiInvoice) => Promise<void> | void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function load(files: File[]) {
    const picked = pickInvoiceFile(files)
    if ('error' in picked) {
      toast.warning(picked.error)
      if (input.current) input.current.value = ''
      return
    }
    const { file } = picked
    const isPdf = isPdfFile(file)
    setBusy(isPdf ? 'La IA está leyendo el PDF…' : 'Leyendo…')
    try {
      await onRead(isPdf ? await readInvoicePdf(file) : parseCfdi(await file.text()))
    } catch (err) {
      toast.error(err instanceof Error && !('isAxiosError' in err) ? err.message : readApiError(err).message)
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xml,.pdf,text/xml,application/xml,application/pdf"
        className="hidden"
        multiple
        aria-label={`${label}: XML, PDF o los dos`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length > 0) void load(files)
        }}
      />
      <Button type="button" variant="outline" disabled={busy !== null} onClick={() => input.current?.click()}>
        <FileUp aria-hidden /> {busy ?? `${label} (XML y/o PDF)`}
      </Button>
    </>
  )
}

/**
 * Carga la factura de una compra y reconoce proveedor y refacciones. Si es una
 * nota de crédito, ofrece registrarla en Notas de crédito (con lo ya leído).
 */
export function CfdiButton({ onLoaded }: { onLoaded: (invoice: CfdiInvoice, match: CfdiMatch) => void }) {
  const navigate = useNavigate()
  const me = useCurrentUser()
  return (
    <InvoiceFileButton
      label="Cargar factura"
      onRead={async (invoice) => {
        const who = invoice.issuer.name ?? invoice.issuer.rfc
        if (invoice.type === 'E') {
          if (!canPaySuppliers(me.role)) {
            toast.warning(`Este documento de ${who} es una nota de crédito: la registra el Administrador o Caja en Notas de crédito.`)
            return
          }
          toast.info(`Este documento de ${who} es una nota de crédito (devolución o descuento), no una compra.`, {
            action: {
              label: 'Registrar nota de crédito',
              onClick: () => void navigate({ to: '/credit-notes/new', state: { creditNoteFromInvoice: invoice } }),
            },
            duration: 15_000,
          })
          return
        }
        const why = NOT_A_PURCHASE[invoice.type]
        if (why) {
          toast.warning(`Este documento de ${who} ${why}.`)
          return
        }
        const match = await matchCfdi({ issuerRfc: invoice.issuer.rfc, uuid: invoice.uuid, codes: invoice.lines.map((l) => l.code) })
        onLoaded(invoice, match)
      }}
    />
  )
}

export type PendingConcept = { line: CfdiLine; proposal: PartProposal | null }

/** Estado de las propuestas de la IA para los conceptos pendientes. */
export type ProposalsState = 'loading' | 'ready' | 'unavailable'

const applicationText = (a: PartProposal['applications'][number]) =>
  [a.make, a.model, a.engine, a.yearFrom || a.yearTo ? `${a.yearFrom ?? ''}–${a.yearTo ?? ''}` : null].filter(Boolean).join(' ')

/**
 * Conceptos de la factura que no se reconocieron. La IA propone qué es cada
 * uno (refacción nueva, una que ya existe o un gasto) y el usuario confirma.
 * Al guardar la entrada, la clave del proveedor queda recordada para la próxima factura.
 */
export function PendingConcepts({
  items,
  proposals,
  onLink,
  onSkip,
  onExpense,
  expected = [],
  onExpected,
}: {
  items: PendingConcept[]
  proposals: ProposalsState
  onLink: (index: number, part: PartSummary | Part) => void
  /** No va al almacén ni es gasto (se descarta de la entrada). */
  onSkip: (index: number) => void
  /** Es gasto: se registrará en Gastos al guardar la entrada. */
  onExpense: (index: number) => void
  /** Piezas pedidas a este proveedor para una orden: probablemente el concepto es una de ellas. */
  expected?: PartRequest[]
  onExpected?: (index: number, request: PartRequest) => void
}) {
  const [creating, setCreating] = useState<{ index: number; defaults: Partial<CreatePartFormValues> } | null>(null)
  const [preparing, setPreparing] = useState<number | null>(null)
  const queryClient = useQueryClient()
  const saveBrand = useSaveBrand()
  const saveCategory = useSaveCategory()
  const addApplication = useAddApplication()
  if (items.length === 0) return null

  /** Busca por nombre en el catálogo o lo da de alta (otra persona pudo darlo de alta mientras). */
  async function ensure(kind: 'brand' | 'category', name: string | null, id: string | null) {
    if (!name || id) return id
    const rows: { id: string; name: string }[] =
      kind === 'brand' ? await queryClient.fetchQuery(brandsQueryOptions) : await queryClient.fetchQuery(categoriesQueryOptions)
    const existing = rows.find((x) => x.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing.id
    const created =
      kind === 'brand'
        ? await saveBrand.mutateAsync({ data: { name, priority: 0 } })
        : await saveCategory.mutateAsync({ data: { name, satProductKey: null } })
    return created.id
  }

  async function createFromProposal(index: number) {
    const { line, proposal } = items[index]!
    const blank: Partial<CreatePartFormValues> = { name: line.description, lastCost: line.unitCost }
    if (!proposal) {
      setCreating({ index, defaults: blank })
      return
    }
    setPreparing(index)
    try {
      const [brandId, categoryId] = await Promise.all([
        ensure('brand', proposal.brandName, proposal.brandId),
        ensure('category', proposal.categoryName, proposal.categoryId),
      ])
      // Las listas del formulario ya deben traer la marca y la categoría recién dadas de alta.
      await Promise.all([
        queryClient.fetchQuery({ ...brandsQueryOptions, staleTime: 0 }),
        queryClient.fetchQuery({ ...categoriesQueryOptions, staleTime: 0 }),
      ])
      setCreating({
        index,
        defaults: {
          ...blank,
          name: proposal.name,
          brandId,
          categoryId,
          partNumber: proposal.partNumber ?? '',
          unit: proposal.unit,
          satProductKey: line.satProductKey ?? '',
          satUnitKey: line.satUnitKey ?? '',
        },
      })
    } catch (err) {
      toast.error(readApiError(err).message)
    } finally {
      setPreparing(null)
    }
  }

  /** Después del alta: liga los vehículos que propuso la IA (los modelos nuevos se dan de alta). */
  async function addApplications(part: Part, proposal: PartProposal | null) {
    let failed = 0
    for (const a of proposal?.applications ?? []) {
      try {
        const model = await resolveVehicleModel(a.make, a.model)
        await addApplication.mutateAsync({
          partId: part.id,
          data: { modelId: model.id, yearFrom: a.yearFrom, yearTo: a.yearTo, note: a.engine ? `Motor ${a.engine}` : null },
        })
      } catch {
        failed++
      }
    }
    if (failed) toast.warning(`No se pudieron ligar ${failed} vehículo(s); agrégalos en la refacción`)
  }

  return (
    <section className="grid gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4" aria-label="Conceptos por ligar">
      <div>
        <h2 className="font-medium">Conceptos por ligar ({items.length})</h2>
        <p className="text-sm text-muted-foreground">
          No se reconocieron en el catálogo. {proposals === 'ready' ? 'La IA propone qué es cada uno: revisa y confirma.' : null}
          {proposals === 'loading' ? 'La IA está revisando qué es cada uno…' : null}
          {proposals === 'unavailable' ? 'Elige la refacción de cada uno o dala de alta.' : null} La próxima factura de este
          proveedor ya los reconocerá.
        </p>
      </div>
      {items.map(({ line: l, proposal: p }, i) => (
        <div key={`${i}-${l.code}-${l.description}`} className="grid gap-3 rounded-md border bg-background p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <span className="font-medium">{l.description}</span>
              {l.code ? <span className="ml-2 font-mono text-xs text-muted-foreground">{l.code}</span> : null}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {formatQuantity(l.quantity)} × {formatCost(l.unitCost)}
            </span>
          </div>

          {p ? <ProposalCard proposal={p} /> : null}

          {p?.kind === 'expense' ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => onExpense(i)}>
                <Receipt aria-hidden /> Pasar a gasto
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={preparing === i} onClick={() => void createFromProposal(i)}>
                <Plus aria-hidden /> Sí es refacción: dar de alta
              </Button>
            </div>
          ) : (
            <>
              {p?.existingPart ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-brand-soft px-3 py-2">
                  <span>
                    Parece ser <span className="font-mono text-xs">{p.existingPart.code}</span> {p.existingPart.name}{' '}
                    <span className="text-muted-foreground">{[p.existingPart.brand?.name, p.existingPart.partNumber].filter(Boolean).join(' ')}</span>
                  </span>
                  <Button type="button" size="sm" onClick={() => onLink(i, p.existingPart!)}>
                    Es esta
                  </Button>
                </div>
              ) : null}
              {onExpected && expected.length ? (
                <div className="grid gap-2">
                  <p className="text-muted-foreground">¿Es una de las piezas que pediste?</p>
                  <div className="flex flex-wrap gap-2">
                    {expected.map((r) => (
                      <Button key={r.id} type="button" variant="outline" size="sm" onClick={() => onExpected(i, r)}>
                        {expectedText(r)}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
              <PartPicker
                id={`pending-${i}`}
                onPick={(part) => onLink(i, part)}
                footer={() => (
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => void createFromProposal(i)}>
                    <Plus className="size-4" aria-hidden /> Nueva refacción “{p?.name ?? l.description}”
                  </button>
                )}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={p && !p.existingPart ? 'default' : 'outline'}
                  size="sm"
                  disabled={preparing === i}
                  onClick={() => void createFromProposal(i)}
                >
                  {p ? <Sparkles aria-hidden /> : <Plus aria-hidden />} {preparing === i ? 'Preparando…' : p ? 'Dar de alta así' : 'Nueva refacción'}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => onExpense(i)}>
                  Es un gasto
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => onSkip(i)}>
                  No va a inventario
                </Button>
              </div>
            </>
          )}
        </div>
      ))}
      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Nueva refacción</DialogTitle>
            <DialogDescription>
              {items[creating?.index ?? -1]?.proposal
                ? 'Datos propuestos por la IA a partir de la factura: revísalos antes de guardar.'
                : 'Alta rápida desde la factura; los demás datos se completan después en Refacciones.'}
            </DialogDescription>
          </DialogHeader>
          {creating !== null ? (
            <PartForm
              compact={!items[creating.index]?.proposal}
              defaults={creating.defaults}
              onSaved={(part) => {
                const { index } = creating
                setCreating(null)
                void addApplications(part, items[index]?.proposal ?? null).finally(() => onLink(index, part))
              }}
              onCancel={() => setCreating(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}

/** Lo que propone la IA para un concepto, en una línea fácil de revisar. */
function ProposalCard({ proposal: p }: { proposal: PartProposal }) {
  return (
    <div className="grid gap-1.5 rounded-md border border-dashed px-3 py-2" aria-label="Propuesta de la IA">
      <div className="flex flex-wrap items-center gap-2">
        {p.kind === 'expense' ? (
          <Badge variant="secondary">
            <Receipt aria-hidden /> Gasto: no entra al almacén
          </Badge>
        ) : (
          <Badge variant="outline">
            <Sparkles aria-hidden /> Propuesta
          </Badge>
        )}
        {p.confidence === 'low' ? <Badge variant="outline">Con duda</Badge> : null}
        <span className="font-medium">{p.name}</span>
        {p.kind === 'part' ? (
          <span className="text-muted-foreground">
            {[
              p.brandName ? `${p.brandName}${p.brandId ? '' : ' (marca nueva)'}` : null,
              p.partNumber,
              p.categoryName ? `${p.categoryName}${p.categoryId ? '' : ' (categoría nueva)'}` : null,
              PART_UNIT_LABELS[p.unit],
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ) : null}
      </div>
      {p.applications.length ? (
        <p className="text-muted-foreground">
          Le queda a: <span className="text-foreground">{p.applications.map(applicationText).join(', ')}</span>
        </p>
      ) : null}
      {p.warnings.map((w) => (
        <p key={w} className="flex items-start gap-1.5">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden /> {w}
        </p>
      ))}
    </div>
  )
}
