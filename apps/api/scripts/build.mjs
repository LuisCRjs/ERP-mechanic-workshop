// Empaqueta la API (y los paquetes del workspace) en archivos JS sueltos para
// que la imagen de producción solo necesite `node`, sin node_modules.
import { build } from 'esbuild'

await build({
  entryPoints: { index: 'src/index.ts', migrate: '../../packages/db/src/migrate.ts' },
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
