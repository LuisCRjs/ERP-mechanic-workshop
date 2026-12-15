import { prepararBaseDePruebas } from '@erp/db/testing'

export default async function setup() {
  process.env.DATABASE_URL_TEST ??= 'postgres://erp:erp@localhost:5432/erp_test'
  await prepararBaseDePruebas(process.env.DATABASE_URL_TEST)
}
