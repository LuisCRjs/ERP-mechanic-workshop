import { z } from 'zod'
import { optionalText } from './fields.ts'
import { orderStatusSchema } from './orders.ts'
import { itemKindSchema, laborModeSchema } from './quotes.ts'

/*
 * Lo que el mecánico registra mientras trabaja: tiempo y pausas, tareas hechas,
 * lista de revisión y fotos. Es interno del taller: no sale en el PDF.
 */

// --- Tiempo ---

/** Motivos de pausa que elige el mecánico. */
export const PAUSE_REASONS = ['waiting_part', 'waiting_customer', 'other_job', 'break', 'end_of_day', 'other'] as const
/** Cómo terminó un periodo de trabajo: una pausa, o algo que lo detuvo solo. */
export const WORK_STOPS = [...PAUSE_REASONS, 'switched', 'finished', 'moved'] as const
export type WorkStop = (typeof WORK_STOPS)[number]
export const WORK_STOP_LABELS: Record<WorkStop, string> = {
  waiting_part: 'Espera una pieza',
  waiting_customer: 'Espera al cliente',
  other_job: 'Atiende otra cosa',
  break: 'Comida o descanso',
  end_of_day: 'Fin del día',
  other: 'Otro motivo',
  switched: 'Empezó a trabajar en otra orden',
  finished: 'Trabajo terminado',
  moved: 'La orden cambió de estado o de mecánico',
}

export const pauseWorkSchema = z
  .object({
    reason: z.enum(PAUSE_REASONS, 'Elige un motivo'),
    note: optionalText(500),
    /** Solo si se quedó corriendo desde otro día: a qué hora dejó de trabajar. */
    stoppedAt: z.iso.datetime({ offset: true, error: 'Indica a qué hora dejaste de trabajar' }).nullish(),
  })
  .refine((v) => v.reason !== 'other' || v.note, { path: ['note'], message: 'Escribe el motivo' })
export type PauseWorkInput = z.output<typeof pauseWorkSchema>

export const workTimerSchema = z.object({
  /** Desde cuándo trabaja en ella sin parar; null si no está trabajando ahora. */
  runningSince: z.coerce.date().nullable(),
  /** Segundos de los periodos ya terminados (sin el actual). */
  workedSeconds: z.number().int(),
  /** Se quedó corriendo desde otro día: hay que decir a qué hora paró. */
  stale: z.boolean(),
  /** Por qué se detuvo la última vez; null si está trabajando o no ha empezado. */
  stop: z.object({ reason: z.enum(WORK_STOPS), note: z.string().nullable(), at: z.coerce.date() }).nullable(),
})
export type WorkTimer = z.infer<typeof workTimerSchema>

/** Segundos trabajados hasta `now`, con el periodo actual. */
export const workedSeconds = (t: WorkTimer, now: Date) =>
  t.workedSeconds + (t.runningSince ? Math.max(0, Math.floor((now.getTime() - t.runningSince.getTime()) / 1000)) : 0)

