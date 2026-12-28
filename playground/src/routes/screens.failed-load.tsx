import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

interface Search {
  /** No rows, so that the error takes their place. */
  empty?: number
  /** The next page fails, not the whole list. */
  more?: number
  /** Nothing failed: "Load more" brings the last page, with this many new rows. */
  last?: number
  virtual?: number
  cards?: number
}

/** A table whose load failed. The first retry fails again, the second works. */
export const Route = createFileRoute('/screens/failed-load')({
  validateSearch: (s: Record<string, unknown>): Search => {
    const n = (v: unknown) => (v === undefined ? undefined : Number(v))
    return { empty: n(s.empty), more: n(s.more), last: n(s.last), virtual: n(s.virtual), cards: n(s.cards) }
  },
  component: FailedLoad,
})

const columns: Column<{ id: string }>[] = [{ id: 'id', header: 'Run', cell: (r) => <button type="button">{r.id}</button>, rowHeader: true }]
const runs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `run-${i}` }))

function FailedLoad() {
  const { empty, more, last, virtual, cards } = Route.useSearch()
  const [failed, setFailed] = React.useState(last === undefined)
  const [done, setDone] = React.useState(false)
  const [running, setRunning] = React.useState(false)
  const tries = React.useRef(0)
  const before = virtual ? 60 : 3
  const rows = empty && failed ? [] : runs(last === undefined ? (more && !failed ? 6 : 3) : before + (done ? last : 0))
  const load = () => {
    setRunning(true)
    return new Promise<{ isError: boolean }>((resolve) =>
      setTimeout(() => {
        const isError = last === undefined && ++tries.current < 2
        setRunning(false)
        setFailed(isError)
        setDone(true)
        resolve({ isError })
      }, 300),
    )
  }
  const hasNextPage = last === undefined ? failed : !done
  return (
    <div className="p-4">
      <DataTable
        label="Runs"
        columns={columns}
        // As a query without data: while it loads again it has neither rows nor an error.
        rows={cards && empty && running ? undefined : rows}
        rowId={(r) => r.id}
        view={cards ? 'cards' : undefined}
        renderCard={(r) => (
          <button type="button" className="min-h-8 px-3">
            {r.id}
          </button>
        )}
        virtualHeight={virtual ? '240px' : undefined}
        error={failed && !(cards && running) ? new Error('No answer') : undefined}
        onRetry={load}
        loadMore={more || last !== undefined ? { hasNextPage, isFetchNextPageError: !!more && failed, isFetchingNextPage: running, fetchNextPage: load } : undefined}
      />
      <button type="button" className="mt-2 min-h-8">
        After the table
      </button>
    </div>
  )
}
