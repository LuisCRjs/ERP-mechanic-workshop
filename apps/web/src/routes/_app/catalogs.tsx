import { createFileRoute } from '@tanstack/react-router'
import { CatalogsPage } from '@/features/inventory/catalogs-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/catalogs')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'inventory.edit', '/parts'),
  component: CatalogsPage,
})
