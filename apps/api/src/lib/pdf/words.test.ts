import { expect, it } from 'vitest'
import { amountInWords } from './words.ts'

it.each([
  ['1645.00', 'UN MIL SEISCIENTOS CUARENTA Y CINCO PESOS 00/100 MXN'],
  ['582.56', 'QUINIENTOS OCHENTA Y DOS PESOS 56/100 MXN'],
  ['0.50', 'CERO PESOS 50/100 MXN'],
  ['1.00', 'UN PESO 00/100 MXN'],
  ['100.00', 'CIEN PESOS 00/100 MXN'],
  ['116.05', 'CIENTO DIECISÉIS PESOS 05/100 MXN'],
  ['21000.00', 'VEINTIÚN MIL PESOS 00/100 MXN'],
  ['18030.10', 'DIECIOCHO MIL TREINTA PESOS 10/100 MXN'],
  ['1000000.00', 'UN MILLÓN DE PESOS 00/100 MXN'],
  ['2350001.00', 'DOS MILLONES TRESCIENTOS CINCUENTA MIL UN PESOS 00/100 MXN'],
])('%s', (amount, words) => {
  expect(amountInWords(amount)).toBe(words)
})
