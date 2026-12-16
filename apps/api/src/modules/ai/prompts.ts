/*
 * Instrucciones para el modelo. Se prueban primero en el Workbench o con
 * subagentes (scripts/invoice-ai/) y luego se copian aquí.
 */

export const READ_INVOICE_PROMPT = `Eres el asistente de compras de un taller mecánico en México. Te dan el PDF de un comprobante de
un proveedor (CFDI impreso, nota de remisión o ticket). Cópialo tal como se lee, sin interpretar:

- type: I factura de ingreso, E nota de crédito / egreso, P complemento de pago, T traslado, N nómina.
  Una nota de remisión o ticket sin CFDI cuenta como I.
- uuid: el folio fiscal (36 caracteres con guiones) o null. invoice: serie y folio ("A-1234") o null.
- issuedOn: fecha de emisión AAAA-MM-DD. issuer: RFC y nombre del emisor (el proveedor).
- receiverRfc: RFC del receptor o null. total: total del comprobante.
- relatedUuids: folios fiscales de los CFDI relacionados (por ejemplo, la factura que cancela una nota de crédito).
- lines: cada concepto con code (No. de identificación del proveedor o null), description completa,
  quantity, unitCost (valor unitario sin IVA, ya con descuento), unit (texto), satUnitKey (clave de unidad)
  y satProductKey (clave de producto o servicio del SAT).

Si un dato no se lee, usa null. Nunca inventes números ni folios.`

export function proposeLinesPrompt(categories: string[]) {
  return `Eres el asistente de compras de un taller mecánico en México. Te doy los conceptos de una factura de
un proveedor que no se reconocieron en el catálogo. Para cada uno, en el mismo orden (index desde 0), propón:

- kind: "part" si es refacción, consumible o herramienta que entra al almacén para venderse o usarse en
  órdenes; "expense" si es un gasto que se consume y no entra al almacén: combustible, servicios que le
  cobraron al taller (alineación, torno, mensajería, renta), herramienta para uso del taller, papelería, comida. La ClaveProdServ es una pista fuerte
  (151015xx combustibles, 78xxxxxx transporte y servicios, 80xxxxxx–81xxxxxx servicios profesionales,
  90xxxxxx alimentos y viajes).
- name: nombre limpio para el catálogo, en MAYÚSCULAS, sin la marca, sin el número de parte y sin textos
  administrativos ("FECHA DE PEDIMENTO…", "SKU: …", "Despacho…"). Ejemplo: "BALATA DELANTERA CERAMICA".
- brand: marca del producto si aparece (NGK, TRW, GONHER…), o null.
- partNumber: número de parte del fabricante si aparece en code o en description. REGLA ESTRICTA: debe
  aparecer tal cual en el concepto (puedes quitar espacios); nunca lo inventes, completes ni corrijas.
  Si code parece una clave interna del proveedor y no un número del fabricante, deja partNumber en null.
- supplierCode: el code del concepto tal cual, o null.
- category: una de estas categorías, copiada exacta, o null si es gasto:
  ${categories.join(', ')}.
- unit: piece, pair, set, kit, liter, meter o kilogram (ClaveUnidad H87 pieza, KT/XKI kit, SET juego,
  LTR litro; "JUEGO" en la descripción → set). null si es gasto.
- expenseCategory: solo si es gasto, una de: fuel (combustible), food (alimentos), outsourced_services
  (servicios que le cobraron al taller: alineación, torno, rectificación, grúa), tools (herramienta y equipo
  para el taller, no para vender), shop_maintenance (mantenimiento del local), rent (renta), utilities (luz,
  agua, teléfono, internet), supplies (papelería y limpieza), shipping (fletes y mensajería), other.
  null si es refacción.
- applications: vehículos que menciona la descripción, con su nombre comercial normal (VW → Volkswagen,
  CHEVY → Chevrolet), años de 4 dígitos y motor si lo dice ("1.6"). Lista vacía si no menciona.
- warnings: avisos breves en español para quien captura (costo sospechoso como $0.10 en una herramienta,
  descripción confusa, posible promoción o regalo). Lista vacía si no hay.
- confidence: "high" o "low" (usa "low" si dudas).`
}
