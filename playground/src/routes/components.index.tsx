import { createFileRoute, redirect } from '@tanstack/react-router'

// There is no list of components: the navigation beside every page is it.
export const Route = createFileRoute('/components/')({
  beforeLoad: () => {
    throw redirect({ to: '/' })
  },
})
