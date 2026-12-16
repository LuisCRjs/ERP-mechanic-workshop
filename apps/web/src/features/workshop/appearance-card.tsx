import { BRAND_PRESETS, brandColorSchema, brandPalette, type Workshop } from '@erp/shared'
import { Check } from 'lucide-react'
import { type CSSProperties, useEffect, useId, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { readApiError } from '@/lib/api'
import { applyBrand } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useSaveAppearance } from './api'

/**
 * Color de marca del taller. Mientras se elige, toda la app se ve con él (vista previa);
 * si se sale sin guardar, regresa el guardado. Claro/oscuro lo elige cada usuario en su menú.
 */
export function AppearanceCard({ workshop }: { workshop: Workshop }) {
  const save = useSaveAppearance()
  const saved = workshop.brandColor
  const [draft, setDraft] = useState<string | null>(saved)
  const [hexText, setHexText] = useState(saved ?? '')
  const hexId = useId()
  const dirty = draft !== saved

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
    <Card>
      <CardHeader>
        <CardTitle>Color del taller</CardTitle>
        <CardDescription>
          Se usa en botones, el menú y la cotización. Al elegirlo ves la app con ese color; guárdalo para que lo vean todos.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-start gap-x-10 gap-y-6">
        <div className="grid content-start gap-4">
          <div role="radiogroup" aria-label="Colores sugeridos" className="flex flex-wrap gap-2">
            {BRAND_PRESETS.map((p) => {
              const selected = draft === p.color
              return (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={p.label}
                  title={p.label}
                  onClick={() => pick(p.color)}
                  className={cn(
                    'flex size-9 items-center justify-center rounded-full border-2 border-transparent ring-offset-2 ring-offset-background transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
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
                </button>
              )
            })}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor={hexId} className="text-sm font-medium">
              Otro color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Elegir color"
                value={draft ?? '#171717'}
                onChange={(e) => pick(e.target.value)}
                className="h-9 w-12 cursor-pointer rounded-md border bg-background p-1"
              />
              <Input
                id={hexId}
                value={hexText}
                onChange={(e) => onHexText(e.target.value.trim())}
                placeholder="#RRGGBB"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={hexInvalid}
                className="w-32 font-mono uppercase"
              />
            </div>
            {hexInvalid ? <p className="text-sm text-destructive">Usa el formato #RRGGBB, por ejemplo #2563EB.</p> : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!dirty || save.isPending} onClick={onSave}>
              {save.isPending ? 'Guardando…' : 'Guardar color'}
            </Button>
            {dirty ? (
              <Button type="button" variant="ghost" onClick={() => pick(saved)}>
                Descartar
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Vista previa</span>
          <div className="flex flex-wrap gap-3">
            <Preview color={draft} dark={false} />
            <Preview color={draft} dark />
          </div>
        </div>
      </CardContent>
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
    borderColor: dark ? '#2e2e2e' : '#e5e5e5',
  } as CSSProperties
  const muted = dark ? '#a1a1a1' : '#737373'
  return (
    <div style={style} className="grid w-56 gap-3 rounded-lg border p-3 text-sm" aria-hidden>
      <div className="text-xs" style={{ color: muted }}>
        {dark ? 'Modo oscuro' : 'Modo claro'}
      </div>
      <div className="grid gap-0.5">
        <div className="rounded-md px-2 py-1" style={{ color: muted }}>
          Clientes
        </div>
        <div className="rounded-md bg-brand-soft px-2 py-1 font-medium text-brand">Órdenes</div>
      </div>
      <div>
        Orden <span className="font-mono font-medium text-brand">OS-000123</span>
      </div>
      <div className="flex justify-end">
        <span className="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground">Guardar</span>
      </div>
    </div>
  )
}
