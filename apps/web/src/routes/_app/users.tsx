import { createFileRoute, redirect } from '@tanstack/react-router'
import { usersQueryOptions } from '@/features/users/api'
import { UsersPage } from '@/features/users/users-page'

export const Route = createFileRoute('/_app/users')({
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'admin') throw redirect({ to: '/' })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(usersQueryOptions),
  component: UsersPage,
})
