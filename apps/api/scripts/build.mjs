// Empaqueta la API (y los paquetes del workspace) en archivos JS sueltos para
// que la imagen de producción solo necesite `node`, sin node_modules.
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

await build({
  entryPoints: { index: 'src/index.ts', migrate: '../../packages/db/src/migrate.ts', 'check-services': 'scripts/check-services.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  sourcemap: true,
  // Algunas dependencias CJS usan require(); en ESM hay que proveerlo.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
})

/*
 * pdfkit → fontkit → unicode-properties lee `data.trie` junto a su módulo al
 * cargarse; ya empaquetado, lo busca junto a dist/index.js. Sin él, la API no arranca.
 */
const fromApi = createRequire(import.meta.url)
const fromPdfkit = createRequire(fromApi.resolve('pdfkit'))
const fromFontkit = createRequire(fromPdfkit.resolve('fontkit'))
mkdirSync('dist', { recursive: true })
copyFileSync(fromFontkit.resolve('unicode-properties/data.trie'), 'dist/data.trie')
console.log('  dist/data.trie (unicode-properties)')
