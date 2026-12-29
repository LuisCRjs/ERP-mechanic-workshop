import { formatComplementNumber, formatInvoiceNumber, formatPhone, ORDER_AUDIT_ENTITY } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { Mailer } from '../../lib/mail.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CustomersService } from '../customers/service.ts'
import type { WorkshopsService } from '../workshops/service.ts'

type Deps = {
  mailer: Mailer | null
  workshops: Pick<WorkshopsService, 'get'>
  customers: Pick<CustomersService, 'saveEmail'>
  audit: AuditService
}

export type MailedDocument = {
  kind: 'invoice' | 'complement'
  number: number
  orderId: string
  customerId: string
  legalName: string
  test: boolean
  /** Qué es, en una frase: "la factura FAC-000012 por $1,160.00". */
  what: string
  pdf: Buffer
  xml: string
}

/** Le manda al cliente su factura o su complemento de pago, con el PDF y el XML. */
export function createDocumentMail({ mailer, workshops, customers, audit }: Deps) {
  return {
    /** Antes de armar los archivos: si no hay correo configurado, se dice de una vez. */
    ready() {
      if (!mailer) throw new BusinessError(503, 'Todavía no se puede mandar correo: pide que lo configuren')
      return mailer
    },

    async send(actor: SessionUser, to: string, d: MailedDocument) {
      const workshop = await workshops.get(actor)
      const folio = d.kind === 'invoice' ? formatInvoiceNumber(d.number) : formatComplementNumber(d.number)
      const name = d.kind === 'invoice' ? 'Factura' : 'Complemento de pago'
      const file = `${d.kind === 'invoice' ? 'factura' : 'complemento'}-${folio}`
      try {
        await this.ready().send({
          fromName: workshop.name,
          replyTo: workshop.email,
          to,
          subject: `${name} ${folio} de ${workshop.name}${d.test ? ' (prueba, sin validez)' : ''}`,
          text: [
            `Hola, ${d.legalName}:`,
            `Te enviamos ${d.what}. Van adjuntos el PDF y el XML.`,
            ...(d.test ? ['Es un documento de prueba: no tiene validez fiscal.'] : []),
            [workshop.name, workshop.phone && `Tel. ${formatPhone(workshop.phone)}`].filter(Boolean).join('\n'),
          ].join('\n\n'),
          attachments: [
            { filename: `${file}.pdf`, content: d.pdf, contentType: 'application/pdf' },
            { filename: `${file}.xml`, content: d.xml, contentType: 'application/xml' },
          ],
        })
      } catch (err) {
        if (err instanceof BusinessError) throw err
        // Lo que contestó el servidor de correo sirve para configurarlo, no para quien lo manda.
        console.error('No se pudo mandar el correo:', err instanceof Error ? err.message : err)
        throw new BusinessError(502, 'No se pudo mandar el correo. Revisa la dirección e inténtalo de nuevo.')
      }
      await customers.saveEmail(actor, d.customerId, to)
      await audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: d.orderId, action: 'document_emailed', data: { kind: d.kind, number: d.number, to } })
    },
  }
}
export type DocumentMail = ReturnType<typeof createDocumentMail>
