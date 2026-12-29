import { BRAND_PRESETS, brandColorSchema, brandPalette, type Workshop } from '@erp/shared'
import { Check } from 'lucide-react'
import { type CSSProperties, type ReactNode, useEffect, useId, useState } from 'react'
import { toast } from 'sonner'
import { errorProps, FieldError } from '@/components/field'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { readApiError } from '@/lib/api'
import { applyBrand } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useSaveAppearance } from './api'
import { SaveBar, SettingsSection } from './settings-section'

/**
 * Color de marca del taller. Mientras se elige, toda la app se ve con él (vista previa);
 * si se sale sin guardar, regresa el guardado. Claro/oscuro lo elige cada usuario en su menú.
 */
export function AppearanceCard({ workshop, logo }: { workshop: Workshop; logo?: ReactNode }) {
  const save = useSaveAppearance()
  const saved = workshop.brandColor
  const [draft, setDraft] = useState<string | null>(saved)
  const [hexText, setHexText] = useState(saved ?? '')
  const hexId = useId()
  const dirty = draft !== saved
  const { leaveDialog } = useUnsavedChanges(dirty, { includeSearch: true })

  // Vista previa en toda la app, sin recordarla; al salir, el color guardado.
  useEffect(() => {
    applyBrand(draft, { remember: false })
  }, [draft])
  useEffect(() => () => applyBrand(saved), [saved])

  function pick(color: string | null) {
    setDraft(color)
    setHexText(color ?? '')
  }

  function onHexText(text: string) {
    setHexText(text)
    const parsed = brandColorSchema.safeParse(text.startsWith('#') ? text : `#${text}`)
    if (parsed.success) setDraft(parsed.data)
  }

  async function onSave() {
    try {
      await save.mutateAsync({ brandColor: draft })
      toast.success('Color del taller guardado')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  const hexInvalid = hexText !== '' && !brandColorSchema.safeParse(hexText.startsWith('#') ? hexText : `#${hexText}`).success

  return (
    <Card className="gap-0 overflow-hidden py-0">
      {leaveDialog}
      {logo}
      <SettingsSection title="Color del taller" description="Para los botones, el menú y las cotizaciones.">
        <div className="grid gap-4">
          <div
            role="radiogroup"
            aria-label="Colores sugeridos"
            className="grid grid-cols-5 justify-items-start gap-x-1 gap-y-3 sm:flex sm:flex-wrap"
          >
            {BRAND_PRESETS.map((p) => {
              const selected = draft === p.color
              return (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => pick(p.color)}
                  className={cn(
                    'grid w-15 justify-items-center gap-1.5 rounded-md py-1 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected && 'font-medium text-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-card touch:size-11',
                      selected && 'ring-2 ring-foreground',
                    )}
                    style={{ background: p.color ?? 'linear-gradient(135deg, #171717 50%, #e5e5e5 50%)' }}
                  >
                    {selected ? (
                      <Check
                        className="size-4"
                        style={{ color: p.color ? brandPalette(p.color).light['--primary-foreground'] : '#fff' }}
                        aria-hidden
                      />
                    ) : null}
                  </span>
                  {p.label}
                </button>
              )
            })}
          </div>

          <div className="grid gap-2">
            <label htmlFor={hexId} className="text-sm font-medium">
              Otro color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Elegir color"
                value={draft ?? '#171717'}
                onChange={(e) => pick(e.target.value)}
                className="h-9 w-12 cursor-pointer rounded-md border bg-background p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring touch:h-11"
              />
              <Input
                id={hexId}
                value={hexText}
                onChange={(e) => onHexText(e.target.value.trim())}
                placeholder="#RRGGBB"
                autoComplete="off"
                spellCheck={false}
                {...errorProps(hexId, hexInvalid)}
                className="w-32 font-mono uppercase"
              />
            </div>
            <FieldError id={hexId}>{hexInvalid ? 'Usa el formato #RRGGBB, por ejemplo #2563EB.' : null}</FieldError>
          </div>
        </div>
      </SettingsSection>

      {/* A ras de la tarjeta, no otra tarjeta adentro. */}
      <section aria-label="Vista previa" className="border-t">
        <h2 className="px-4 py-3 text-sm font-medium sm:px-6">Así se va a ver</h2>
        <div className="grid grid-cols-2 border-t">
          <Preview color={draft} dark={false} />
          <Preview color={draft} dark />
        </div>
      </section>
      <SaveBar label="Guardar color" dirty={dirty} saving={save.isPending} onDiscard={() => pick(saved)} onSave={() => void onSave()} />
    </Card>
  )
}

/** Gris por defecto (los valores de `index.css`, en hex) para la vista previa sin color. */
const NEUTRAL = {
  light: { '--primary': '#171717', '--primary-foreground': '#fafafa', '--brand': '#0a0a0a', '--brand-soft': '#f5f5f5' },
  dark: { '--primary': '#e5e5e5', '--primary-foreground': '#171717', '--brand': '#fafafa', '--brand-soft': '#262626' },
}

/** Muestra de cómo se ve el color en modo claro u oscuro, sea cual sea el modo actual. */
function Preview({ color, dark }: { color: string | null; dark: boolean }) {
  const vars = color ? brandPalette(color)[dark ? 'dark' : 'light'] : NEUTRAL[dark ? 'dark' : 'light']
  const style = {
    ...vars,
    background: dark ? '#171717' : '#ffffff',
    color: dark ? '#fafafa' : '#0a0a0a',
  } as CSSProperties
  const muted = dark ? '#a1a1a1' : '#6f6f6f'
  return (
    <div style={style} className="grid content-start gap-3 p-4 text-sm sm:px-6" aria-hidden>
      <div style={{ color: muted }}>{dark ? 'Oscuro' : 'Claro'}</div>
      <div className="grid max-w-56 gap-0.5">
        <div className="rounded-md px-2 py-1" style={{ color: muted }}>
          Clientes
        </div>
        <div className="rounded-md bg-brand-soft px-2 py-1 font-medium text-brand">Órdenes</div>
      </div>
      <div className="font-mono font-medium text-brand">OS-000123</div>
      <div>
        <span className="inline-block rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground">Guardar</span>
      </div>
    </div>
  )
}
