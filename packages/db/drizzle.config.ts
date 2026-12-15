import { defineConfig } from 'drizzle-kit'

process.loadEnvFile?.('../../.env')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://erp:erp@localhost:5432/erp',
  },
  casing: 'snake_case',
  strict: true,
  verbose: true,
})
