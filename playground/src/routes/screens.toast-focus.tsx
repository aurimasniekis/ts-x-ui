import { Button, ConfirmDialog, Dialog, DropdownMenu, Field, Input, Popover, Select } from '@aurimasniekis/ts-x-ui'
import { Combobox } from '@aurimasniekis/ts-x-ui/inputs'
import { toast } from '@aurimasniekis/ts-x-ui/notifications'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

export const Route = createFileRoute('/screens/toast-focus')({ component: ToastFocusScreen })

const options = [
  { value: 'one', label: 'One' },
  { value: 'two', label: 'Two' },
]

/** Where the focus goes from a toast, for the browser tests. */
function ToastFocusScreen() {
  const [asked, setAsked] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [value, setValue] = React.useState('one')
  const ask = () => toast('Note deleted', { duration: Infinity, action: { label: 'Ask', onClick: () => setAsked(true) }, closeButton: true })
  const jump = (id: string) => toast('Name missing', { duration: Infinity, action: { label: 'Go to it', onClick: () => document.getElementById(id)?.focus() } })
  const footer = ({ close }: { close: () => void }) => (
    <>
      <Button>Manage</Button>
      <Button
        onClick={() => {
          close()
          setAsked(true)
        }}
      >
        Close and ask
      </Button>
      <Button onClick={close}>Done</Button>
    </>
  )
  const inside = (
    <div className="flex flex-col items-start gap-3">
      <Field label="Title">
        <Input />
      </Field>
      <Input id="name" aria-label="Name" />
      <Button onClick={ask}>Show a toast</Button>
      <Button onClick={() => jump('name')}>Show a toast that jumps</Button>
      <Popover>
        <Popover.Trigger asChild>
          <Button>Popover</Button>
        </Popover.Trigger>
        <Popover.Content aria-label="More">
          <Input aria-label="In the popover" />
        </Popover.Content>
      </Popover>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <Button>Menu</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item>Archive</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
      <Select aria-label="Select" value={value} onValueChange={setValue} options={options} />
      <Combobox aria-label="Combobox" options={options} />
      <Combobox aria-label="With a footer" options={options} renderFooter={footer} />
    </div>
  )
  return (
    <main className="flex flex-col items-start gap-3 p-6">
      <Input aria-label="Search" />
      <Input id="page-name" aria-label="Name on the page" />
      <Combobox aria-label="Footer on the page" options={options} renderFooter={footer} />
      <Button onClick={ask}>Show a toast</Button>
      <Button onClick={() => jump('page-name')}>Show a toast that jumps</Button>
      <Dialog>
        <Dialog.Trigger asChild>
          <Button>Open by trigger</Button>
        </Dialog.Trigger>
        <Dialog.Content title="New note">{inside}</Dialog.Content>
      </Dialog>
      <Button onClick={() => setOpen(true)}>Open by state</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <Dialog.Content title="New note">{inside}</Dialog.Content>
      </Dialog>
      <ConfirmDialog open={asked} onOpenChange={setAsked} title="Delete for good?" onConfirm={() => {}} />
    </main>
  )
}
