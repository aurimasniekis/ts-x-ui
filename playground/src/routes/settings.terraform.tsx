import { TerraLinkPage, type TerraLinkInfo } from '@aurimasniekis/ts-x-ui/terralink'
import { createFileRoute } from '@tanstack/react-router'
import { mock } from '../mock'

mock('GET /terralink', (): TerraLinkInfo => ({
  id: 'demo',
  name: 'Demo',
  version: '1.0.0',
  endpoint: 'https://demo.example.com',
  data_sources: [],
  resources: [
    {
      name: 'tl_demo_webhook',
      summary: 'An HTTP endpoint events are posted to.',
      description: 'Failed deliveries are tried again. The token needs `webhooks:manage`.',
      notes: ["The webhook's `secret` is kept in Terraform state."],
      example: 'resource "tl_demo_webhook" "automation" {\n  name        = "Automation"\n  url         = "https://hooks.example.com/events"\n  event_types = ["user.*"]\n}',
      import_id: "the webhook's ID",
      attributes: [
        { name: 'enabled', type: 'bool', optional: true, default: 'true', description: 'A disabled webhook receives nothing.' },
        { name: 'event_types', type: 'set(string)', optional: true, description: 'Event names or patterns; unset: all.' },
        { name: 'id', type: 'string', description: "The webhook's ID." },
        { name: 'max_attempts', type: 'number', optional: true, default: '8', min: 1, max: 20, description: 'Attempts before a delivery is given up.' },
        { name: 'name', type: 'string', required: true, min_length: 1, max_length: 100, description: 'A unique name.' },
        { name: 'region', type: 'string', optional: true, replaces: true, values: ['eu', 'us'], description: 'Where deliveries are sent from.' },
        { name: 'secret', type: 'string', sensitive: true, description: 'The signing secret.' },
        { name: 'token_wo', type: 'string', optional: true, sensitive: true, write_only: true, description: 'Sent with every delivery.' },
        { name: 'url', type: 'string', required: true, description: 'Where deliveries are posted to.' },
      ],
    },
    { name: 'tl_demo_label', summary: 'A server that does not describe the schema shows only this.' },
  ],
}))

export const Route = createFileRoute('/settings/terraform')({ component: () => <TerraLinkPage tokensPath="/settings" /> })
