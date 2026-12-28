import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import type { Density } from '@aurimasniekis/ts-x-ui/theme'
import { createFileRoute } from '@tanstack/react-router'

const rows = Array.from({ length: 200 }, (_, i) => ({ id: `run-${i}` }))
const columns: Column<(typeof rows)[number]>[] = [{ id: 'id', header: 'Run', cell: (r) => r.id, rowHeader: true }]

interface Search {
  density?: Density
  rowHeight?: number
  details?: number
}

/** A virtual table with a control in every row, to move through with the arrows. */
export const Route = createFileRoute('/screens/virtual-table')({
  validateSearch: (s: Record<string, unknown>): Search => ({ density: s.density as Density | undefined, rowHeight: Number(s.rowHeight) || undefined, details: Number(s.details) || undefined }),
  component: VirtualTable,
})

function VirtualTable() {
  const { density, rowHeight, details } = Route.useSearch()
  return (
    <div className="p-4">
      <DataTable label="Runs" columns={columns} rows={rows} rowId={(r) => r.id} selectable virtualHeight="20rem" density={density} rowHeight={rowHeight} renderExpanded={details ? (r) => `Details of ${r.id}` : undefined} />
    </div>
  )
}
