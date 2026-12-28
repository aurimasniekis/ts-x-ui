import { Button, ConfirmDialog, Dialog, Field, Input, Popover, Sheet } from '@aurimasniekis/ts-x-ui'
import { CommandPalette, openPalette } from '@aurimasniekis/ts-x-ui/navigation'
import { toast } from '@aurimasniekis/ts-x-ui/notifications'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

export const Route = createFileRoute('/screens/toast')({ component: ToastScreen })

/** A toast that comes while something is open, for the browser tests. It comes a moment after the button, and stays. */
function ToastScreen() {
  const [undone, setUndone] = React.useState(0)
  const [asked, setAsked] = React.useState(false)
  const say = () =>
    setTimeout(() => {
      toast('Note not saved', { description: 'Check, then try it again.', duration: Infinity, action: { label: 'Try again', onClick: () => setUndone((n) => n + 1) }, closeButton: true })
    }, 100)
  // For what has to happen while something modal is open, where no button of the page can be pressed.
  React.useEffect(() => {
    window.addEventListener('say', say)
    window.addEventListener('palette', openPalette)
    return () => {
      window.removeEventListener('say', say)
      window.removeEventListener('palette', openPalette)
    }
  })
  const inside = (
    <div className="flex flex-col gap-3">
      <Field label="Title">
        <Input />
      </Field>
      <Button onClick={say}>Show a toast</Button>
      <p>Tried again: {undone}</p>
    </div>
  )
  return (
    <main className="flex flex-col items-start gap-3 p-6">
      <Dialog>
        <Dialog.Trigger asChild>
          <Button>Open a dialog</Button>
        </Dialog.Trigger>
        <Dialog.Content
          title="New note"
          footer={
            <>
              <Dialog.Close asChild>
                <Button>Cancel</Button>
              </Dialog.Close>
              <Button variant="primary">Save</Button>
            </>
          }
        >
          {inside}
        </Dialog.Content>
      </Dialog>
      <Sheet>
        <Sheet.Trigger asChild>
          <Button>Open a drawer</Button>
        </Sheet.Trigger>
        <Sheet.Content
          title="Note"
          footer={
            <>
              <Sheet.Close asChild>
                <Button>Cancel</Button>
              </Sheet.Close>
              <Button variant="primary">Save</Button>
            </>
          }
        >
          {inside}
        </Sheet.Content>
      </Sheet>
      <Popover>
        <Popover.Trigger asChild>
          <Button>Open a popover</Button>
        </Popover.Trigger>
        <Popover.Content>{inside}</Popover.Content>
      </Popover>
      <Button onClick={() => setAsked(true)}>Open a confirm</Button>
      <ConfirmDialog open={asked} onOpenChange={setAsked} title="Delete the note?" onConfirm={() => {}}>
        <Button onClick={say}>Show a toast</Button>
      </ConfirmDialog>
      <Button onClick={openPalette}>Open the palette</Button>
      <Button onClick={say}>Show a toast</Button>
      <CommandPalette />
    </main>
  )
}
