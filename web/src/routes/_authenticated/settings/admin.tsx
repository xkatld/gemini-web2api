import { createFileRoute } from '@tanstack/react-router'
import { AdminSettings } from '@/features/settings/admin'

export const Route = createFileRoute('/_authenticated/settings/admin')({
  component: AdminSettings,
})
