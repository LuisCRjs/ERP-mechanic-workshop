import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@/features/auth/route-guard'
import { usersQueryOptions } from '@/features/users/api'
import { UsersPage } from '@/features/users/users-page'

export const Route = createFileRoute('/_app/users')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'users.manage'),
  loader: ({ context }) => context.queryClient.ensureQueryData(usersQueryOptions),
  component: UsersPage,
})
