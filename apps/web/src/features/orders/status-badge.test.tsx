import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { OrderStatusBadge } from './status-badge'

afterEach(cleanup)

it('la cotización dice a quién le toca', () => {
  const { rerender } = render(<OrderStatusBadge status="quote" quoteSentAt={null} />)
  expect(screen.getByText('Por cotizar')).toBeTruthy()
  rerender(<OrderStatusBadge status="quote" quoteSentAt={new Date()} />)
  expect(screen.getByText('Espera al cliente')).toBeTruthy()
  // El mecánico no sabe si ya se envió.
  rerender(<OrderStatusBadge status="quote" />)
  expect(screen.getByText('Cotización')).toBeTruthy()
})
