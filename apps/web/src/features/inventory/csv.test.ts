import { describe, expect, it } from 'vitest'
import { parseCsv } from './csv'

describe('parseCsv', () => {
  it('lee CSV de Excel en español (punto y coma, comillas, BOM)', () => {
    const text = '﻿refaccion;marca;modelo\r\nGP-153;Nissan;"Tsuru; II"\r\n\r\n'
    expect(parseCsv(text)).toEqual([
      ['refaccion', 'marca', 'modelo'],
      ['GP-153', 'Nissan', 'Tsuru; II'],
    ])
  })

  it('lee CSV con comas y comillas escapadas', () => {
    expect(parseCsv('a,b\n"x ""y""",2')).toEqual([
      ['a', 'b'],
      ['x "y"', '2'],
    ])
  })
})
