import { PHOTO_STAGE_LABELS, type PhotoStage, PHOTO_STAGES, type WorkOrderDetail } from '@erp/shared'
import { Camera } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { PhotoGrid } from '@/features/orders/work-tracking'
import { readApiError } from '@/lib/api'
import { resizeImage } from '@/lib/resize-image'
import { useAddPhoto, useDeletePhoto } from './api'

/** Fotos de la falla y del trabajo terminado, tomadas con el celular o elegidas de la galería. */
export function PhotosSection({ order, editable }: { order: WorkOrderDetail; editable: boolean }) {
  const me = useCurrentUser()
  const add = useAddPhoto(order.id)
  const remove = useDeletePhoto(order.id)
  const [progress, setProgress] = useState<string | null>(null)

  async function upload(stage: PhotoStage, files: File[]) {
    let saved = 0
    for (const [i, file] of files.entries()) {
      setProgress(files.length > 1 ? `Subiendo ${i + 1} de ${files.length}…` : 'Subiendo foto…')
      let data: Blob
      try {
        data = await resizeImage(file)
      } catch {
        toast.error(`No se pudo leer ${file.name}: usa una foto JPG o PNG`)
        continue
      }
      try {
        await add.mutateAsync({ stage, data })
        saved++
      } catch (err) {
        toast.error(`No se guardó ${file.name}: ${readApiError(err).message}`)
      }
    }
    setProgress(null)
    if (saved) toast.success(saved === 1 ? 'Foto guardada' : `${saved} fotos guardadas`)
  }

  return (
    <section aria-label="Fotos" className="grid gap-4">
      <h2 className="font-semibold">Fotos</h2>
      {order.photos.length ? (
        <PhotoGrid
          photos={order.photos}
          src={(p) => `/api/work/${order.id}/photos/${p.id}`}
          canDelete={(p) => editable && p.author.id === me.id}
          onDelete={remove.mutateAsync}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Todavía no hay fotos.</p>
      )}
      {editable ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {PHOTO_STAGES.map((stage) => (
            <Button key={stage} variant="outline" className="relative max-sm:h-11" disabled={!!progress} asChild>
              <label className={progress ? 'pointer-events-none opacity-50' : 'cursor-pointer'}>
                <Camera aria-hidden /> {stage === 'problem' ? 'Foto de la falla' : 'Foto del trabajo terminado'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  aria-label={`Agregar foto: ${PHOTO_STAGE_LABELS[stage]}`}
                  disabled={!!progress}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])]
                    e.target.value = ''
                    void upload(stage, files)
                  }}
                />
              </label>
            </Button>
          ))}
        </div>
      ) : null}
      {progress ? (
        <p role="status" className="text-sm text-muted-foreground">
          {progress}
        </p>
      ) : null}
    </section>
  )
}
