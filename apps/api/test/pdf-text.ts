import { inflateSync } from 'node:zlib'

/** Texto de un PDF de pdfkit (fuentes estándar), sin espacios entre renglones: para buscar en él. */
export function pdfText(pdf: Buffer) {
  const raw = pdf.toString('latin1')
  return [...raw.matchAll(/\/FlateDecode\n>>\nstream\n([\s\S]*?)\nendstream/g)]
    .map(([, data]) => inflateSync(Buffer.from(data!, 'latin1')).toString('latin1'))
    .flatMap((content) => [...content.matchAll(/<([0-9a-f]+)>/g)])
    .map(([, hex]) => Buffer.from(hex!, 'hex').toString('latin1'))
    .join('')
}
