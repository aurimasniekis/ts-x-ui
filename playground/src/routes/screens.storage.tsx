import * as React from 'react'
import { Notice, Button, Card, formatBytes, Input } from '@aurimasniekis/ts-x-ui'
import { ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { Donut } from '@aurimasniekis/ts-x-ui/charts'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { AccessProvider } from '@aurimasniekis/ts-x-ui/permissions'
import { CleanupDialog, StoragePage, storageQuery, type CleanupDialogProps } from '@aurimasniekis/ts-x-ui/storage'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

const category = (id: string, label: string, count: number, bytes: number, cleanable = true) => ({ id, label, description: `${label} of all cameras.`, count, bytes, oldest_at: '2025-09-01T08:00:00Z', cleanable })
const report = {
  database: { size_bytes: 48_000_000, wal_bytes: 1_200_000 },
  disk: { total_bytes: 2_000_000_000_000, free_bytes: 420_000_000_000 },
  categories: [category('recordings', 'Recordings', 18_240, 1_300_000_000_000), category('clips', 'Clips', 812, 210_000_000_000), category('events', 'Events', 90_112, 31_000_000, false)],
  checked_at: '2026-01-06T09:00:00Z',
}
mock('GET /storage', () => report)
mock('POST /storage/:id/cleanup', (_, init) => ({ ...(JSON.parse(String(init?.body)) as object), count: 1204, bytes: 86_000_000_000 }))

/**
 * The built-in storage page with an application's own ideas: a chart in place
 * of the usage numbers, an extra action, and a cleanup that wants a word typed.
 */
export const Route = createFileRoute('/screens/storage')({
  component: () => (
    <ApiProvider client={mockClient}>
      <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
        <Page className="py-10">
          <StoragePage
            title="Recordings and disk"
            description="A storage page changed by its application."
            before={<Notice tone="info" title="The archive runs every night at 02:00." />}
            sections={{ usage: <Shares /> }}
            categoryActions={(c, own) => (
              <>
                {c.id === 'recordings' && <Button size="sm">Archive now</Button>}
                {own}
              </>
            )}
            renderCleanup={(o) => <CarefulCleanup {...o} />}
          />
        </Page>
      </AccessProvider>
    </ApiProvider>
  ),
})

function Shares() {
  const q = useQuery(storageQuery(mockClient))
  const items = (q.data?.categories ?? []).map((c) => ({ id: c.id, label: c.label, value: c.bytes }))
  return (
    <Card title="Who uses the disk">
      <Donut label="Disk by kind of data" data={items} format={formatBytes} />
    </Card>
  )
}

function CarefulCleanup(props: CleanupDialogProps) {
  const [word, setWord] = React.useState('')
  const wanted = props.category.label
  return (
    <CleanupDialog {...props} confirmed={word === wanted}>
      <Input aria-label={`Type ${wanted} to confirm`} placeholder={`Type ${wanted} to confirm`} value={word} onChange={(e) => setWord(e.target.value)} />
    </CleanupDialog>
  )
}
