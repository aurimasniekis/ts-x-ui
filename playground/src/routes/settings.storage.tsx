import { StoragePage } from '@aurimasniekis/ts-x-ui/storage'
import { createFileRoute } from '@tanstack/react-router'

// The answers come from screens.storage.tsx.
export const Route = createFileRoute('/settings/storage')({ component: () => <StoragePage /> })
