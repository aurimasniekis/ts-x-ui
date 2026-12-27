import { ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { AccessProvider } from '@aurimasniekis/ts-x-ui/permissions'
import { PulseConnection, type PulseStatus } from '@aurimasniekis/ts-x-ui/pulse'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

const reason = 'no stream takes this subject'
let status: PulseStatus = {
  state: 'connected',
  url: 'tls://pulse.example.com:4222',
  client_id: 'app',
  since: '2026-01-06T07:00:00Z',
  pending: 13,
  published: 4210,
  dead: 0,
  last_error: reason,
  refused: { id: 'ev-1', subject: 'evt.app.recording.created', error: reason, since: '2026-01-06T09:12:00Z' },
}
mock('GET /pulse/status', () => status)
mock('POST /pulse/events/:id/give-up', () => (status = { ...status, pending: 0, published: 4222, dead: 1, last_error: undefined, refused: undefined }))

/** The connection to Pulse while it refuses an event. */
export const Route = createFileRoute('/screens/pulse')({
  component: () => (
    <ApiProvider client={mockClient}>
      <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
        <Page className="py-10">
          <PulseConnection />
        </Page>
      </AccessProvider>
    </ApiProvider>
  ),
})
