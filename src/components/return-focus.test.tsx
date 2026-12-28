import * as React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Avatar } from './avatar.js'
import { Button } from './button.js'
import { ConfirmDialog, Dialog, DialogContent } from './dialog.js'
import { Drawer, DrawerContent } from './drawer.js'
import { ContextMenu, DropdownMenu } from './menu.js'
import { Popover } from './popover.js'
import { Combobox } from '../inputs/combobox.js'
import { CommandPalette } from '../navigation/command-palette.js'
import { openPalette, registerPaletteEntries } from '../navigation/palette.js'

// cmdk needs both, jsdom has neither.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.scrollIntoView ??= () => {}
afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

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
            <span>{r}</span>
            <button type="button">Open {r}</button>
            <Menu name={`Actions for ${r}`} onSelect={() => setAsked(r)} />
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
    const user = await ask('Actions for two')
    await user.keyboard('{Escape}')
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions for two')))
  })

  it('goes to the same control of the next row when the row is gone', async () => {
    render(<List />)
    const user = await ask('Actions for two')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions for three')))
  })

  it('moves on when the row goes only after the dialog', async () => {
    const remove = { current: () => {} }
    render(<List late remove={remove} />)
    const user = await ask('Actions for three')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions for three')))
    React.act(() => remove.current())
    await waitFor(() => expect(document.activeElement).toBe(button('Actions for two')))
  })

  it('stays where somebody moved it, when the row goes later', async () => {
    const remove = { current: () => {} }
    render(<List late remove={remove} />)
    const user = await ask('Actions for two')
    await user.click(button('Confirm'))
    await gone()
    await waitFor(() => expect(document.activeElement).toBe(button('Actions for two')))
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

/** Rows with plain buttons. What the dialog's action does is up to the test. */
function Plain({ onConfirm, control }: { onConfirm: (row: string, list: Control) => void; control?: { current?: Control } }) {
  const [rows, setRows] = React.useState(['one', 'two', 'three'])
  const [asked, setAsked] = React.useState<string>()
  const [off, setOff] = React.useState<string>()
  const list: Control = {
    remove: (row) => setRows((r) => r.filter((x) => x !== row)),
    add: (row) => setRows((r) => [row, ...r]),
    disable: setOff,
    replace: setRows,
  }
  if (control) control.current = list
  return (
    <main>
      <ul>
        {rows.map((r) => (
          <li key={r}>
            <span>{r}</span>
            {['Open', 'Edit', 'Delete'].map((a) => (
              <button key={a} type="button" aria-label={`${a} ${r}`} disabled={a === 'Delete' && off === r} onClick={() => setAsked(r)}>
                {a}
              </button>
            ))}
          </li>
        ))}
      </ul>
      <ConfirmDialog open={!!asked} onOpenChange={(o) => !o && setAsked(undefined)} title="Sure?" onConfirm={() => onConfirm(asked!, list)} />
    </main>
  )
}
interface Control {
  remove: (row: string) => void
  add: (row: string) => void
  disable: (row: string) => void
  replace: (rows: string[]) => void
}

/** Opens the dialog from a button with the keyboard. */
async function press(name: string) {
  const user = userEvent.setup()
  button(name).focus()
  await user.keyboard('{Enter}')
  await screen.findByRole('alertdialog')
  return user
}

/** Radix gives the focus back a moment after the dialog is gone. */
const settled = () => React.act(() => new Promise<void>((r) => setTimeout(r, 20)))

async function confirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(button('Confirm'))
  await gone()
  await settled()
}

describe('where the focus would not certainly help', () => {
  it.each(['/elsewhere', '/#/elsewhere', '/?page=2'])('leaves it when the page changes to %s', async (to) => {
    render(
      <Plain
        onConfirm={(row, list) => {
          window.history.pushState(null, '', to)
          list.remove(row)
        }}
      />,
    )
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(document.body)
  })

  it.each([
    ['all the rows are others', ['four', 'five']],
    ['none are left', []],
  ])('leaves it when %s, at the same address', async (_, rows) => {
    render(<Plain onConfirm={(_, list) => list.replace(rows)} />)
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(document.body)
    expect(screen.getByRole('main').hasAttribute('tabindex')).toBe(false)
  })

  it.each(['/elsewhere', '/#/elsewhere', '/#!/elsewhere'])('leaves it when the path changes to %s, though the button is still there', async (to) => {
    render(<Plain onConfirm={() => window.history.pushState(null, '', to)} />)
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(document.body)
  })

  it.each(['/?page=2', '/#part'])('returns when only the address changes to %s', async (to) => {
    render(<Plain onConfirm={() => window.history.pushState(null, '', to)} />)
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(button('Delete two'))
  })

  it('returns without scrolling the page', async () => {
    render(<Plain onConfirm={() => {}} />)
    const opener = button('Delete two')
    const user = await press('Delete two')
    const focus = vi.spyOn(opener, 'focus')
    await confirm(user)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it.each([
    ['the wheel', () => document.dispatchEvent(new Event('wheel', { bubbles: true }))],
    ['a swipe', () => document.dispatchEvent(new Event('touchmove', { bubbles: true }))],
    ['a key', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))],
  ])('does not pull back after %s', async (_, move) => {
    const control: { current?: Control } = {}
    render(<Plain control={control} onConfirm={() => {}} />)
    await confirm(await press('Delete two'))
    ;(document.activeElement as HTMLElement).blur()
    move()
    await React.act(async () => control.current!.remove('two'))
    expect(document.activeElement).toBe(document.body)
  })

  it('does not pull back after some seconds', async () => {
    const control: { current?: Control } = {}
    render(<Plain control={control} onConfirm={() => {}} />)
    await press('Delete two')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.click(button('Confirm'))
    // Once for the dialog to close, once for Radix's own timer.
    await React.act(() => vi.advanceTimersByTimeAsync(500))
    await React.act(() => vi.advanceTimersByTimeAsync(500))
    expect(document.activeElement).toBe(button('Delete two'))
    await React.act(() => vi.advanceTimersByTimeAsync(5000))
    await React.act(async () => control.current!.remove('two'))
    expect(document.activeElement).toBe(document.body)
  })

  it('takes the control at the same position of the next row', async () => {
    render(<Plain onConfirm={(row, list) => list.remove(row)} />)
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(button('Delete three'))
  })

  it('finds the neighbour after rows were added above', async () => {
    const control: { current?: Control } = {}
    render(<Plain control={control} onConfirm={(row, list) => list.remove(row)} />)
    const user = await press('Edit two')
    React.act(() => control.current!.add('new'))
    await confirm(user)
    expect(document.activeElement).toBe(button('Edit three'))
  })

  it('does not move from a disabled button to the one beside it', async () => {
    render(<Plain onConfirm={(row, list) => list.disable(row)} />)
    await confirm(await press('Delete two'))
    expect(document.activeElement).toBe(document.body)
  })

  it('does not return to the main area, where Safari leaves the focus on a click', async () => {
    function Page() {
      const [open, setOpen] = React.useState(false)
      return (
        <main tabIndex={-1}>
          <Button onClick={() => setOpen(true)}>Ask</Button>
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" onConfirm={() => {}} />
        </main>
      )
    }
    render(<Page />)
    screen.getByRole('main').focus()
    React.act(() => button('Ask').click())
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await gone()
    await settled()
    expect(document.activeElement).toBe(document.body)
  })

  it.each(['dialog', 'drawer'])('returns to the trigger of a %s, also when the focus was elsewhere', async (kind) => {
    const Root = kind === 'dialog' ? Dialog : Drawer
    const Content = kind === 'dialog' ? DialogContent : DrawerContent
    render(
      <main tabIndex={-1}>
        <Root>
          <Root.Trigger asChild>
            <Button>Show</Button>
          </Root.Trigger>
          <Content title="Details">Text</Content>
        </Root>
        <input aria-label="Search" />
      </main>,
    )
    screen.getByRole('textbox').focus()
    React.act(() => button('Show').click())
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await gone()
    await settled()
    expect(document.activeElement).toBe(button('Show'))
  })
})

describe('a dialog from a popover or the command palette', () => {
  function InPopover({ menu }: { menu?: boolean }) {
    const [open, setOpen] = React.useState(false)
    return (
      <>
        <Popover>
          <Popover.Trigger asChild>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>{menu ? <Menu name="More" onSelect={() => setOpen(true)} /> : <Button onClick={() => setOpen(true)}>Reset</Button>}</Popover.Content>
        </Popover>
        <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" onConfirm={() => {}} />
      </>
    )
  }

  it.each([false, true])('returns from a popover (with a menu: %s)', async (menu) => {
    render(<InPopover menu={menu} />)
    const user = userEvent.setup()
    button('Filters').focus()
    await user.keyboard('{Enter}')
    button(menu ? 'More' : 'Reset').focus()
    await user.keyboard(menu ? '{Enter}{Enter}' : '{Enter}')
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await gone()
    await settled()
    // The popover closed when the dialog took the focus: its button is what stays.
    expect(document.activeElement).toBe(button('Filters'))
  })

  it('returns to the field of a combobox whose footer closes it and asks', async () => {
    function Page() {
      const [open, setOpen] = React.useState(false)
      return (
        <>
          <Combobox
            aria-label="Food"
            options={[]}
            renderFooter={({ close }) => (
              <button
                type="button"
                onClick={() => {
                  close()
                  setOpen(true)
                }}
              >
                Manage
              </button>
            )}
          />
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" onConfirm={() => {}} />
        </>
      )
    }
    render(<Page />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox'))
    await user.click(button('Manage'))
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await gone()
    await settled()
    expect(document.activeElement).toBe(screen.getByRole('combobox'))
  })

  it('returns from the palette itself when Escape closes it on a page', async () => {
    render(
      <>
        <Button>Before</Button>
        <CommandPalette />
      </>,
    )
    const user = userEvent.setup()
    button('Before').focus()
    React.act(() => openPalette())
    await screen.findByRole('combobox')
    await user.keyboard('{Escape}')
    await gone()
    await settled()
    expect(document.activeElement).toBe(button('Before'))
  })

  it('returns to where the palette was opened from', async () => {
    function Page() {
      const [open, setOpen] = React.useState(false)
      React.useEffect(() => registerPaletteEntries('test', [{ id: 'ask', label: 'Ask', group: 'Actions', perform: () => setOpen(true) }]), [])
      return (
        <>
          <Button>Before</Button>
          <CommandPalette />
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" onConfirm={() => {}} />
        </>
      )
    }
    render(<Page />)
    const user = userEvent.setup()
    button('Before').focus()
    React.act(() => openPalette())
    await screen.findByRole('combobox')
    await user.keyboard('{Enter}')
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await gone()
    await settled()
    expect(document.activeElement).toBe(button('Before'))
  })
})

describe('a question inside a dialog that stays open', () => {
  function Page({ disable }: { disable?: boolean }) {
    const [form, setForm] = React.useState(false)
    const [asked, setAsked] = React.useState(false)
    const [removed, setRemoved] = React.useState(false)
    return (
      <>
        <Menu name="Edit" onSelect={() => setForm(true)} />
        <Dialog open={form} onOpenChange={setForm}>
          <DialogContent title="Profile">
            {(disable || !removed) && (
              <Button disabled={removed} onClick={() => setAsked(true)}>
                Remove picture
              </Button>
            )}
            <ConfirmDialog open={asked} onOpenChange={setAsked} title="Remove?" onConfirm={() => setRemoved(true)} />
          </DialogContent>
        </Dialog>
      </>
    )
  }

  it.each([false, true])('keeps the focus in it (button disabled: %s)', async (disable) => {
    render(<Page disable={disable} />)
    const user = userEvent.setup()
    button('Edit').focus()
    await user.keyboard('{Enter}{Enter}')
    await screen.findByRole('dialog', { name: 'Profile' })
    button('Remove picture').focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('alertdialog')
    await user.click(button('Confirm'))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await settled()
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Profile' }))
  })
})

describe('a control of the next row', () => {
  /** Rows whose one button goes, and takes its row along. */
  function Rows({ rows }: { rows: { name: string; label: string; shown?: boolean; avatar?: boolean }[] }) {
    const [left, setLeft] = React.useState(rows)
    const [asked, setAsked] = React.useState<string>()
    return (
      <>
        <ul>
          {left.map((r) => (
            <li key={r.name}>
              {r.avatar && <Avatar name={r.name} />}
              {r.shown !== false && (r.name === 'Alice' ? <a href="#row">{r.name}</a> : <button type="button">{r.name}</button>)}
              <button type="button" onClick={() => setAsked(r.name)}>
                {r.label}
              </button>
            </li>
          ))}
        </ul>
        <ConfirmDialog open={!!asked} onOpenChange={(o) => !o && setAsked(undefined)} title="Sure?" onConfirm={() => setLeft((l) => l.filter((r) => r.name !== asked))} />
      </>
    )
  }

  async function remove(rows: React.ComponentProps<typeof Rows>['rows']) {
    render(<Rows rows={rows} />)
    const user = userEvent.setup()
    screen.getAllByRole('button', { name: rows[0]!.label })[0]!.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('alertdialog')
    await confirm(user)
  }

  it.each([
    ['Delete Alice', 'Delete Bob'],
    ['Aliceを削除', 'Bobを削除'],
    ['Alice löschen', 'Bob löschen'],
    ['Delete', 'Delete'],
  ])('takes over from "%s" with "%s"', async (first, second) => {
    await remove([
      { name: 'Alice', label: first },
      { name: 'Bob', label: second },
    ])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: second }))
  })

  it('takes the name out before the initials that are part of it', async () => {
    render(
      <Rows
        rows={[
          { name: '山田太郎', label: '削除 山田太郎', avatar: true },
          { name: '佐藤花子', label: '削除 佐藤花子', avatar: true },
        ]}
      />,
    )
    // The initials come before the name, as text of their own.
    await screen.findByText('山田')
    await screen.findByText('佐藤')
    const user = userEvent.setup()
    button('削除 山田太郎').focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('alertdialog')
    await confirm(user)
    expect(document.activeElement).toBe(button('削除 佐藤花子'))
  })

  it.each([
    ['Delete selected', 'Archive everything', true],
    ['Delete Alice', 'Archive Bob', true],
    ['Alice', 'Bob', true],
    // Nothing on the page says that the names are names.
    ['Delete Alice', 'Delete Bob', false],
  ])('is not taken from "%s" to "%s" (names shown: %s)', async (first, second, shown) => {
    await remove([
      { name: 'Alice', label: first, shown },
      { name: 'Bob', label: second, shown },
    ])
    expect(document.activeElement).toBe(document.body)
  })
})

it('returns to a menu button that has an id of its own', async () => {
  function Page() {
    const [open, setOpen] = React.useState(false)
    return (
      <>
        <DropdownMenu>
          <DropdownMenu.Trigger asChild>
            <Button id="actions">Actions</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => setOpen(true)}>Delete</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
        <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" onConfirm={() => {}} />
      </>
    )
  }
  render(<Page />)
  const user = userEvent.setup()
  button('Actions').focus()
  await user.keyboard('{Enter}{Enter}')
  await screen.findByRole('alertdialog')
  await user.keyboard('{Escape}')
  await gone()
  await settled()
  expect(document.activeElement).toBe(button('Actions'))
})
