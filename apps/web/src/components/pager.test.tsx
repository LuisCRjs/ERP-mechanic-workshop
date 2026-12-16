import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Pager, pageItems } from './pager'

afterEach(cleanup)

describe('pageItems', () => {
  it('con pocas páginas las muestra todas', () => {
    expect(pageItems(1, 1)).toEqual([1])
    expect(pageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('en medio: primera, vecinas de la actual y última', () => {
    expect(pageItems(6, 48)).toEqual([1, 'gap', 5, 6, 7, 'gap', 48])
  })

  it('en las orillas muestra 5 seguidas', () => {
    expect(pageItems(1, 48)).toEqual([1, 2, 3, 4, 5, 'gap', 48])
    expect(pageItems(3, 48)).toEqual([1, 2, 3, 4, 5, 'gap', 48])
    expect(pageItems(48, 48)).toEqual([1, 'gap', 44, 45, 46, 47, 48])
    expect(pageItems(46, 48)).toEqual([1, 'gap', 44, 45, 46, 47, 48])
  })
})

describe('Pager', () => {
  it('muestra el rango y cambia de página', () => {
    const onPage = vi.fn()
    render(<Pager total={950} page={6} perPage={20} noun={['orden', 'órdenes']} onPage={onPage} />)
    expect(screen.getByText('101–120 de 950 órdenes')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Página 6' }).getAttribute('aria-current')).toBe('page')

    fireEvent.click(screen.getByRole('button', { name: 'Página 48' }))
    expect(onPage).toHaveBeenLastCalledWith(48)
    fireEvent.click(screen.getByRole('button', { name: 'Primera página' }))
    expect(onPage).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(onPage).toHaveBeenLastCalledWith(7)
  })

  it('una sola página: solo el total, sin botones', () => {
    render(<Pager total={5} page={1} perPage={20} noun={['orden', 'órdenes']} onPage={() => {}} />)
    expect(screen.getByText('5 órdenes')).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).toBeNull()
  })

  it('elige filas por página cuando hay más de las mínimas', () => {
    const onPerPage = vi.fn()
    render(
      <Pager
        total={950}
        page={1}
        perPage={20}
        noun={['orden', 'órdenes']}
        onPage={() => {}}
        perPageOptions={[20, 50, 100]}
        onPerPage={onPerPage}
      />,
    )
    fireEvent.change(screen.getByLabelText('Filas por página'), { target: { value: '50' } })
    expect(onPerPage).toHaveBeenCalledWith(50)
  })
})
