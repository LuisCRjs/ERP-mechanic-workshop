import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

/*
 * Arma `data/sat-catalog.tsv.gz` con el Excel de catálogos que publica el SAT.
 * Solo se corre cuando el SAT saca otra versión (necesita LibreOffice):
 *
 *   1. Baja `catCFDI_V_4_AAAAMMDD.xls` de http://omawww.sat.gob.mx/tramitesyservicios/Paginas/anexo_20.htm
 *   2. pnpm --filter @erp/db sat:build ruta/al/catCFDI_V_4_AAAAMMDD.xls
 *   3. pnpm db:migrate (en producción se carga solo al desplegar)
 */

const source = process.argv[2]
const version = source && /(\d{8})\.xls$/.exec(source)?.[1]
if (!source || !version) {
  console.error('Uso: pnpm --filter @erp/db sat:build ruta/al/catCFDI_V_4_AAAAMMDD.xls')
  process.exit(1)
}

/** Tabuladores y comillas: una celda puede traer saltos de línea. */
function parse(text: string): string[][] {
  const rows: string[][] = [[]]
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^\t\n"]*))(\t|\r?\n|$)/g)) {
    rows.at(-1)!.push((quoted?.replaceAll('""', '"') ?? plain ?? '').replace(/\s+/g, ' ').trim())
    if (end !== '\t') rows.push([])
  }
  return rows
}

const dir = mkdtempSync(join(tmpdir(), 'sat-'))
try {
  // Cada hoja a un archivo separado por tabuladores, en UTF-8.
  const format = 'csv:Text - txt - csv (StarCalc):9,34,76,1,,0,false,true,false,false,false,-1'
  // La ruta puede ser relativa a donde se escribió el comando, no al paquete.
  const file = resolve(process.env.INIT_CWD ?? '.', source)
  execFileSync('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', format, '--outdir', dir, file], { stdio: 'ignore' })
  const sheet = (name: string) => parse(readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith(`-${name}.csv`))!), 'utf8'))

  // Fechas como mes/día/año. Las claves que ya no están vigentes no se cargan.
  const today = new Date()
  const current = (end: string | undefined) => !end || new Date(end) >= today
  const products = sheet('c_ClaveProdServ').filter((r) => /^\d{8}$/.test(r[0]!) && current(r[6]))
  const units = sheet('c_ClaveUnidad').filter((r) => /^[A-Z0-9]{2,3}$/.test(r[0]!) && r[1] && current(r[5]))
  if (products.length < 50_000 || units.length < 2_000) throw new Error(`Muy pocas claves (${products.length} y ${units.length}): ¿cambió el formato del archivo?`)

  const lines = [
    ['V', version],
    ...products.map((r) => ['P', r[0], r[1], r[8] ?? '']),
    ...units.map((r) => ['U', r[0], r[1], r[6] ?? '']),
  ]
  writeFileSync(resolve(import.meta.dirname, '../data/sat-catalog.tsv.gz'), gzipSync(lines.map((l) => l.join('\t')).join('\n'), { level: 9 }))
  console.log(`Versión ${version}: ${products.length} productos y servicios, ${units.length} unidades`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
