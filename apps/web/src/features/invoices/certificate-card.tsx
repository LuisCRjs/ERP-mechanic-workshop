import type { Csd } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { showServerErrors } from '@/features/orders/server-errors'
import { SettingsSection } from '@/features/workshop/settings-section'
import { dueText } from '@/lib/dates'
import { certificateQueryOptions, useUploadCertificate } from './api'

const dayOf = (d: Date) => d.toLocaleDateString('en-CA')
const longDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' })

/** Certificado (CSD) con el que se firman las facturas del taller. */
export function CertificateCard() {
  const { data, isError } = useQuery(certificateQueryOptions)
  const [replacing, setReplacing] = useState(false)
  return (
    <Card className="gap-0 py-0">
      <SettingsSection title="Certificado de sello digital" description="El CSD que te dio el SAT para facturar; no es la e.firma.">
        {!data ? (
          <p className={`text-sm ${isError ? 'text-destructive' : 'text-muted-foreground'}`}>{isError ? 'No se pudo consultar el certificado.' : 'Cargando…'}</p>
        ) : (
          <div className="grid gap-5">
            {data.certificate ? (
              <CurrentCertificate certificate={data.certificate} />
            ) : data.ready ? (
              <p className="text-sm">Todavía no hay certificado.</p>
            ) : null}
            {!data.canUpload ? (
              <p className="text-sm text-muted-foreground">
                {data.ready ? 'Se puede subir cuando se conecte la clave real de Facturapi.' : 'Se puede subir cuando se conecte Facturapi.'}
              </p>
            ) : data.certificate && !replacing ? (
              <Button type="button" variant="outline" className="justify-self-start" onClick={() => setReplacing(true)}>
                Reemplazar certificado
              </Button>
            ) : (
              <CertificateForm onCancel={data.certificate ? () => setReplacing(false) : undefined} onDone={() => setReplacing(false)} />
            )}
          </div>
        )}
      </SettingsSection>
    </Card>
  )
}

function CurrentCertificate({ certificate: c }: { certificate: Csd }) {
  const soon = c.expiresAt && c.expiresAt.getTime() - Date.now() < 30 * 86_400_000
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm [&_dt]:text-muted-foreground">
      <dt>RFC</dt>
      <dd>{c.rfc ?? 'Sin dato'}</dd>
      <dt>Número de serie</dt>
      <dd className="font-mono wrap-anywhere">{c.serialNumber ?? 'Sin dato'}</dd>
      <dt>Vigencia</dt>
      <dd className={soon ? 'font-semibold text-destructive' : undefined}>
        {c.expiresAt ? (soon ? dueText(dayOf(c.expiresAt)) : `Hasta el ${longDate.format(c.expiresAt)}`) : 'Sin dato'}
      </dd>
    </dl>
  )
}

type FormValues = { cer: FileList; key: FileList; password: string }

function CertificateForm({ onCancel, onDone }: { onCancel?: () => void; onDone: () => void }) {
  const upload = useUploadCertificate()
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>()

  /** Archivo elegido y con la extensión que toca: es fácil cambiarlos de lugar. */
  const file = (extension: string) => (files: FileList) => {
    const [chosen] = files
    if (!chosen) return `Elige el archivo ${extension}`
    return chosen.name.toLowerCase().endsWith(extension) || `Ese no es el archivo ${extension}`
  }
  const onSubmit = handleSubmit(async ({ cer, key, password }) => {
    try {
      await upload.mutateAsync({ cer: cer[0]!, key: key[0]!, password })
      reset()
      toast.success('Certificado listo')
      onDone()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-4 sm:grid-cols-2" noValidate>
      <Field id="csd-cer" label="Certificado (.cer)" error={errors.cer?.message}>
        <Input id="csd-cer" type="file" accept=".cer" {...register('cer', { validate: file('.cer') })} />
      </Field>
      <Field id="csd-key" label="Llave privada (.key)" error={errors.key?.message}>
        <Input id="csd-key" type="file" accept=".key" {...register('key', { validate: file('.key') })} />
      </Field>
      <div className="sm:col-span-2">
        <Field id="csd-password" label="Contraseña de la llave privada" error={errors.password?.message}>
          <Input id="csd-password" type="password" autoComplete="new-password" {...register('password', { required: 'Escribe la contraseña' })} />
        </Field>
      </div>
      <p className="text-sm text-muted-foreground sm:col-span-2">Se manda a Facturapi y no se guarda aquí.</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Subiendo…' : 'Subir certificado'}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Volver
          </Button>
        ) : null}
      </div>
    </form>
  )
}
