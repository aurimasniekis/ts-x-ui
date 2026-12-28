import { FileText, House } from 'lucide-react'
import * as React from 'react'
import { Button, Dialog, Drawer, DropdownMenu, Tooltip } from '@aurimasniekis/ts-x-ui'
import { AppShell, EditorLayout, Page, SplitLayout, WorkspaceLayout } from '@aurimasniekis/ts-x-ui/layouts'
import type { Navigation } from '@aurimasniekis/ts-x-ui/navigation'
import { CodeEditor } from '@aurimasniekis/ts-x-ui/editor'
import { toast } from '@aurimasniekis/ts-x-ui/notifications'
import { DataTable } from '@aurimasniekis/ts-x-ui/tables'
import { LogViewer } from '@aurimasniekis/ts-x-ui/technical'
import { createFileRoute } from '@tanstack/react-router'

type Show = 'short' | 'long' | 'split' | 'workspace' | 'editor' | 'rows' | 'log' | 'code'

export const Route = createFileRoute('/screens/frame')({
  validateSearch: (s: Record<string, unknown>): { show?: Show; header?: boolean } => ({ show: s.show as Show | undefined, header: s.header ? true : undefined }),
  component: Frame,
})

const navigation: Navigation = [
  { id: 'home', label: 'Home', to: '/screens/frame', icon: House },
  { id: 'start', label: 'Playground', to: '/', icon: FileText },
]

const rows = Array.from({ length: 200 }, (_, i) => ({ id: `row-${i + 1}` }))

const code = Array.from({ length: 200 }, (_, i) => `key${i + 1}: value`).join('\n')

/** Every third line is long enough to wrap. */
const logLines = (n: number) => Array.from({ length: n }, (_, i) => (i % 3 === 0 ? `line ${i + 1}: ${'a rather long piece of output '.repeat(8)}` : `line ${i + 1}`))

function GrowingLog() {
  const [count, setCount] = React.useState(300)
  return (
    <Page>
      <div className="flex gap-2">
        <Button onClick={() => setCount(count + 1)}>Add one line</Button>
        <Button onClick={() => setCount(count + 40)}>Add 40 lines</Button>
      </div>
      <LogViewer label="Long output" lines={logLines(count)} height="12rem" />
    </Page>
  )
}

/** Pages of the shell that the browser tests measure for sideways movement: short, long and full height. Phones get the tab bar. `rows` is a long virtual table with a control in every row, `log` a log that grows, `code` a code editor with more lines than fit. */
function Frame() {
  const { show = 'short', header } = Route.useSearch()
  return (
    <AppShell navigation={navigation} header={header ? <Overlays row /> : undefined}>
      {show === 'split' && <SplitLayout listLabel="List" detailLabel="Detail" list={header ? <p className="p-4">List</p> : <Overlays />} detail={<p className="p-4">Detail</p>} />}
      {show === 'workspace' && <WorkspaceLayout explorer={<p className="p-4">Explorer</p>}>{header ? <p className="p-4">Work</p> : <Overlays />}</WorkspaceLayout>}
      {show === 'editor' && <EditorLayout toolbar={<span>Editor</span>}><p className="p-4">Text</p></EditorLayout>}
      {show === 'rows' && (
        <Page>
          <DataTable label="Rows" columns={[{ id: 'name', header: 'Name', cell: (r: { id: string }) => r.id }]} rows={rows} rowId={(r) => r.id} virtualHeight="16rem" selectable />
        </Page>
      )}
      {show === 'log' && <GrowingLog />}
      {show === 'code' && (
        <Page>
          <CodeEditor label="Long code" value={code} />
        </Page>
      )}
      {(show === 'short' || show === 'long') && (
        <Page>
          <Page.Header title="Frame" />
          <p data-testid="centred" className="mx-auto w-40 text-center">
            Centred
          </p>
          {!header && <Overlays />}
          {show === 'long' && <div className="h-[200vh]" />}
        </Page>
      )}
    </AppShell>
  )
}

/** `row` fits in the header without making it taller. */
function Overlays({ row }: { row?: boolean }) {
  return (
    <div className={row ? 'flex gap-2' : 'flex flex-wrap gap-2 p-4'}>
      <Dialog>
        <Dialog.Trigger asChild>
          <Button>Dialog</Button>
        </Dialog.Trigger>
        <Dialog.Content title="A dialog">Text.</Dialog.Content>
      </Dialog>
      <Drawer>
        <Drawer.Trigger asChild>
          <Button>Drawer</Button>
        </Drawer.Trigger>
        <Drawer.Content title="A drawer">Text.</Drawer.Content>
      </Drawer>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <Button>Menu</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
      <Button onClick={() => toast('Saved', { duration: Infinity, closeButton: true })}>Toast</Button>
      <Tooltip content="Saved on this page">
        <Button>Tooltip</Button>
      </Tooltip>
    </div>
  )
}
