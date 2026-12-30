import type { Workshop } from '@erp/shared'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import { prepareLogo } from '@/lib/resize-image'
import { renderWithRouter } from '@/test/render-with-router'
import { WorkshopPage } from './workshop-page'
import type { WorkshopTab } from './workshop-tabs'

// jsdom no dibuja imágenes: la conversión se prueba en el navegador.
vi.mock('@/lib/resize-image', () => ({ prepareLogo: vi.fn() }))

const workshop = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Taller Principal',
  address: null,
  phone: null,
  email: null,
  rfc: null,
  legalName: null,
  taxRegime: null,
  postalCode: null,
  laborRate: '450.00',
  quoteValidityDays: 15,
  quoteTerms: null,
  logoUpdatedAt: null,
  brandColor: null,
} as Workshop

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const show = (tab: WorkshopTab) => renderWithRouter(<WorkshopPage workshop={workshop} tab={tab} onTab={() => {}} />)

describe('Taller', () => {
  it('cada pestaña enseña solo lo suyo', async () => {
    show('details')
    expect(await screen.findByLabelText('Nombre')).toBeTruthy()
    expect(screen.queryByText('Color del taller')).toBeNull()
    expect(screen.queryByText('Plantilla')).toBeNull()
  })

  it('Guardar datos se prende al cambiar algo y Descartar lo regresa', async () => {
    show('details')
    const save = await screen.findByRole('button', { name: 'Guardar datos' })
    expect(save.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Otro' } })
    await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false))
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Taller Principal')
  })

  it('guarda el color elegido', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...workshop, brandColor: '#2563eb' } })
    show('appearance')
    fireEvent.click(await screen.findByRole('radio', { name: 'Azul' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar color' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/workshop/appearance', { brandColor: '#2563eb' }))
  })

  it('el logo se ajusta antes de subirlo; si no es una imagen, lo dice y ahí se queda', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...workshop, logoUpdatedAt: new Date() } })
    show('appearance')
    const input = await screen.findByLabelText('Archivo del logo')
    vi.mocked(prepareLogo).mockRejectedValueOnce(new Error('no es imagen'))
    fireEvent.change(input, { target: { files: [new File(['x'], 'logo.pdf')] } })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo leer esa imagen: prueba con un PNG o JPG.')
    expect(put).not.toHaveBeenCalled()

    const png = new Blob(['png'], { type: 'image/png' })
    vi.mocked(prepareLogo).mockResolvedValueOnce(png)
    fireEvent.change(input, { target: { files: [new File(['x'], 'logo.webp')] } })
    await waitFor(() => expect(put).toHaveBeenCalledWith('/workshop/logo', png, { headers: { 'content-type': 'image/png' } }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('importar dice cuántos entraron, cuántos ya estaban y qué falló', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { imported: 1, skipped: [{ row: 3, message: 'Ya existe' }], warnings: [], errors: [{ row: 4, message: 'Teléfono inválido' }] },
    })
    show('import')
    const row = await screen.findByRole('region', { name: 'Clientes' })
    const { CUSTOMER_IMPORT_COLUMNS } = await import('@erp/shared')
    const file = new File([`${CUSTOMER_IMPORT_COLUMNS.name}\nJuan\n`], 'clientes.csv')
    fireEvent.change(within(row).getByLabelText('Archivo: Clientes'), { target: { files: [file] } })
    expect(await within(row).findByText('1 cliente agregado. 1 ya estaba.')).toBeTruthy()
    expect(within(row).getByText('1 renglón con error')).toBeTruthy()
  })

  it('un archivo que no es la plantilla no se sube', async () => {
    const post = vi.spyOn(api, 'post')
    show('import')
    const row = await screen.findByRole('region', { name: 'Clientes' })
    fireEvent.change(within(row).getByLabelText('Archivo: Clientes'), { target: { files: [new File(['otra,cosa\n1,2\n'], 'x.csv')] } })
    expect(await within(row).findByText(/Falta la columna/)).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
  })
})
