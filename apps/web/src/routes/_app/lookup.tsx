import { createFileRoute } from '@tanstack/react-router'
import { LookupPage } from '@/features/inventory/lookup-page'

export const Route = createFileRoute('/_app/lookup')({ component: LookupPage })
