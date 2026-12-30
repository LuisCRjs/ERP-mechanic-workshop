import { LOGO_MAX_BYTES, LOGO_TYPES } from '@erp/shared'

const MAX_SIDE = 1600
/** Sobra para imprimirlo nítido en los PDFs. */
const LOGO_SIDE = 1200

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo leer la imagen'))), type, quality),
  )

/** Reduce la foto del celular (varios MB) a un JPG ligero, ya con la orientación correcta. */
export async function resizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return toBlob(canvas, 'image/jpeg', 0.82)
}

/**
 * El logo como lo aceptan los PDFs: PNG o JPG de máximo 1 MB. El que ya cumple va
 * tal cual; los demás (muy pesados, WebP, SVG) se convierten. Falla si no es una imagen.
 */
export async function prepareLogo(file: File): Promise<Blob> {
  if ((LOGO_TYPES as readonly string[]).includes(file.type) && file.size <= LOGO_MAX_BYTES) return file
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height) throw new Error('La imagen no dice su tamaño')
    // Un SVG se puede agrandar sin perder calidad; los demás solo se reducen.
    const fit = LOGO_SIDE / Math.max(width, height)
    const scale = file.type === 'image/svg+xml' ? fit : Math.min(1, fit)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await toBlob(canvas, 'image/png')
    if (png.size <= LOGO_MAX_BYTES) return png
    // JPG no tiene transparencia: sin esto, el fondo saldría negro.
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return await toBlob(canvas, 'image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}
