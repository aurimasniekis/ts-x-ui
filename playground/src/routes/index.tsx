import { Card, CodeBlock, Grid } from '@aurimasniekis/ts-x-ui'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { createFileRoute, Link } from '@tanstack/react-router'
import { groups, stories } from '../stories'

export const Route = createFileRoute('/')({
  component: () => (
    <Page>
      <Page.Header title="ts-x-ui" description="Components, theming and application modules for small self-hosted web applications." />
      <div className="mb-8">
        <CodeBlock caption="Install" language="shell" code="pnpm add @aurimasniekis/ts-x-ui" />
      </div>
      <Grid columns="15rem">
        {groups.map((g) => (
          <Card key={g} title={g} level={2}>
            <ul className="flex flex-col gap-1 text-[13px]">
              {stories
                .filter((s) => s.group === g)
                .map((s) => (
                  <li key={s.id}>
                    <Link to="/components/$id" params={{ id: s.id }} className="text-accent-fg hover:underline">
                      {s.title}
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        ))}
      </Grid>
    </Page>
  ),
})
