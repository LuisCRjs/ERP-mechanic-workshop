import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from './login-form'

const signIn = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-client')>()),
  authClient: { signIn: { email: signIn } },
}))

afterEach(() => {
  cleanup()
  signIn.mockReset()
})

function fillForm(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('LoginForm', () => {
  it('valida con el esquema compartido antes de llamar al servidor', async () => {
    render(<LoginForm onSuccess={() => {}} />)
    fillForm('no-es-correo', '')
    expect(await screen.findByText('Correo inválido')).toBeTruthy()
    expect(screen.getByText('Escribe tu contraseña')).toBeTruthy()
    expect(signIn).not.toHaveBeenCalled()
  })

  it('normaliza el correo y llama a onSuccess si las credenciales son válidas', async () => {
    signIn.mockResolvedValue({ data: {}, error: null })
    const onSuccess = vi.fn()
    render(<LoginForm onSuccess={onSuccess} />)
    fillForm('  Admin@Taller.Local ', 'secreto123')
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(signIn).toHaveBeenCalledWith({ email: 'admin@taller.local', password: 'secreto123' })
  })

  it.each([
    [{ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 }, 'Correo o contraseña incorrectos'],
    [{ code: 'BANNED_USER', status: 403 }, 'Tu cuenta está desactivada. Habla con el administrador.'],
    [{ status: 429 }, 'Demasiados intentos. Espera un momento y vuelve a intentar.'],
  ])('muestra el error %o en español', async (error, message) => {
    signIn.mockResolvedValue({ data: null, error })
    const onSuccess = vi.fn()
    render(<LoginForm onSuccess={onSuccess} />)
    fillForm('a@b.com', 'x')
    expect(await screen.findByText(message)).toBeTruthy()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
