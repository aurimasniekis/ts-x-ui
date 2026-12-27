import { Badge, Button, Card, KVList, Text } from '@aurimasniekis/ts-x-ui'
import { DashboardLayout, DetailLayout, Page } from '@aurimasniekis/ts-x-ui/layouts'
import { story } from '../story'

export default [
  story({
    id: 'detail-layout',
    group: 'Layouts',
    title: 'Detail page',
    description: 'One thing: its sections, with the facts in a column beside them. The layout spaces the sections, so the page needs no wrapper.',
    render: () => (
      <DetailLayout
        header={<Page.Header title="Order 1042" description="Placed on 15 Nov 2026" actions={<Button variant="primary">Ship</Button>} />}
        aside={
          <Card title="Customer">
            <KVList items={[{ label: 'Name', value: 'Jane Doe' }, { label: 'Email', value: 'jane@example.com' }]} />
          </Card>
        }
      >
        <Card title="Items">
          <Text>Two bags and a bottle of oil.</Text>
        </Card>
        <Card title="Payment" actions={<Badge tone="success">Paid</Badge>}>
          <Text>Card ending 4242, 84.20 EUR.</Text>
        </Card>
        <Card title="History">
          <Text>Packed on 16 Nov 2026. Waiting for the courier.</Text>
        </Card>
      </DetailLayout>
    ),
  }),
  story({
    id: 'dashboard-layout',
    group: 'Layouts',
    title: 'Dashboard with a toolbar',
    description: 'Metrics on top, then cards. The toolbar has its own slot between the header and the metrics.',
    render: () => (
      <DashboardLayout
        header={<Page.Header title="Dashboard" description="The last seven days." />}
        toolbar={
          <>
            <Button>Filter</Button>
            <Button variant="primary">Export</Button>
          </>
        }
        metrics={
          <>
            <Card title="Orders">
              <Text>1,204</Text>
            </Card>
            <Card title="Revenue">
              <Text>18,930 EUR</Text>
            </Card>
            <Card title="Refunds">
              <Text>12</Text>
            </Card>
          </>
        }
      >
        <Card title="Busiest hours">
          <Text>Between 18:00 and 20:00.</Text>
        </Card>
        <Card title="Open issues">
          <Text>Three orders wait for a payment.</Text>
        </Card>
      </DashboardLayout>
    ),
  }),
]
