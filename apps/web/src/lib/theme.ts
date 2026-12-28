import { brandPalette, type BrandVars } from '@erp/shared'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/*
 * Apariencia de la app:
 * - el color de marca es del taller (viene de la API, lo elige el Administrador);
 * - claro/oscuro es de cada usuario en su navegador (estado de UI, Zustand).
 * `public/theme-init.js` aplica ambos antes de pintar, con lo guardado aquí en localStorage.
 */

const BRAND_CSS_KEY = 'erp-brand-css'
const STYLE_ID = 'brand-theme'

const block = (selector: string, vars: BrandVars) =>
  `${selector} {\n${Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n')}\n}`

/**
 * CSS que sobreescribe las variables de `index.css` con el color de marca.
 * `html:root` gana a `:root` y `.dark` sin importar el orden en que carguen las hojas.
 */
export function brandCss(color: string | null) {
  if (!color) return ''
  const { light, dark } = brandPalette(color)
  return `${block('html:root:not(.dark)', light)}\n${block('html:root.dark', dark)}`
}

/** Pinta la app con el color (null = gris). Con `remember`, también se usa al recargar antes de pedir el taller. */
export function applyBrand(color: string | null, { remember = true } = {}) {
  const css = brandCss(color)
  let style = document.getElementById(STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = css
  if (!remember) return
  try {
    if (css) localStorage.setItem(BRAND_CSS_KEY, css)
    else localStorage.removeItem(BRAND_CSS_KEY)
  } catch {
    // Sin localStorage (modo privado estricto): solo se pierde el color al recargar.
  }
}

export type ThemeMode = 'light' | 'dark' | 'system'

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'Claro',
  dark: 'Oscuro',
  system: 'Como el sistema',
}

export const useThemeMode = create<{ mode: ThemeMode; setMode: (mode: ThemeMode) => void }>()(
  persist((set) => ({ mode: 'system', setMode: (mode) => set({ mode }) }), { name: 'erp-theme' }),
)

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function applyMode(mode: ThemeMode) {
  const dark = mode === 'dark' || (mode === 'system' && darkQuery().matches)
  document.documentElement.classList.toggle('dark', dark)
}

/** Aplica claro/oscuro y lo sigue: al cambiarlo el usuario o, en "Como el sistema", el sistema. */
export function startThemeMode() {
  applyMode(useThemeMode.getState().mode)
  useThemeMode.subscribe((s) => applyMode(s.mode))
  darkQuery().addEventListener('change', () => applyMode(useThemeMode.getState().mode))
}
