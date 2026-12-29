import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataList, rowLinkClass } from './data-list'

afterEach(cleanup)

type Row = { id: string; name: string }
const rows: Row[] = [{ id: '1', name: 'Filtro' }, { id: '2', name: 'Bujía' }]

describe('DataList', () => {
  it('es una tabla con sus encabezados, sin las columnas que no tocan', () => {
    render(
      <DataList
        label="Piezas"
        rows={rows}
        rowKey={(r) => r.id}
        empty="Nada"
        columns={[{ header: 'Nombre', slot: 'title', cell: (r) => r.name }, false, { header: 'Clave', slot: 'hidden', cell: (r) => r.id }]}
      />,
    )
    expect(screen.getByRole('table', { name: 'Piezas' })).toBeTruthy()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nombre', 'Clave'])
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })

  it('los botones del renglón no van dentro de lo que abre el renglón', () => {
    const open = vi.fn()
    const call = vi.fn()
    render(
      <DataList
        label="Piezas"
        rows={rows.slice(0, 1)}
        rowKey={(r) => r.id}
        empty="Nada"
        columns={[
          { header: 'Nombre', slot: 'title', cell: (r) => <button type="button" className={rowLinkClass} onClick={open}>{r.name}</button> },
          { header: 'Acciones', hideHeader: true, slot: 'action', cell: () => <button type="button" onClick={call}>Llamar</button> },
        ]}
      />,
    )
    const button = screen.getByRole('button', { name: 'Llamar' })
    expect(button.parentElement?.closest('a, button')).toBeNull()
    fireEvent.click(button)
    expect(call).toHaveBeenCalledOnce()
    expect(open).not.toHaveBeenCalled()
  })

  it('dice si está cargando, si falló o si no hay nada', () => {
    const props = { label: 'Piezas', rowKey: (r: Row) => r.id, empty: <p>Todavía no hay piezas</p>, columns: [{ header: 'Nombre', slot: 'title' as const, cell: (r: Row) => r.name }] }
    const { rerender } = render(<DataList {...props} rows={undefined} status="pending" />)
    expect(screen.getByText('Cargando…')).toBeTruthy()
    rerender(<DataList {...props} rows={undefined} status="error" errorMessage="No se pudo" />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo')
    rerender(<DataList {...props} rows={[]} />)
    expect(screen.getByText('Todavía no hay piezas')).toBeTruthy()
  })
})
