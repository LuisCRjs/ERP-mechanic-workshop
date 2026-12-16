import { describe, expect, it } from 'vitest'
import { pickInvoiceFile } from './cfdi-import'

const xml = (name = 'factura.xml') => new File(['<x/>'], name, { type: 'text/xml' })
const pdf = (name = 'factura.pdf') => new File(['%PDF'], name, { type: 'application/pdf' })
const pickedName = (files: File[]) => {
  const r = pickInvoiceFile(files)
  return 'file' in r ? r.file.name : r.error
}

describe('pickInvoiceFile', () => {
  it('con XML y PDF de la misma factura usa el XML', () => {
    expect(pickedName([pdf(), xml()])).toBe('factura.xml')
  })

  it('usa el PDF si no viene el XML', () => {
    expect(pickedName([pdf()])).toBe('factura.pdf')
  })

  it('reconoce el PDF por la extensión aunque el navegador no dé el tipo', () => {
    expect(pickedName([new File(['%PDF'], 'FACTURA.PDF'), xml()])).toBe('factura.xml')
  })

  it('pide una factura a la vez', () => {
    expect(pickedName([xml('a.xml'), xml('b.xml')])).toMatch(/una factura a la vez/)
    expect(pickedName([pdf('a.pdf'), pdf('b.pdf')])).toMatch(/una factura a la vez/)
  })
})
