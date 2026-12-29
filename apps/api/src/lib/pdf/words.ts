const UNITS = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE']
const TENS = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA']
const HUNDREDS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS']

function below100(n: number): string {
  if (n < 16) return UNITS[n]!
  if (n < 20) return n === 16 ? 'DIECISÉIS' : `DIECI${UNITS[n - 10]}`
  if (n === 20) return 'VEINTE'
  if (n < 30) return { 21: 'VEINTIÚN', 22: 'VEINTIDÓS', 23: 'VEINTITRÉS', 26: 'VEINTISÉIS' }[n] ?? `VEINTI${UNITS[n - 20]}`
  return [TENS[Math.floor(n / 10)], UNITS[n % 10]].filter(Boolean).join(' Y ')
}

function below1000(n: number): string {
  if (n === 100) return 'CIEN'
  return [HUNDREDS[Math.floor(n / 100)], below100(n % 100)].filter(Boolean).join(' ')
}

/** Importe con letra, como va en los documentos: "1645.00" → "UN MIL SEISCIENTOS CUARENTA Y CINCO PESOS 00/100 MXN". */
export function amountInWords(amount: string): string {
  const [whole = '0', cents = ''] = amount.replace('-', '').split('.')
  const n = Number(whole)
  const millions = Math.floor(n / 1_000_000)
  const thousands = Math.floor(n / 1000) % 1000
  const words = [
    millions ? `${millions === 1 ? 'UN MILLÓN' : `${integerInWords(millions)} MILLONES`}` : '',
    thousands ? `${below1000(thousands)} MIL` : '',
    below1000(n % 1000),
  ].filter(Boolean)
  // "UN MILLÓN DE PESOS", pero "UN MILLÓN CIEN MIL PESOS".
  const of = millions && n % 1_000_000 === 0 ? ' DE' : ''
  return `${words.join(' ') || 'CERO'}${of} ${n === 1 ? 'PESO' : 'PESOS'} ${cents.padEnd(2, '0')}/100 MXN`
}

const integerInWords = (n: number) => [n >= 1000 ? `${below1000(Math.floor(n / 1000))} MIL` : '', below1000(n % 1000)].filter(Boolean).join(' ')
