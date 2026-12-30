import { describe, expect, it } from 'vitest'
import { FAKE_CER, FAKE_KEY } from '../../../test/fake-csd.ts'
import { checkCsd } from './certificate.ts'

const files = { cer: FAKE_CER, key: FAKE_KEY, password: 'x' }
const now = new Date('2027-01-01T00:00:00Z')

describe('checkCsd', () => {
  it('acepta el del taller, y si el taller no ha puesto su RFC', () => {
    expect(() => checkCsd(files, 'CACX7605101P8', now)).not.toThrow()
    expect(() => checkCsd(files, null, now)).not.toThrow()
  })

  it.each([
    ['falta el certificado', { cer: Buffer.alloc(0) }, 'Elige el archivo .cer'],
    ['falta la llave', { key: Buffer.alloc(0) }, 'Elige el archivo .key'],
    ['falta la contraseña', { password: '' }, 'Escribe la contraseña'],
    ['no es un certificado', { cer: FAKE_KEY }, 'Ese archivo no es un certificado del SAT'],
  ])('%s', (_, change, message) => {
    expect(() => checkCsd({ ...files, ...change }, null, now)).toThrow(message)
  })

  it('rechaza el de otra empresa y el vencido', () => {
    expect(() => checkCsd(files, 'URE180429TM6', now)).toThrow('Ese certificado es de CACX7605101P8 y el taller es URE180429TM6')
    expect(() => checkCsd(files, null, new Date('2200-01-01'))).toThrow('Ese certificado ya venció')
  })
})
