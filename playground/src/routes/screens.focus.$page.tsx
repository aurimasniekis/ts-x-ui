import { Button, ConfirmDialog } from '@aurimasniekis/ts-x-ui'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import * as React from 'react'

/** Rows with plain buttons. The browser tests follow the focus when the page changes and when rows go. */
export const Route = createFileRoute('/screens/focus/$page')({ component: Screen })

function Screen() {
  const { page } = Route.useParams()
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 p-6">
      <h1>{page === 'list' ? 'Items' : 'Archive'}</h1>
      {page === 'list' ? <Items /> : <Button>Restore everything</Button>}
    </main>
  )
}

function Items() {
  const navigate = useNavigate()
  const [rows, setRows] = React.useState(() => Array.from({ length: 40 }, (_, i) => `Item ${i + 1}`))
  const [asked, setAsked] = React.useState<{ action: 'Keep' | 'Archive'; row: string }>()
  // A change that somebody else made, as a live update brings it.
  React.useEffect(() => {
    const remove = (e: Event) => setRows((r) => r.filter((x) => x !== (e as CustomEvent<string>).detail))
    window.addEventListener('live-remove', remove)
    return () => window.removeEventListener('live-remove', remove)
  }, [])
  return (
    <>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row} className="flex items-center gap-2">
            <span className="flex-1">{row}</span>
            {(['Keep', 'Archive'] as const).map((action) => (
              <Button key={action} aria-label={`${action} ${row}`} onClick={() => setAsked({ action, row })}>
                {action}
              </Button>
            ))}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(undefined)}
        title={`${asked?.action} ${asked?.row}?`}
        onConfirm={() => asked?.action === 'Archive' && navigate({ to: '/screens/focus/$page', params: { page: 'archive' } })}
      />
    </>
  )
}
