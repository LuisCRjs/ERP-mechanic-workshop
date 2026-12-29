import { z } from 'zod'

const list = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []))

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    APP_VERSION: z.string().default('dev'),
    /** Secreto para firmar sesiones. Generar con `openssl rand -base64 32`. */
    BETTER_AUTH_SECRET: z.string().min(32, 'Debe tener al menos 32 caracteres'),
    /** URL pública desde la que el navegador usa la app (ej. http://localhost:5173). */
    BETTER_AUTH_URL: z.url(),
    /** Orígenes extra permitidos, separados por comas. */
    TRUSTED_ORIGINS: list,
    /** Primer administrador: se crea al arrancar solo si el taller no tiene ninguno. */
    ADMIN_EMAIL: z.email().optional(),
    ADMIN_PASSWORD: z.string().min(8).optional(),
    ADMIN_NAME: z.string().default('Administrador'),
    /** IA para leer facturas y proponer refacciones. Sin clave, el ERP funciona sin propuestas. */
    ANTHROPIC_API_KEY: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    /** Qué IA usar si hay más de una clave; sin esto, la que tenga clave (Claude si están las dos). */
    AI_PROVIDER: z.enum(['anthropic', 'gemini']).optional(),
    /** Modelo; sin esto, el predeterminado del proveedor (claude-haiku-5-5 o gemini-3.5-flash-lite). */
    AI_MODEL: z.string().optional(),
    /** Solo desarrollo: carpeta con respuestas grabadas de la IA, para probar sin clave. */
    AI_REPLAY_DIR: z.string().optional(),
    /** Clave secreta de Facturapi para timbrar facturas (la de prueba no llega al SAT). Sin ella no se factura. */
    FACTURAPI_KEY: z.string().optional(),
    /** Correo para mandar facturas (Amazon SES, Gmail…): smtps://usuario:clave@servidor:465. Sin él no se manda. */
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    /** Dirección que manda los correos; con SES, de un dominio verificado. */
    MAIL_FROM: z.email().optional(),
    /** Fotos de las órdenes: bucket de S3 (con las credenciales AWS_*) o, sin bucket, una carpeta. */
    PHOTOS_BUCKET: z.string().optional(),
    AWS_REGION: z.string().default('us-east-1'),
    PHOTOS_DIR: z.string().optional(),
  })
  .refine((e) => !e.ADMIN_EMAIL === !e.ADMIN_PASSWORD, {
    message: 'ADMIN_EMAIL y ADMIN_PASSWORD van juntos',
    path: ['ADMIN_PASSWORD'],
  })
  .refine((e) => !e.SMTP_URL === !e.MAIL_FROM, { message: 'SMTP_URL y MAIL_FROM van juntos', path: ['MAIL_FROM'] })

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Una variable vacía (p. ej. `ADMIN_EMAIL=` en docker compose) cuenta como no definida.
  const defined = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''))
  const result = envSchema.safeParse(defined)
  if (!result.success) {
    console.error('Variables de entorno inválidas:\n' + z.prettifyError(result.error))
    process.exit(1)
  }
  return result.data
}
