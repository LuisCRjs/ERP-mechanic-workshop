/*
 * Lectura del XML de un CFDI (3.3 o 4.0) en el navegador, con DOMParser: no
 * hace falta ninguna librería. Solo se toma lo necesario para llenar la entrada.
 */

export type CfdiLine = {
  /** `NoIdentificacion`: la clave o número de parte del proveedor. */
  code: string | null
  description: string
  /** Hasta 3 decimales, como las existencias. */
  quantity: string
  /** Costo por unidad sin IVA, ya con el descuento del concepto; 4 decimales. */
  unitCost: string
  unit: string | null
}

export type CfdiInvoice = {
  uuid: string | null
  /** Serie y folio de la factura ("A-1234"). */
  invoice: string | null
  /** Fecha de emisión (AAAA-MM-DD). */
  issuedOn: string
  issuer: { rfc: string; name: string | null }
  receiverRfc: string | null
  total: string
  lines: CfdiLine[]
}

const byName = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name))

/** Lee el XML; lanza un Error con un mensaje para mostrar si no es una factura de ingreso válida. */
export function parseCfdi(xml: string): CfdiInvoice {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un XML válido')
  const root = byName(doc, 'Comprobante')[0]
  if (!root) throw new Error('El XML no es un CFDI (no trae Comprobante)')
  const type = root.getAttribute('TipoDeComprobante')
  if (type && type !== 'I') throw new Error('El CFDI no es una factura de ingreso (puede ser nota de crédito, pago o traslado)')
  const issuer = byName(root, 'Emisor')[0]
  const rfc = issuer?.getAttribute('Rfc')
  if (!rfc) throw new Error('El CFDI no trae el RFC del emisor')
  const concepts = byName(root, 'Concepto')
  if (concepts.length === 0) throw new Error('El CFDI no trae conceptos')

  const serie = root.getAttribute('Serie')
  const folio = root.getAttribute('Folio')
  return {
    uuid: byName(root, 'TimbreFiscalDigital')[0]?.getAttribute('UUID')?.toUpperCase() ?? null,
    invoice: [serie, folio].filter(Boolean).join('-') || null,
    issuedOn: (root.getAttribute('Fecha') ?? '').slice(0, 10),
    issuer: { rfc: rfc.toUpperCase(), name: issuer?.getAttribute('Nombre') ?? null },
    receiverRfc: byName(root, 'Receptor')[0]?.getAttribute('Rfc')?.toUpperCase() ?? null,
    total: Number(root.getAttribute('Total') ?? '0').toFixed(2),
    lines: concepts.map((c) => {
      const quantity = Number(c.getAttribute('Cantidad') ?? '0')
      const net = Number(c.getAttribute('Importe') ?? '0') - Number(c.getAttribute('Descuento') ?? '0')
      return {
        code: c.getAttribute('NoIdentificacion')?.trim() || null,
        description: c.getAttribute('Descripcion')?.trim() ?? '',
        quantity: String(Number(quantity.toFixed(3))),
        unitCost: quantity ? (net / quantity).toFixed(4) : '0',
        unit: c.getAttribute('Unidad'),
      }
    }),
  }
}
