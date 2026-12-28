import { createFileRoute } from '@tanstack/react-router'
import { PackagesPage } from '@/features/services/packages-page'

export const Route = createFileRoute('/_app/packages')({ component: PackagesPage })
