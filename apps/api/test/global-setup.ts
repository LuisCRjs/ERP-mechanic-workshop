import { prepareTestDatabase } from '@erp/db/testing'

export default async function setup() {
  process.env.DATABASE_URL_TEST ??= 'postgres://erp:erp@localhost:5432/erp_test'
  await prepareTestDatabase(process.env.DATABASE_URL_TEST)
}
