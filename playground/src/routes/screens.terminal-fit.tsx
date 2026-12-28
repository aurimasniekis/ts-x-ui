import { TerminalScreen } from '@aurimasniekis/ts-x-ui/terminal'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'
import '../demo-terminal'

/** A terminal in a box of a known width, to change its columns. */
export const Route = createFileRoute('/screens/terminal-fit')({ component: TerminalFit })

function TerminalFit() {
  const [cols, setCols] = React.useState(80)
  const [terminal, setTerminal] = React.useState<{ resize: (cols: number, rows: number) => void }>()
  React.useEffect(() => terminal?.resize(cols, 10), [terminal, cols])
  return (
    <div className="w-[900px] p-0">
      <button type="button" onClick={() => setCols(cols === 80 ? 132 : 80)}>
        Change the columns
      </button>
      <TerminalScreen label="Screen" onReady={setTerminal} />
    </div>
  )
}
