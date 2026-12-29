import { brandPalette, formatPhone, type Workshop } from '@erp/shared'
import * as pdfkit from 'pdfkit'
import Helvetica from 'pdfkit/standard-fonts/Helvetica'
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold'

const PDFDocument = pdfkit.default

/*
 * Empaquetada con esbuild, pdfkit no encuentra sus fuentes en su carpeta: se
 * importan las que usan los documentos y se registran (ver scripts/build.mjs).
 */
;(pdfkit as unknown as { registerStdFonts: (...fonts: object[]) => void }).registerStdFonts(Helvetica, HelveticaBold)

const TIME_ZONE = 'America/Mexico_City'
const dateTime = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
})
/** 22/12/2026 10:59 */
export const pdfDateTime = (d: Date) => dateTime.format(d).replace(',', '')

const MARGIN = 36
const PAD = 4
const BORDER = '#b8bec7'
const MUTED = '#4b5563'
const FOLIO = '#c00000'
/** Sin color de marca, el azul oscuro de siempre de los documentos del taller. */
const DEFAULT_BAR = { background: '#0b2a42', text: '#ffffff' }

/** Dato con su etiqueta en negritas: "Folio: OS-000123". */
export type Labeled = { label: string; value?: string | null; color?: string }
export type TableColumn = { title: string; width: number; align?: 'left' | 'right' }
export type Party = { name: string; lines: (string | Labeled | null | undefined | false | '')[] }

/** El taller como emisor de un documento. */
export function issuerParty(w: Workshop, extra: Labeled[] = []): Party {
  return {
    name: w.name,
    lines: [
      w.legalName,
      w.rfc,
      w.address,
      w.postalCode && !w.address?.includes(w.postalCode) && `C.P. ${w.postalCode}`,
      w.phone && `TEL: ${formatPhone(w.phone)}`,
      ...extra,
    ],
  }
}

/**
 * Hoja carta con el formato de los documentos del taller: encabezado con logo,
 * emisor y receptor, tabla y totales. Cada parte se dibuja debajo de la anterior.
 */
export class PdfSheet {
  readonly doc: PDFKit.PDFDocument
  readonly left = MARGIN
  readonly right: number
  readonly width: number
  /** Hasta dónde va dibujado. */
  y = MARGIN
  readonly #bar: { background: string; text: string }
  readonly #done: Promise<Buffer>
  readonly #watermark: string | null

