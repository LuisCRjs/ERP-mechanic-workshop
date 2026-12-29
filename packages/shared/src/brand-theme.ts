import { z } from 'zod'

/**
 * Color de marca del taller: la app y la cotización se pintan con él.
 * Se guarda como `#rrggbb`; null = el gris por defecto.
 *
 * De un solo color se derivan los tonos que la pantalla necesita (botón, texto sobre fondo,
 * fondo suave) para modo claro y oscuro, siempre con contraste suficiente para leerse,
 * aunque el taller elija un amarillo muy claro o un azul casi negro.
 */

export const brandColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido; usa el formato #RRGGBB')
  .transform((v) => v.toLowerCase())

export const workshopAppearanceSchema = z.object({
  brandColor: brandColorSchema.nullable(),
})
export type WorkshopAppearanceInput = z.output<typeof workshopAppearanceSchema>

/** Colores sugeridos en la pantalla Taller; `null` es el gris por defecto. */
export const BRAND_PRESETS: readonly { color: string | null; label: string }[] = [
  { color: null, label: 'Gris' },
  { color: '#2563eb', label: 'Azul' },
  { color: '#0284c7', label: 'Celeste' },
  { color: '#0d9488', label: 'Turquesa' },
  { color: '#16a34a', label: 'Verde' },
  { color: '#ca8a04', label: 'Amarillo' },
  { color: '#ea580c', label: 'Naranja' },
  { color: '#dc2626', label: 'Rojo' },
  { color: '#db2777', label: 'Rosa' },
  { color: '#7c3aed', label: 'Morado' },
]

// ---- Conversión sRGB ⇄ OKLCH (https://bottosson.github.io/posts/oklab/) ----

type Rgb = [number, number, number]
type Oklch = { l: number; c: number; h: number }

const hexToRgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as Rgb
}

const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

function toOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { l: L, c: Math.hypot(A, B), h: (Math.atan2(B, A) * 180) / Math.PI }
}

/** Lineal, sin recortar: puede quedar fuera de [0, 1] si el color no cabe en sRGB. */
function oklchToLinear({ l: L, c, h }: Oklch): Rgb {
  const A = c * Math.cos((h * Math.PI) / 180)
  const B = c * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)

/** A hex; si no cabe en sRGB baja la saturación (conserva luminosidad y tono). */
function fromOklch(color: Oklch): string {
  let { c } = color
  if (!inGamut(oklchToLinear(color))) {
    let lo = 0
    let hi = c
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(oklchToLinear({ ...color, c: mid }))) lo = mid
      else hi = mid
    }
    c = lo
  }
  return rgbToHex(oklchToLinear({ ...color, c }).map(fromLinear) as Rgb)
}

// ---- Contraste (WCAG 2) ----

const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Fondo de las tarjetas en modo oscuro (`index.css`), contra el que se mide el botón. */
const DARK_BG = '#171717'
const WHITE = '#ffffff'
const INK = '#0a0a0a'

/** Texto blanco o casi negro, el que más se lea sobre `hex`. */
const textOn = (hex: string) => (contrastRatio(hex, WHITE) >= contrastRatio(hex, INK) ? WHITE : INK)

/** Aclara u oscurece `hex` (sin cambiar el tono) hasta tener `min` de contraste contra `bg`. */
function withContrast(hex: string, bg: string, min: number): string {
  if (contrastRatio(hex, bg) >= min) return hex
  const base = toOklch(hex)
  const darken = luminance(bg) > 0.5
  for (let step = 1; step <= 100; step++) {
    const l = darken ? base.l - step * 0.01 : base.l + step * 0.01
    const candidate = fromOklch({ ...base, l: Math.min(1, Math.max(0, l)) })
    if (contrastRatio(candidate, bg) >= min) return candidate
  }
  return darken ? INK : WHITE
}

/** Fondo suave del color (resaltados, elemento activo del menú). */
const soft = (hex: string, l: number, maxC: number) => {
  const { c, h } = toOklch(hex)
  return fromOklch({ l, c: Math.min(c, maxC), h })
}

/** Variables CSS que el color de marca sobreescribe (las mismas de `index.css`). */
export type BrandVars = {
  '--primary': string
  '--primary-foreground': string
  /** Contorno de lo seleccionado con el teclado: el tono legible, no el color tal cual (un amarillo no se vería). */
  '--ring': string
  /** Texto e íconos del color de marca sobre el fondo normal. */
  '--brand': string
  /** Fondo suave del color de marca. */
  '--brand-soft': string
}

export function brandPalette(brandColor: string): { light: BrandVars; dark: BrandVars } {
  const hex = brandColorSchema.parse(brandColor)
  // En oscuro, un color muy oscuro se aclara para que el botón no se pierda en el fondo.
  const darkPrimary = withContrast(hex, DARK_BG, 3)
  const lightSoft = soft(hex, 0.955, 0.035)
  const darkSoft = soft(hex, 0.28, 0.06)
  // El texto de marca se mide contra su fondo suave, que es el peor caso (también se lee sobre el normal).
  const lightBrand = withContrast(hex, lightSoft, 4.5)
  const darkBrand = withContrast(hex, darkSoft, 4.5)
  return {
    light: {
      '--primary': hex,
      '--primary-foreground': textOn(hex),
      '--ring': lightBrand,
      '--brand': lightBrand,
      '--brand-soft': lightSoft,
    },
    dark: {
      '--primary': darkPrimary,
      '--primary-foreground': textOn(darkPrimary),
      '--ring': darkBrand,
      '--brand': darkBrand,
      '--brand-soft': darkSoft,
    },
  }
}
