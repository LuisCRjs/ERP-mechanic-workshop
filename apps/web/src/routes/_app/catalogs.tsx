import { createFileRoute } from '@tanstack/react-router'
import { CatalogsPage } from '@/features/inventory/catalogs-page'
import { requireInventoryEditor } from '@/features/inventory/route-guard'

export const Route = createFileRoute('/_app/catalogs')({
  beforeLoad: ({ context }) => requireInventoryEditor(context.user),
  component: CatalogsPage,
})
