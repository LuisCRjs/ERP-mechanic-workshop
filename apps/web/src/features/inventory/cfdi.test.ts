import { describe, expect, it } from 'vitest'
import { parseCfdi } from './cfdi'

const xml = (type = 'I') => `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  Version="4.0" Serie="A" Folio="1234" Fecha="2026-12-14T10:30:00" SubTotal="680.00" Descuento="20.00" Total="765.60" TipoDeComprobante="${type}">
  <cfdi:Emisor Rfc="dxm010101aa1" Nombre="DISTRIBUIDORA XML" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="TAL010101AB1" Nombre="TALLER"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="25174004" NoIdentificacion="BKR6E" Cantidad="4" ClaveUnidad="H87" Unidad="PZA" Descripcion="BUJIA NGK" ValorUnitario="45.00" Importe="180.00" Descuento="20.00"/>
    <cfdi:Concepto ClaveProdServ="25174004" Cantidad="1.5" ClaveUnidad="LTR" Descripcion=" ACEITE 5W30 " ValorUnitario="333.333333" Importe="500.00"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital UUID="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`

describe('parseCfdi', () => {
  it('lee folio fiscal, serie-folio, fecha, emisor, total y conceptos con su costo neto', () => {
    expect(parseCfdi(xml())).toEqual({
      uuid: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE',
      invoice: 'A-1234',
      issuedOn: '2026-12-14',
      issuer: { rfc: 'DXM010101AA1', name: 'DISTRIBUIDORA XML' },
      receiverRfc: 'TAL010101AB1',
      total: '765.60',
      lines: [
        { code: 'BKR6E', description: 'BUJIA NGK', quantity: '4', unitCost: '40.0000', unit: 'PZA' },
        { code: null, description: 'ACEITE 5W30', quantity: '1.5', unitCost: '333.3333', unit: null },
      ],
    })
  })

  it('rechaza lo que no es una factura de ingreso', () => {
    expect(() => parseCfdi('no es xml <')).toThrow('XML válido')
    expect(() => parseCfdi('<a/>')).toThrow('no es un CFDI')
    expect(() => parseCfdi(xml('E'))).toThrow('ingreso')
  })
})
