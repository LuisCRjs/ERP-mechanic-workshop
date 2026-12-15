import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Los tests *.int.test.ts usan una base Postgres real (erp_test), recreada en cada corrida.
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
  },
})
