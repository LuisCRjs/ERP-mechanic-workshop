import { CFDI_TYPES, type CfdiType, type PurchaseDocument, type PurchaseLine } from '@erp/shared'

/*
 * Lectura del XML de un CFDI (3.3 o 4.0) en el navegador, con DOMParser: no
 * hace falta ninguna librería. Solo se toma lo necesario para llenar la entrada.
 */

/** Lo que sale del XML; la misma forma que la IA da al leer el PDF. */
export type CfdiInvoice = PurchaseDocument
export type CfdiLine = PurchaseLine

const byName = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name))

/**
 * Lee el XML; lanza un Error con un mensaje para mostrar si no es un CFDI.
 * Devuelve cualquier tipo (factura, nota de crédito…): quien lo usa decide qué hacer con cada uno.
 */
export function parseCfdi(xml: string): CfdiInvoice {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un XML válido')
  const root = byName(doc, 'Comprobante')[0]
  if (!root) throw new Error('El XML no es un CFDI (no trae Comprobante)')
  const rawType = root.getAttribute('TipoDeComprobante') ?? 'I'
  const type: CfdiType = (CFDI_TYPES as readonly string[]).includes(rawType) ? (rawType as CfdiType) : 'I'
  const issuer = byName(root, 'Emisor')[0]
  const rfc = issuer?.getAttribute('Rfc')
  if (!rfc) throw new Error('El CFDI no trae el RFC del emisor')
  const concepts = byName(root, 'Concepto')
  if (concepts.length === 0) throw new Error('El CFDI no trae conceptos')

  const serie = root.getAttribute('Serie')
  const folio = root.getAttribute('Folio')
  return {
    type,
    uuid: byName(root, 'TimbreFiscalDigital')[0]?.getAttribute('UUID')?.toUpperCase() ?? null,
    invoice: [serie, folio].filter(Boolean).join('-') || null,
    issuedOn: (root.getAttribute('Fecha') ?? '').slice(0, 10),
    issuer: { rfc: rfc.toUpperCase(), name: issuer?.getAttribute('Nombre') ?? null },
    receiverRfc: byName(root, 'Receptor')[0]?.getAttribute('Rfc')?.toUpperCase() ?? null,
    total: Number(root.getAttribute('Total') ?? '0').toFixed(2),
    relatedUuids: byName(root, 'CfdiRelacionado').flatMap((r) => r.getAttribute('UUID')?.toUpperCase() ?? []),
    lines: concepts.map((c) => {
      const quantity = Number(c.getAttribute('Cantidad') ?? '0')
      const net = Number(c.getAttribute('Importe') ?? '0') - Number(c.getAttribute('Descuento') ?? '0')
      return {
        code: c.getAttribute('NoIdentificacion')?.trim() || null,
        description: c.getAttribute('Descripcion')?.trim() ?? '',
        quantity: String(Number(quantity.toFixed(3))),
        unitCost: quantity ? (net / quantity).toFixed(4) : '0',
        unit: c.getAttribute('Unidad'),
        satUnitKey: c.getAttribute('ClaveUnidad')?.toUpperCase() ?? null,
        satProductKey: c.getAttribute('ClaveProdServ') ?? null,
      }
    }),
    source: 'xml',
  }
}
