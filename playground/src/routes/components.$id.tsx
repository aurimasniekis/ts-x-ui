import { Badge } from '@aurimasniekis/ts-x-ui'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { stories } from '../stories'
import { StoryView } from '../story'

export const Route = createFileRoute('/components/$id')({
  loader: ({ params }) => {
    if (!stories.some((s) => s.id === params.id)) throw notFound()
  },
  component: function ComponentPage() {
    const { id } = Route.useParams()
    const s = stories.find((x) => x.id === id)!
    return (
      <Page wide>
        <Page.Header title={s.title} description={s.description} eyebrow={<Badge>{`@aurimasniekis/ts-x-ui${s.from ? `/${s.from}` : ''}`}</Badge>} />
        <StoryView key={s.id} story={s} />
      </Page>
    )
  },
})
