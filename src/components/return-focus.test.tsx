import * as React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Button } from './button.js'
import { ConfirmDialog, Dialog, DialogContent } from './dialog.js'
import { Drawer, DrawerContent } from './drawer.js'
import { ContextMenu, DropdownMenu } from './menu.js'

const button = (name: string) => screen.getByRole('button', { name })
const gone = () => waitFor(() => expect(screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')).toBeNull())

function Menu({ name, onSelect }: { name: string; onSelect: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <Button aria-haspopup="menu">{name}</Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.Item onSelect={onSelect}>Delete</DropdownMenu.Item>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>More</DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            <DropdownMenu.Item onSelect={onSelect}>Archive</DropdownMenu.Item>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

/** A list whose rows are removed by the dialog, or later, by whoever holds `remove`. */
function List({ late, remove }: { late?: boolean; remove?: { current: () => void } }) {
  const [rows, setRows] = React.useState(['one', 'two', 'three'])
  const [asked, setAsked] = React.useState<string>()
  const drop = (row: string) => setRows((r) => r.filter((x) => x !== row))
  return (
    <main>
      <ul>
        {rows.map((r) => (
          <li key={r}>
            <button type="button">Open {r}</button>
            <Menu name={r} onSelect={() => setAsked(r)} />
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(undefined)}
        title={`Delete ${asked ?? ''}?`}
        onConfirm={() => {
          const row = asked!
          if (late) remove!.current = () => drop(row)
          else drop(row)
        }}
      />
    </main>
  )
}

async function ask(name: string) {
  const user = userEvent.setup()
  button(name).focus()
  await user.keyboard('{Enter}')
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  await screen.findByRole('alertdialog')
  return user
}

describe('the focus after a dialog from a menu', () => {
  it('returns to the menu button', async () => {
    render(<List />)
    const user = await ask('two')
    await user.keyboard('{Escape}')
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('two')))
  })

  it('goes to the same control of the next row when the row is gone', async () => {
    render(<List />)
    const user = await ask('two')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('three')))
  })

  it('moves on when the row goes only after the dialog', async () => {
    const remove = { current: () => {} }
    render(<List late remove={remove} />)
    const user = await ask('three')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('three')))
    React.act(() => remove.current())
    await waitFor(() => expect(document.activeElement).toBe(button('two')))
  })

  it('stays where somebody moved it, when the row goes later', async () => {
    const remove = { current: () => {} }
    render(<List late remove={remove} />)
    const user = await ask('two')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('two')))
    await user.click(button('Open one'))
    React.act(() => remove.current())
    expect(document.activeElement).toBe(button('Open one'))
  })

  it('returns through a submenu', async () => {
    function Page() {
      const [open, setOpen] = React.useState(false)
      return (
        <>
          <Menu name="Actions" onSelect={() => setOpen(true)} />
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerContent title="Details">Text</DrawerContent>
          </Drawer>
        </>
      )
    }
    render(<Page />)
    const user = userEvent.setup()
    button('Actions').focus()
    await user.keyboard('{Enter}{ArrowDown}{ArrowRight}{Enter}')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions')))
  })

  it('returns to what a context menu was opened on', async () => {
    function Page() {
      const [open, setOpen] = React.useState(false)
      return (
        <>
          <ContextMenu>
            <ContextMenu.Trigger asChild>
              <button type="button">Row</button>
            </ContextMenu.Trigger>
            <ContextMenu.Content>
              <ContextMenu.Item onSelect={() => setOpen(true)}>Delete</ContextMenu.Item>
            </ContextMenu.Content>
          </ContextMenu>
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Delete row?" onConfirm={() => {}} />
        </>
      )
    }
    render(<Page />)
    const user = userEvent.setup()
    await user.pointer({ keys: '[MouseRight]', target: button('Row') })
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Row')))
  })

  it('returns past a dialog that another one replaced', async () => {
    function Page() {
      const [step, setStep] = React.useState<'form' | 'secret'>()
      return (
        <>
          <Menu name="Actions" onSelect={() => setStep('form')} />
          {step === 'form' && (
            <Dialog open>
              <DialogContent title="Form">
                <Button onClick={() => setStep('secret')}>Save</Button>
              </DialogContent>
            </Dialog>
          )}
          {step === 'secret' && (
            <Dialog open>
              <DialogContent title="Secret">
                <Button onClick={() => setStep(undefined)}>Done</Button>
              </DialogContent>
            </Dialog>
          )}
        </>
      )
    }
    render(<Page />)
    const user = userEvent.setup()
    button('Actions').focus()
    await user.keyboard('{Enter}{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions')))
  })
})