  constructor({ title, workshop, watermark = null }: { title: string; workshop: Workshop; watermark?: string | null }) {
    this.doc = new PDFDocument({ size: 'LETTER', margin: MARGIN, info: { Title: title, Author: workshop.name } })
    this.right = this.doc.page.width - MARGIN
    this.width = this.right - MARGIN
    const brand = workshop.brandColor ? brandPalette(workshop.brandColor).light : null
    this.#bar = brand ? { background: brand['--primary'], text: brand['--primary-foreground'] } : DEFAULT_BAR
    const chunks: Buffer[] = []
    this.doc.on('data', (c: Buffer) => chunks.push(c))
    this.#done = new Promise((resolve, reject) => {
      this.doc.on('end', () => resolve(Buffer.concat(chunks)))
      this.doc.on('error', reject)
    })
    this.#watermark = watermark
    this.#drawWatermark()
  }

  end(): Promise<Buffer> {
    this.doc.end()
    return this.#done
  }

  get bottom() {
    return this.doc.page.height - MARGIN
  }

  addPage() {
    this.doc.addPage()
    this.y = MARGIN
    this.#drawWatermark()
  }

  /** Pasa a otra hoja si lo que sigue no cabe completo. */
  ensure(height: number) {
    if (this.y + height > this.bottom) this.addPage()
  }

  #drawWatermark() {
    if (!this.#watermark) return
    const { doc } = this
    const { width, height } = doc.page
    doc.save()
    doc.rotate(-40, { origin: [width / 2, height / 2] })
    doc.font('Helvetica-Bold').fontSize(54).fillColor('#dc2626', 0.14)
    doc.text(this.#watermark, 0, height / 2 - 30, { width, align: 'center', lineBreak: false })
    doc.restore()
    doc.fillColor('black', 1)
  }

  font(bold: boolean, size: number, color = 'black') {
    return this.doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color)
  }

  /** Líneas de texto (algunas con etiqueta) en una columna; devuelve dónde terminó. */
  lines(x: number, y: number, width: number, rows: (string | Labeled)[], { size = 9, align = 'left' as 'left' | 'right', gap = 2 } = {}) {
    let at = y
    for (const row of rows) {
      if (typeof row === 'string') {
        this.font(false, size).text(row, x, at, { width, align })
      } else if (align === 'right') {
        // Alineado a la derecha, `continued` no sabe cuánto mide la segunda parte: se acomoda a mano.
        const label = `${row.label}: `
        const value = row.value ?? ''
        const valueWidth = this.font(true, size).widthOfString(value)
        const labelWidth = this.doc.widthOfString(label)
        const start = Math.max(x, x + width - valueWidth - labelWidth)
        this.font(true, size, MUTED).text(label, start, at, { lineBreak: false })
        this.font(true, size, row.color).text(value, start + labelWidth, at, { width: x + width - start - labelWidth + 1 })
      } else {
        this.font(true, size).text(`${row.label}: `, x, at, { width, continued: true })
        this.font(false, size, row.color).text(row.value || ' ')
      }
      at = this.doc.y + gap
    }
    return at
  }

  /** Logo a la izquierda; título y datos del documento a la derecha. */
  header({ logo, title, folio, details, columns = 1 }: { logo: Buffer | null; title: string; folio: string; details: Labeled[]; columns?: 1 | 2 }) {
    const top = this.y
    const infoX = this.left + (columns === 2 ? 170 : 270)
    const infoWidth = this.right - infoX
    if (logo) {
      try {
        this.doc.image(logo, this.left, top, { fit: [infoX - this.left - 16, 80], valign: 'center' })
      } catch {
        // Logo dañado: se omite en lugar de fallar el documento.
      }
    }
    // Un título largo se achica para no partirse en dos renglones.
    let size = 18
    while (size > 13 && this.font(true, size).widthOfString(title) > infoWidth) size--
    this.font(true, size).text(title, infoX, top, { width: infoWidth, align: columns === 2 ? 'center' : 'right' })
    const under = this.doc.y + 4
    const all: Labeled[] = [{ label: 'Folio', value: folio, color: FOLIO }, ...details]
    let end: number
    if (columns === 2) {
      const half = Math.ceil(all.length / 2)
      const w = (infoWidth - 10) / 2
      const small = { size: 8.5 }
      end = Math.max(this.lines(infoX, under, w, all.slice(0, half), small), this.lines(infoX + w + 10, under, w, all.slice(half), small))
    } else {
      end = this.lines(infoX, under, infoWidth, all, { align: 'right' })
    }
    this.y = Math.max(end, logo ? top + 84 : 0) + 4
  }

  /** Franja del color del taller con sus títulos. */
  bar(cells: { title: string; width: number; align?: 'left' | 'right' | 'center' }[], { size = 9, height = 17 } = {}) {
    this.doc.rect(this.left, this.y, this.width, height).fill(this.#bar.background)
    let x = this.left
    for (const c of cells) {
      this.font(true, size, this.#bar.text).text(c.title, x + PAD, this.y + (height - size) / 2 + 0.5, {
        width: c.width - PAD * 2,
        align: c.align ?? 'left',
        lineBreak: false,
      })
      x += c.width
    }
    this.y += height
  }

  /** Emisor y receptor, lado a lado. */
  parties(issuer: Party, receiver: Party) {
    const half = this.width / 2
    this.bar([
      { title: 'EMISOR', width: half, align: 'center' },
      { title: 'RECEPTOR', width: half, align: 'center' },
    ])
    const top = this.y
    const column = (x: number, p: Party) => {
      this.font(true, 9.5).text(p.name, x + PAD, top + 5, { width: half - PAD * 2 })
      return this.lines(x + PAD, this.doc.y + 2, half - PAD * 2, p.lines.filter((l) => !!l) as (string | Labeled)[])
    }
    const end = Math.max(column(this.left, issuer), column(this.left + half, receiver)) + 3
    this.box(top, end, [half])
    this.y = end
  }

  /** Marco de `top` a `end` con divisiones verticales a esas distancias de la izquierda. */
  box(top: number, end: number, dividers: number[] = []) {
    const { doc } = this
    doc.lineWidth(0.6).strokeColor(BORDER).rect(this.left, top, this.width, end - top).stroke()
    for (const d of dividers) doc.moveTo(this.left + d, top).lineTo(this.left + d, end).stroke()
  }

  /** Renglón de datos con etiqueta en columnas proporcionales. */
  fields(cells: (Labeled & { share: number })[]) {
    const total = cells.reduce((s, c) => s + c.share, 0)
    const top = this.y
    const dividers: number[] = []
    let offset = 0
    let end = top
    for (const c of cells) {
      const w = (this.width * c.share) / total
      end = Math.max(end, this.lines(this.left + offset + PAD, top + PAD, w - PAD * 2, [c]))
      offset += w
      dividers.push(offset)
    }
    end += 2
    this.box(top, end, dividers.slice(0, -1))
    this.y = end
  }

  /** Tabla con encabezado (que se repite en cada hoja). La columna de ancho 0 ocupa lo que sobra. */
  table(columns: TableColumn[], rows: string[][], empty: string) {
    const rest = this.width - columns.reduce((s, c) => s + c.width, 0)
    const cols = columns.map((c) => ({ ...c, width: c.width || rest }))
    const head = () => this.bar(cols, { size: 8.5 })
    this.ensure(60)
    head()
    if (rows.length === 0) {
      this.font(false, 9, MUTED).text(empty, this.left + PAD, this.y + 6, { width: this.width - PAD * 2 })
      const end = this.doc.y + 6
      this.box(this.y, end)
      this.y = end
    }
    for (const row of rows) {
      this.font(false, 9)
      const height = Math.max(...cols.map((c, i) => this.doc.heightOfString(row[i]!, { width: c.width - PAD * 2 }))) + PAD * 2
      if (this.y + height > this.bottom) {
        this.addPage()
        head()
      }
      let x = this.left
      const dividers: number[] = []
      for (const [i, c] of cols.entries()) {
        this.font(false, 9).text(row[i]!, x + PAD, this.y + PAD + 0.5, { width: c.width - PAD * 2, align: c.align })
        x += c.width
        dividers.push(x - this.left)
      }
      this.box(this.y, this.y + height, dividers.slice(0, -1))
      this.y += height
    }
  }

  /** A la izquierda el importe con letra y notas; a la derecha los totales. */
  totals(notes: (string | Labeled)[], totals: { label: string; value: string; small?: boolean }[]) {
    const half = this.width / 2
    const inner = half - PAD * 2
    // Altura real antes de dibujar: los totales no se parten entre dos hojas.
    const notesHeight = notes.reduce((h, n) => {
      const text = typeof n === 'string' ? n : `${n.label}: ${n.value ?? ''}`
      return h + this.font(true, 9).heightOfString(text || ' ', { width: inner }) + 2
    }, 0)
    this.ensure(Math.max(notesHeight, totals.length * 15) + 12)
    const top = this.y
    const notesEnd = this.lines(this.left + PAD, top + 5, inner, notes)
    let y = top + 5
    for (const t of totals) {
      const size = t.small ? 8 : 10
      this.font(true, size).text(`${t.label}:`, this.left + half, y, { width: half * 0.62, align: 'right', lineBreak: false })
      this.font(false, size).text(t.value, this.left + half * 1.62, y, { width: half * 0.38 - PAD, align: 'right', lineBreak: false })
      y += size + 5
    }
    const end = Math.max(notesEnd, y) + 3
    this.box(top, end, [half])
    this.y = end
  }
}
