import { FUEL_LEVEL_LABELS, type Order } from '@erp/shared'

type Details = Pick<Order, 'fuelLevel' | 'belongings' | 'otherBelongings' | 'damageNotes'>

/** Resumen de una línea para la sección contraída: "Gasolina 1/2 · 3 objetos · con daños". */
export function receptionSummary({ fuelLevel, belongings, otherBelongings, damageNotes }: Details) {
  const objects = belongings.length + (otherBelongings ? 1 : 0)
  const parts = [
    fuelLevel ? `Gasolina ${FUEL_LEVEL_LABELS[fuelLevel]}` : null,
    objects ? (objects === 1 ? '1 objeto' : `${objects} objetos`) : null,
    damageNotes ? 'con daños anotados' : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Sin datos'
}
