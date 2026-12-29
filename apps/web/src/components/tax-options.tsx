import { CFDI_USE_LABELS, type CfdiUse, regimesFor, TAX_REGIME_LABELS, type TaxRegime, usesFor } from '@erp/shared'

/** Regímenes que puede tener ese RFC; el ya elegido no se quita aunque no le toque. */
export function TaxRegimeOptions({ rfc, value }: { rfc: unknown; value: unknown }) {
  const regimes = regimesFor(typeof rfc === 'string' ? rfc : null)
  const chosen = value as TaxRegime
  return (value && !regimes.includes(chosen) ? [chosen, ...regimes] : regimes).map((r) => (
    <option key={r} value={r}>
      {r} {TAX_REGIME_LABELS[r]}
    </option>
  ))
}

/** Para qué usa la factura quien tiene ese régimen. */
export function CfdiUseOptions({ regime, value }: { regime: unknown; value: unknown }) {
  const uses = usesFor((regime || null) as TaxRegime | null)
  const chosen = value as CfdiUse
  return (value && !uses.includes(chosen) ? [chosen, ...uses] : uses).map((u) => (
    <option key={u} value={u}>
      {u} {CFDI_USE_LABELS[u]}
    </option>
  ))
}
