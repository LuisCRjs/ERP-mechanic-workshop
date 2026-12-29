/*
 * Lee el XML timbrado (CFDI 4.0) para imprimirlo: la representación impresa sale
 * del documento fiscal, no de lo que se pidió. Todo va en atributos, así que no
 * hace falta una librería de XML.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? all),
  )

type Node = { name: string; attributes: Record<string, string>; children: Node[] }

function parse(xml: string): Node {
  const root: Node = { name: '', attributes: {}, children: [] }
  const stack = [root]
  const clean = xml.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  for (const [, close, tag, attrs, self] of clean.matchAll(/<(\/)?([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?>/g)) {
    if (close) {
      if (stack.length > 1) stack.pop()
      continue
    }
    const attributes: Record<string, string> = {}
    for (const [, name, double, single] of attrs!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes[name!] = decode(double ?? single ?? '')
    const node: Node = { name: tag!.replace(/^.*:/, ''), attributes, children: [] }
    stack.at(-1)!.children.push(node)
    if (!self) stack.push(node)
  }
  return root
}

const child = (n: Node | undefined, name: string) => n?.children.find((c) => c.name === name)

export type CfdiLine = {
  productKey: string
  unit: string
  description: string
  quantity: string
  unitPrice: string
  amount: string
  discount: string
  tax: string
}

/** Un pago de un complemento de pago, con la factura a la que abona. */
export type CfdiPayment = {
  date: string
  form: string
  amount: string
  documents: { uuid: string; series: string; folio: string; installment: string; previous: string; paid: string; remaining: string; tax: string }[]
}

export type Cfdi = {
  version: string
  type: string
  currency: string
  expeditionPlace: string
  paymentForm: string
  paymentMethod: string
  subtotal: string
  discount: string
  tax: string
  total: string
  issuerSeal: string
  issuerCertificate: string
  issuer: { rfc: string; name: string; regime: string }
  receiver: { rfc: string; name: string; regime: string; postalCode: string; use: string }
  lines: CfdiLine[]
  /** Vacío si no es un complemento de pago. */
  payments: CfdiPayment[]
  stamp: { version: string; uuid: string; date: string; provider: string; legend: string | null; satCertificate: string; satSeal: string }
}

/** Importe con 2 decimales: el CFDI puede traer hasta 6. */
const money = (v: string | undefined) => (Math.round(Number(v ?? 0) * 100) / 100).toFixed(2)

export function readCfdi(xml: string): Cfdi {
  const c = child(parse(xml), 'Comprobante')
  const issuer = child(c, 'Emisor')?.attributes
  const receiver = child(c, 'Receptor')?.attributes
  // El timbre puede venir en su propio nodo Complemento.
  const complements = (c?.children ?? []).filter((n) => n.name === 'Complemento').flatMap((n) => n.children)
  const stamp = complements.find((n) => n.name === 'TimbreFiscalDigital')?.attributes
  if (!c || !issuer || !receiver || !stamp?.UUID) throw new Error('El XML no es un CFDI timbrado')
  const a = c.attributes
  return {
    version: a.Version ?? '',
    type: a.TipoDeComprobante ?? '',
    currency: a.Moneda ?? 'MXN',
    expeditionPlace: a.LugarExpedicion ?? '',
    paymentForm: a.FormaPago ?? '',
    paymentMethod: a.MetodoPago ?? '',
    subtotal: money(a.SubTotal),
    discount: money(a.Descuento),
    tax: money(child(c, 'Impuestos')?.attributes.TotalImpuestosTrasladados),
    total: money(a.Total),
    issuerSeal: a.Sello ?? '',
    issuerCertificate: a.NoCertificado ?? '',
    issuer: { rfc: issuer.Rfc ?? '', name: issuer.Nombre ?? '', regime: issuer.RegimenFiscal ?? '' },
    receiver: {
      rfc: receiver.Rfc ?? '',
      name: receiver.Nombre ?? '',
      regime: receiver.RegimenFiscalReceptor ?? '',
      postalCode: receiver.DomicilioFiscalReceptor ?? '',
      use: receiver.UsoCFDI ?? '',
    },
    lines: (child(c, 'Conceptos')?.children ?? []).map((n) => ({
      productKey: n.attributes.ClaveProdServ ?? '',
      unit: n.attributes.Unidad || (n.attributes.ClaveUnidad ?? ''),
      description: n.attributes.Descripcion ?? '',
      quantity: n.attributes.Cantidad ?? '0',
      unitPrice: money(n.attributes.ValorUnitario),
      amount: money(n.attributes.Importe),
      discount: money(n.attributes.Descuento),
      tax: money(String((child(child(n, 'Impuestos'), 'Traslados')?.children ?? []).reduce((s, t) => s + Number(t.attributes.Importe ?? 0), 0))),
    })),
    payments: complements
      .filter((n) => n.name === 'Pagos')
      .flatMap((n) => n.children.filter((p) => p.name === 'Pago'))
      .map(({ attributes: p, children }) => ({
        date: p.FechaPago ?? '',
        form: p.FormaDePagoP ?? '',
        amount: money(p.Monto),
        documents: children
          .filter((d) => d.name === 'DoctoRelacionado')
          .map((d) => ({
            uuid: d.attributes.IdDocumento ?? '',
            series: d.attributes.Serie ?? '',
            folio: d.attributes.Folio ?? '',
            installment: d.attributes.NumParcialidad ?? '',
            previous: money(d.attributes.ImpSaldoAnt),
            paid: money(d.attributes.ImpPagado),
            remaining: money(d.attributes.ImpSaldoInsoluto),
            tax: money(String((child(child(d, 'ImpuestosDR'), 'TrasladosDR')?.children ?? []).reduce((s, t) => s + Number(t.attributes.ImporteDR ?? 0), 0))),
          })),
      })),
    stamp: {
      version: stamp.Version ?? '1.1',
      uuid: stamp.UUID,
      date: stamp.FechaTimbrado ?? '',
      provider: stamp.RfcProvCertif ?? '',
      legend: stamp.Leyenda || null,
      satCertificate: stamp.NoCertificadoSAT ?? '',
      satSeal: stamp.SelloSAT ?? '',
    },
  }
}

/** Cadena original del complemento de certificación del SAT. */
export const stampString = ({ stamp, issuerSeal }: Cfdi) =>
  `||${[stamp.version, stamp.uuid, stamp.date, stamp.provider, stamp.legend, issuerSeal, stamp.satCertificate].filter((v) => v !== null).join('|')}||`

/** Dirección del código QR para verificar la factura en el portal del SAT. */
export function verificationUrl(c: Cfdi) {
  const query = new URLSearchParams({ id: c.stamp.uuid, re: c.issuer.rfc, rr: c.receiver.rfc, tt: c.total, fe: c.issuerSeal.slice(-8) })
  return `https://verificacfdi.facturaelectronica.sat.gob.mx/default.aspx?${query}`
}
