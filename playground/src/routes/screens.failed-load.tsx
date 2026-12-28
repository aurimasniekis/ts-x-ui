import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

interface Search {
  /** No rows, so that the error takes their place. */
  empty?: number
  /** The next page fails, not the whole list. */
  more?: number
}

/** A table whose load failed. The first retry fails again, the second works. */
export const Route = createFileRoute('/screens/failed-load')({
  validateSearch: (s: Record<string, unknown>): Search => ({ empty: Number(s.empty) || undefined, more: Number(s.more) || undefined }),
  component: FailedLoad,
})

const columns: Column<{ id: string }>[] = [{ id: 'id', header: 'Run', cell: (r) => r.id, rowHeader: true }]

function FailedLoad() {
  const { empty, more } = Route.useSearch()
  const [failed, setFailed] = React.useState(true)
  const [running, setRunning] = React.useState(false)
  const tries = React.useRef(0)
  const rows = empty && failed ? [] : Array.from({ length: more && !failed ? 6 : 3 }, (_, i) => ({ id: `run-${i}` }))
  const load = () => {
    setRunning(true)
    return new Promise<{ isError: boolean }>((resolve) =>
      setTimeout(() => {
        const isError = ++tries.current < 2
        setRunning(false)
        setFailed(isError)
        resolve({ isError })
      }, 300),
    )
  }
  return (
    <div className="p-4">
      <DataTable
        label="Runs"
        columns={columns}
        rows={rows}
        rowId={(r) => r.id}
        error={failed ? new Error('No answer') : undefined}
        onRetry={load}
        loadMore={more ? { hasNextPage: failed, isFetchNextPageError: failed, isFetchingNextPage: running, fetchNextPage: load } : undefined}
      />
    </div>
  )
}
