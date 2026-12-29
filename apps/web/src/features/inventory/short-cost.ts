/** "88.0000" → "88.00"; "12.3450" → "12.345": la base guarda cuatro decimales y aquí se escribe el costo. */
export const shortCost = (cost: string) => cost.replace(/(\.\d\d\d*?)0+$/, '$1')
