import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import type { Density } from '@aurimasniekis/ts-x-ui/theme'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ id: `run-${from + i}` }))

interface Search {
  density?: Density
  rowHeight?: number
  details?: number
  footer?: number
  plain?: number
}

/** A virtual table with a control in every row, to move through with the arrows, and with rows that come and go at the top. */
export const Route = createFileRoute('/screens/virtual-table')({
  validateSearch: (s: Record<string, unknown>): Search => ({ density: s.density as Density | undefined, rowHeight: Number(s.rowHeight) || undefined, details: Number(s.details) || undefined, footer: Number(s.footer) || undefined, plain: Number(s.plain) || undefined }),
  component: VirtualTable,
})

function VirtualTable() {
  const { density, rowHeight, details, footer, plain } = Route.useSearch()
  const [first, setFirst] = React.useState(0)
  const rows = React.useMemo(() => range(first, 200), [first])
  const columns: Column<(typeof rows)[number]>[] = [{ id: 'id', header: 'Run', cell: (r) => r.id, rowHeader: true, footer: footer ? 'count' : undefined }]
  return (
    <div className="p-4">
      <button type="button" onClick={() => setFirst((n) => n - 10)}>
        Add 10 rows
      </button>
      <button type="button" onClick={() => setFirst((n) => n - 1)}>
        Add a row
      </button>
      <button type="button" onClick={() => setFirst((n) => n + 5)}>
        Remove 5 rows
      </button>
      <DataTable label="Runs" columns={columns} rows={rows} rowId={(r) => r.id} selectable virtualHeight={plain ? undefined : '20rem'} maxHeight={plain ? '20rem' : undefined} density={density} rowHeight={rowHeight} renderExpanded={details ? (r) => `Details of ${r.id}` : undefined} />
    </div>
  )
}