/** "1 h 20 min" */
export function formatWorked(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`
}

// --- Lista de revisión ---

export const INSPECTION_AREAS = [
  {
    label: 'Frenos',
    points: { brakes_front: 'Frenos delanteros', brakes_rear: 'Frenos traseros', brake_fluid: 'Líquido de frenos', parking_brake: 'Freno de mano' },
  },
  {
    label: 'Llantas y suspensión',
    points: { tires: 'Llantas', spare_tire: 'Llanta de refacción', shocks: 'Amortiguadores', steering: 'Dirección y rótulas' },
  },
  {
    label: 'Motor y niveles',
    points: {
      engine_oil: 'Aceite de motor',
      coolant: 'Anticongelante',
      transmission: 'Transmisión',
      belts_hoses: 'Bandas y mangueras',
      air_filter: 'Filtro de aire',
      leaks: 'Fugas',
    },
  },
  {
    label: 'Eléctrico y luces',
    points: { battery: 'Batería', alternator: 'Alternador', lights: 'Luces', dashboard: 'Testigos del tablero' },
  },
  {
    label: 'Otros',
    points: { wipers: 'Limpiaparabrisas', ac: 'Aire acondicionado', exhaust: 'Escape' },
  },
] as const

export const INSPECTION_LABELS: Record<string, string> = Object.assign({}, ...INSPECTION_AREAS.map((a) => a.points))
export const INSPECTION_POINTS = Object.keys(INSPECTION_LABELS)

export const INSPECTION_RESULTS = ['good', 'soon', 'urgent'] as const
export type InspectionResult = (typeof INSPECTION_RESULTS)[number]
export const INSPECTION_RESULT_LABELS: Record<InspectionResult, string> = { good: 'Bien', soon: 'Pronto', urgent: 'Urgente' }

export const inspectionPointParam = z.string().refine((p) => INSPECTION_POINTS.includes(p), 'Punto de revisión inválido')
/** null = sin revisar. */
export const inspectionInputSchema = z.object({ result: z.enum(INSPECTION_RESULTS).nullable(), note: optionalText(300) })
export type InspectionInput = z.output<typeof inspectionInputSchema>
export const inspectionEntrySchema = z.object({
  point: z.string(),
  result: z.enum(INSPECTION_RESULTS),
  note: z.string().nullable(),
})
export type InspectionEntry = z.infer<typeof inspectionEntrySchema>

// --- Fotos ---

export const PHOTO_STAGES = ['problem', 'done'] as const
export type PhotoStage = (typeof PHOTO_STAGES)[number]
export const PHOTO_STAGE_LABELS: Record<PhotoStage, string> = { problem: 'Falla', done: 'Trabajo terminado' }
/** El navegador las reduce antes de subirlas; esto es solo el tope. */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const PHOTOS_PER_ORDER = 40
export const photoUploadSchema = z.object({ stage: z.enum(PHOTO_STAGES) })
export const orderPhotoSchema = z.object({
  id: z.uuid(),
  stage: z.enum(PHOTO_STAGES),
  author: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
})
export type OrderPhoto = z.infer<typeof orderPhotoSchema>

// --- Tareas ---

export const taskDoneSchema = z.object({ done: z.boolean() })
export const workTaskSchema = z.object({ id: z.uuid(), description: z.string(), done: z.boolean() })

/** Lo que ve el mostrador en la pestaña Trabajo. */
export const orderWorkSchema = z.object({
  timer: workTimerSchema,
  tasks: workTaskSchema.array(),
  inspection: inspectionEntrySchema.array(),
  photos: orderPhotoSchema.array(),
})
export type OrderWork = z.infer<typeof orderWorkSchema>

/** Orden en proceso en el tablero de Inicio: en qué va cada mecánico. */
export const floorOrderSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  vehicle: z.object({ make: z.string(), model: z.string(), year: z.number().int().nullable(), plates: z.string().nullable() }),
  mechanic: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  timer: workTimerSchema,
  tasksDone: z.number().int(),
  tasksTotal: z.number().int(),
})
export type FloorOrder = z.infer<typeof floorOrderSchema>

// --- Historial del vehículo ---

/** Una visita anterior del vehículo, sin precios ni datos del cliente. */
export const vehicleVisitSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: orderStatusSchema,
  date: z.coerce.date(),
  mileage: z.number().int(),
  reason: z.string().nullable(),
  diagnosis: z.string().nullable(),
  items: z
    .object({ kind: itemKindSchema, laborMode: laborModeSchema.nullable(), description: z.string(), quantity: z.string() })
    .array(),
  /** Lo que se marcó como pronto o urgente en esa visita. */
  warnings: inspectionEntrySchema.array(),
})
export type VehicleVisit = z.infer<typeof vehicleVisitSchema>
