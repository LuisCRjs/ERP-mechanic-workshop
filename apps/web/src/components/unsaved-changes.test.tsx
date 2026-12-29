import { createMemoryHistory, createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider, useNavigate } from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Field } from './field'
import { ErrorSummary } from './form-actions'
import { MoreFields } from './form-page'
import { useCloseGuard, useConfirmLeave, useUnsavedChanges } from './unsaved-changes'

afterEach(cleanup)

const logout = vi.fn()

function Capture() {
  const { register, formState, handleSubmit } = useForm({ defaultValues: { name: '' } })
  const { isDirty } = formState
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty)
  const navigate = useNavigate()
  const save = handleSubmit(async () => {
    allowLeaving()
    await navigate({ to: '/other' as never })
  })
  return (
    <form onSubmit={save}>
      <input aria-label="Nombre" {...register('name')} />
      <button type="submit">Guardar</button>
      {leaveDialog}
    </form>
  )
}

function Shell() {
  const { run, leaveDialog } = useConfirmLeave(logout)
  return (
    <>
      <Link to={'/other' as never}>Menú</Link>
      <button type="button" onClick={run}>
        Cerrar sesión
      </button>
      {leaveDialog}
      <Outlet />
    </>
  )
}

function show() {
  const root = createRootRoute({ component: Shell })
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/form', component: Capture }),
    createRoute({ getParentRoute: () => root, path: '/other', component: () => <p>Otra pantalla</p> }),
  ])
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/form'] }) })
  render(<RouterProvider router={router as never} />)
}

const write = async () => fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Balata' } })

describe('salir sin guardar', () => {
  it('sin cambios no pregunta', async () => {
    show()
    await screen.findByLabelText('Nombre')
    fireEvent.click(screen.getByRole('link', { name: 'Menú' }))
    expect(await screen.findByText('Otra pantalla')).toBeTruthy()
  })

  it('con cambios pregunta; "Seguir aquí" conserva lo escrito y "Salir sin guardar" sale', async () => {
    show()
    await write()
    fireEvent.click(screen.getByText('Menú'))
    const stay = await screen.findByRole('button', { name: 'Seguir aquí' })
    await waitFor(() => expect(document.activeElement).toBe(stay))
    fireEvent.click(stay)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Balata')
    fireEvent.click(screen.getByText('Menú'))
    fireEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
    expect(await screen.findByText('Otra pantalla')).toBeTruthy()
  })

  it('guardar no pregunta', async () => {
    show()
    await write()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Otra pantalla')).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('cerrar sesión con cambios pregunta primero', async () => {
    logout.mockReset()
    show()
    await write()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const leave = await screen.findByRole('button', { name: 'Salir sin guardar' })
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(leave)
    expect(logout).toHaveBeenCalledOnce()
  })

  it('una ventana solo pregunta si hay algo escrito', async () => {
    const close = vi.fn()
    function Guarded({ dirty }: { dirty: boolean }) {
      const { requestClose, leaveDialog } = useCloseGuard(dirty, close)
      return (
        <>
          <button type="button" onClick={requestClose}>
            Cancelar
          </button>
          {leaveDialog}
        </>
      )
    }
    const { rerender } = render(<Guarded dirty />)
    fireEvent.click(screen.getByText('Cancelar'))
    fireEvent.click(await screen.findByRole('button', { name: 'Seguir aquí' }))
    expect(close).not.toHaveBeenCalled()
    rerender(<Guarded dirty={false} />)
    fireEvent.click(screen.getByText('Cancelar'))
    expect(close).toHaveBeenCalledOnce()
  })
})

describe('errores del formulario', () => {
  function Form() {
    const { register, handleSubmit, control, formState } = useForm({ defaultValues: { name: '', sat: '' }, shouldFocusError: false })
    const { errors } = formState
    return (
      <form onSubmit={handleSubmit(() => {})}>
        <Field id="name" label="Nombre" error={errors.name?.message}>
          <input id="name" {...register('name', { required: 'Escribe el nombre' })} />
        </Field>
        <MoreFields title="Más datos" summary="Claves" errors={errors.sat ? 1 : 0}>
          <Field id="sat" label="Clave SAT (opcional)" error={errors.sat?.message}>
            <input id="sat" {...register('sat', { required: 'Son 8 números' })} />
          </Field>
        </MoreFields>
        <ErrorSummary control={control} />
        <button type="submit">Guardar</button>
      </form>
    )
  }

  it('liga cada error a su campo, los resume y lleva el cursor al primero; abre la sección cerrada', async () => {
    render(<Form />)
    const sat = screen.getByLabelText(/Clave SAT/)
    expect(sat.closest('details')!.open).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    const summary = await screen.findByRole('alert')
    expect(summary.textContent).toBe('Revisa 2 datos: Nombre y Clave SAT')
    const name = screen.getByLabelText('Nombre')
    expect(document.activeElement).toBe(name)
    expect(document.getElementById(name.getAttribute('aria-describedby')!)!.textContent).toContain('Escribe el nombre')
    await waitFor(() => expect(sat.closest('details')!.open).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Clave SAT' }))
    expect(document.activeElement).toBe(sat)
    fireEvent.change(name, { target: { value: 'Balata' } })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Revisa 1 dato: Clave SAT'))
  })
})
