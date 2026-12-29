import type { FuelLevel } from '@erp/shared'

const INK = '#374151'

/** Siluetas del carro para marcar golpes a mano: lado, frente, atrás, otro lado y arriba. */
const SIDE = {
  width: 100,
  outline: 'M3 27 L3 21 Q4 17 13 16 L27 14 Q35 5 45 4 L62 4 Q72 5 80 14 L92 16 Q97 18 97 23 L97 27 Z',
  details:
    'M31 14 Q37 7.5 45 7 L51 7 L51 14 Z M54 14 L54 7 L62 7 Q69 8 75 14 Z M52.5 14 L52.5 26 M30 15 L30 26 M77 15 L77 24 M46 17 L50 17 M71 17 L75 17 M3 21 L8 20 M97 21 L92 20',
  wheels: [
    [20, 27],
    [80, 27],
  ],
}
const FRONT = {
  width: 56,
  outline: 'M4 30 L4 18 Q5 14 10 13 L14 5 Q15 3 18 3 L38 3 Q41 3 42 5 L46 13 Q51 14 52 18 L52 30 Z M6 30 L6 34 L13 34 L13 30 M43 30 L43 34 L50 34 L50 30',
}
const FRONT_DETAILS = 'M13 13 L16.5 6 L39.5 6 L43 13 Z M7 18 L15 19 L14 22 L7 22 Z M49 18 L41 19 L42 22 L49 22 Z M19 20 L37 20 L36 24 L20 24 Z M22 27 L34 27 M4 13 L9 13 M52 13 L47 13'
const REAR_DETAILS = 'M14 12 L17 6 L39 6 L42 12 Z M6 17 L15 17 L15 21 L6 21 Z M50 17 L41 17 L41 21 L50 21 Z M21 20 L35 20 L35 25 L21 25 Z M4 27 L52 27'
const TOP = {
  width: 90,
  outline: 'M10 4 L78 4 Q88 5 88 18 Q88 31 78 32 L10 32 Q3 30 3 18 Q3 6 10 4 Z',
  details: 'M28 8 Q23 18 28 28 L36 26 L36 10 Z M66 8 Q70 18 66 28 L59 26 L59 10 Z M36 10 L59 10 M36 26 L59 26 M30 7 L65 7 M30 29 L65 29',
}

/** Dibuja las cinco vistas en una fila de `width` puntos; devuelve su altura. */
export function drawCarViews(doc: PDFKit.PDFDocument, x: number, y: number, width: number): number {
  const views = [
    { w: FRONT.width, paths: [FRONT.outline, FRONT_DETAILS] },
    { w: FRONT.width, paths: [FRONT.outline, REAR_DETAILS] },
    { w: SIDE.width, paths: [SIDE.outline, SIDE.details], wheels: SIDE.wheels },
    { w: SIDE.width, paths: [SIDE.outline, SIDE.details], wheels: SIDE.wheels, flip: true },
    { w: TOP.width, paths: [TOP.outline, TOP.details] },
  ]
  const gap = 10
  const scale = (width - gap * (views.length - 1)) / views.reduce((s, v) => s + v.w, 0)
  let at = x
  for (const v of views) {
    doc.save()
    doc.translate(at + (v.flip ? v.w * scale : 0), y)
    doc.scale(v.flip ? -scale : scale, scale)
    doc.lineWidth(0.6).strokeColor(INK)
    for (const p of v.paths) doc.path(p).stroke()
    for (const [cx, cy] of v.wheels ?? []) {
      doc.circle(cx!, cy!, 7).fillAndStroke('white', INK)
      doc.circle(cx!, cy!, 4).stroke()
    }
    doc.restore()
    at += v.w * scale + gap
  }
  return 36 * scale
}

const LEVELS: Record<FuelLevel, number> = { empty: 0, quarter: 0.25, half: 0.5, three_quarters: 0.75, full: 1 }

/** Medidor de gasolina con la aguja donde estaba; sin nivel, solo la escala para marcarla a mano. */
export function drawFuelGauge(doc: PDFKit.PDFDocument, cx: number, cy: number, radius: number, level: FuelLevel | null) {
  const point = (t: number, r: number): [number, number] => {
    const a = Math.PI * (1 - t)
    return [cx + Math.cos(a) * r, cy - Math.sin(a) * r]
  }
  doc.save().lineWidth(1).strokeColor(INK)
  doc.path(`M${cx - radius} ${cy} A${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`).stroke()
  for (let i = 0; i <= 8; i++) {
    doc.moveTo(...point(i / 8, radius)).lineTo(...point(i / 8, radius - (i % 2 ? 4 : 7))).stroke()
  }
  if (level) {
    doc.lineWidth(1.8).strokeColor('#c00000')
    doc.moveTo(cx, cy).lineTo(...point(LEVELS[level], radius - 9)).stroke()
  }
  doc.circle(cx, cy, 2.5).fill(INK)
  doc.font('Helvetica-Bold').fontSize(8).fillColor(INK)
  doc.text('E', cx - radius - 9, cy - 6, { lineBreak: false })
  doc.text('F', cx + radius + 4, cy - 6, { lineBreak: false })
  doc.fontSize(7).text('COMBUSTIBLE', cx - radius, cy + 6, { width: radius * 2, align: 'center', lineBreak: false })
  doc.restore()
}
