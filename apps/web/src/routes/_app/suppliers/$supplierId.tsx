import { createFileRoute } from '@tanstack/react-router'
import { supplierQueryOptions } from '@/features/suppliers/api'
import { requirePermission } from '@/features/auth/route-guard'
import { SupplierDetailPage } from '@/features/suppliers/supplier-detail-page'

export const Route = createFileRoute('/_app/suppliers/$supplierId')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'suppliers.use'),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(supplierQueryOptions(params.supplierId)),
  component: SupplierDetail,
  errorComponent: () => <p className="text-destructive">No se encontró el proveedor.</p>,
})

function SupplierDetail() {
  const { supplierId } = Route.useParams()
  return <SupplierDetailPage supplierId={supplierId} />
}
