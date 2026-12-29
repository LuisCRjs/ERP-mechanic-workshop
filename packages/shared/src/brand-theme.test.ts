import { describe, expect, it } from 'vitest'
import { BRAND_PRESETS, brandColorSchema, brandPalette, contrastRatio } from './brand-theme.ts'

const presets = BRAND_PRESETS.flatMap((p) => (p.color ? [p.color] : []))
const extremes = ['#000000', '#ffffff', '#ffff00', '#00ff00', '#0000ff', '#1e293b', '#fde68a']

describe('brandColorSchema', () => {
  it('acepta #rrggbb y lo pasa a minúsculas', () => {
    expect(brandColorSchema.parse(' #2563EB ')).toBe('#2563eb')
  })

  it.each(['2563eb', '#256', '#2563ebff', 'azul', 'rgb(0,0,0)'])('rechaza %s', (v) => {
    expect(brandColorSchema.safeParse(v).success).toBe(false)
  })
})

describe('brandPalette', () => {
  it('usa el color tal cual como botón en modo claro', () => {
    expect(brandPalette('#2563EB').light['--primary']).toBe('#2563eb')
  })

  it('pone texto blanco sobre un azul y oscuro sobre un amarillo', () => {
    expect(brandPalette('#2563eb').light['--primary-foreground']).toBe('#ffffff')
    expect(brandPalette('#facc15').light['--primary-foreground']).toBe('#0a0a0a')
  })

  it.each([...presets, ...extremes])('%s se lee en claro y en oscuro', (color) => {
    const { light, dark } = brandPalette(color)
    expect(contrastRatio(light['--primary'], light['--primary-foreground'])).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(dark['--primary'], dark['--primary-foreground'])).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(light['--brand'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(dark['--brand'], '#171717')).toBeGreaterThanOrEqual(4.5)
    // El texto de marca también se lee sobre su propio fondo suave.
    expect(contrastRatio(light['--brand'], light['--brand-soft'])).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(dark['--brand'], dark['--brand-soft'])).toBeGreaterThanOrEqual(4.5)
    // El contorno del teclado se distingue de cualquier fondo: normal, gris y suave.
    for (const bg of ['#ffffff', '#f5f5f5', light['--brand-soft']]) expect(contrastRatio(light['--ring'], bg)).toBeGreaterThanOrEqual(3)
    for (const bg of ['#0a0a0a', '#171717', '#262626', dark['--brand-soft']]) expect(contrastRatio(dark['--ring'], bg)).toBeGreaterThanOrEqual(3)
  })

  it('aclara en modo oscuro un color casi negro', () => {
    const { dark } = brandPalette('#0f172a')
    expect(dark['--primary']).not.toBe('#0f172a')
    expect(contrastRatio(dark['--primary'], '#171717')).toBeGreaterThanOrEqual(3)
  })

  it('oscurece el texto de marca de un amarillo para leerse sobre blanco', () => {
    const { light } = brandPalette('#facc15')
    expect(light['--brand']).not.toBe('#facc15')
  })
})
