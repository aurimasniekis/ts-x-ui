import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import { createFileRoute } from '@tanstack/react-router'

interface Row {
  id: string
  name: string
}
const columns: Column<Row>[] = [{ id: 'name', header: 'Name', cell: (r) => r.name }]

export const Route = createFileRoute('/table')({
  component: () => (
    <Page>
      <Page.Header title="Table" />
      <DataTable label="Rows" columns={columns} rows={[{ id: '1', name: 'One' }]} rowId={(r) => r.id} />
    </Page>
  ),
})
