import { X509Certificate } from 'node:crypto'
import { CSD_FILE_MAX_BYTES, type CsdStatus } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { WorkshopsService } from '../workshops/service.ts'
import { type CsdFiles, type InvoicingProvider, ProviderError } from './provider.ts'

type Deps = {
  provider: InvoicingProvider | null
  workshops: Pick<WorkshopsService, 'get'>
  audit: Pick<AuditService, 'record'>
  now?: () => Date
}

const fieldError = (field: keyof CsdFiles, message: string) => new BusinessError(400, message, { [field]: [message] })

/** Lo que se puede revisar aquí, para no mandar los archivos de otra empresa ni unos vencidos. */
export function checkCsd({ cer, key, password }: CsdFiles, workshopRfc: string | null, now: Date) {
  if (cer.length === 0) throw fieldError('cer', 'Elige el archivo .cer')
  if (key.length === 0) throw fieldError('key', 'Elige el archivo .key')
  if (!password) throw fieldError('password', 'Escribe la contraseña')
  if (cer.length > CSD_FILE_MAX_BYTES) throw fieldError('cer', 'Ese archivo no es un certificado del SAT')
  if (key.length > CSD_FILE_MAX_BYTES) throw fieldError('key', 'Ese archivo no es una llave del SAT')
  let certificate: X509Certificate
  try {
    certificate = new X509Certificate(cer)
  } catch {
    throw fieldError('cer', 'Ese archivo no es un certificado del SAT')
  }
  if (new Date(certificate.validTo) <= now) throw fieldError('cer', 'Ese certificado ya venció')
  // "x500UniqueIdentifier=EKU9003173C9 / VADA800927DJ3": el RFC del taller y el de su representante.
  const rfc = /UniqueIdentifier=([A-ZÑ&]{3,4}\d{6}[A-Z\d]{3})\b/.exec(certificate.subject)?.[1]
  if (rfc && workshopRfc && rfc !== workshopRfc) throw fieldError('cer', `Ese certificado es de ${rfc} y el taller es ${workshopRfc}`)
}

/** El CSD con el que se firman las facturas. Pasa directo al proveedor: aquí no se guarda. */
export function createCertificateService({ provider, workshops, audit, now = () => new Date() }: Deps) {
  const ask = <T>(request: Promise<T>) =>
    request.catch((err: unknown) => {
      if (!(err instanceof ProviderError)) throw err
      throw new BusinessError(err.kind === 'rejected' ? 422 : 502, err.message)
    })
  return {
    async status(): Promise<CsdStatus> {
      if (!provider) return { ready: false, canUpload: false, certificate: null }
      return { ready: true, canUpload: provider.live, certificate: await ask(provider.certificate()) }
    },

    async upload(actor: SessionUser, files: CsdFiles): Promise<CsdStatus> {
      if (!provider) throw new BusinessError(503, 'Todavía no se conecta Facturapi: pide que lo configuren')
      if (!provider.live) throw new BusinessError(409, 'Facturapi está conectado con la clave de prueba: el certificado se sube con la real')
      checkCsd(files, (await workshops.get(actor)).rfc, now())
      const certificate = await ask(provider.uploadCertificate(files))
      await audit.record(actor, { entityType: 'csd', entityId: actor.workshopId, action: 'uploaded', data: { rfc: certificate?.rfc, serialNumber: certificate?.serialNumber } })
      return { ready: true, canUpload: true, certificate }
    },
  }
}
export type CertificateService = ReturnType<typeof createCertificateService>
