import { createFileRoute, redirect } from '@tanstack/react-router'
import { usuariosQueryOptions } from '@/features/usuarios/api'
import { UsuariosPage } from '@/features/usuarios/usuarios-page'

export const Route = createFileRoute('/_app/usuarios')({
  beforeLoad: ({ context }) => {
    if (context.usuario.role !== 'admin') throw redirect({ to: '/' })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(usuariosQueryOptions),
  component: UsuariosPage,
})
