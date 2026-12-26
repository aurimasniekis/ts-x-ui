import { Button, Card, HStack } from '@aurimasniekis/ts-x-ui'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: () => (
    <Page>
      <Page.Header title="Consumer" />
      <Card title="Card">
        <HStack>
          <Button variant="primary">Primary</Button>
          <Button variant="brand">Brand</Button>
          {/* @ts-expect-error -- unknown variants are refused */}
          <Button variant="nope">Nope</Button>
        </HStack>
      </Card>
    </Page>
  ),
})
