import * as React from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog, Dialog } from '../components/dialog.js'
import { Input } from '../components/input.js'
import { ThemeProvider } from '../theme/provider.js'
import { toast, Toaster } from './index.js'

afterEach(() => {
  act(() => {
    toast.dismiss()
  })
  cleanup()
})

// jsdom has no pointer capture, which a toast takes when it is pressed.
HTMLElement.prototype.setPointerCapture ??= () => {}

function open(onOpenChange = vi.fn()) {
  render(
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <Dialog.Content title="New note">
          <Input aria-label="Title" />
        </Dialog.Content>
      </Dialog>
      <Toaster />
    </>,
  )
  return onOpenChange
}

const say = (text: string, onClick = () => {}) =>
  act(() => {
    toast(text, { duration: Infinity, action: { label: `Retry ${text}`, onClick } })
  })

describe('Toaster', () => {
  it('is drawn in the body, outside what the application renders into', async () => {
    const { container } = render(<Toaster />)
    say('Saved')
    const list = (await screen.findByText('Saved')).closest('[data-txu-toasts]')!
    expect(list.parentElement).toBe(document.body)
    expect(container.contains(list)).toBe(false)
  })

  it('goes into the container of a nested theme', async () => {
    render(
      <ThemeProvider scoped>
        <Toaster />
      </ThemeProvider>,
    )
    say('Saved')
    expect((await screen.findByText('Saved')).closest('[data-txu-portal]')).not.toBeNull()
  })

  it('leaves a modal dialog open when a toast is used', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    const onOpenChange = open()
    say('Not saved', retry)
    await user.click(await screen.findByText('Not saved'))
    await user.click(screen.getByRole('button', { name: 'Retry Not saved' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('lets the focus onto a toast, and gives it back when the toast goes', async () => {
    const user = userEvent.setup()
    open()
    say('First')
    say('Second')
    const title = screen.getByLabelText('Title')
    act(() => title.focus())
    const action = await screen.findByRole('button', { name: 'Retry Second' })
    act(() => action.focus())
    expect(document.activeElement).toBe(action)
    await user.keyboard('{Enter}')
    // The other toast stays, so the toaster does not give the focus back itself.
    await waitFor(() => expect(screen.queryByText('Second')).toBeNull())
    expect(screen.getByText('First')).toBeDefined()
    await waitFor(() => expect(document.activeElement).toBe(title))
  })

  it('leaves the focus in a dialog that its button opens, which gives it back to where it was before the toast', async () => {
    const user = userEvent.setup()
    function Page() {
      const [asked, setAsked] = React.useState(false)
      return (
        <>
          <Input aria-label="Search" />
          <button type="button" onClick={() => toast('Deleted', { duration: Infinity, action: { label: 'Ask', onClick: () => setAsked(true) } })}>
            Show
          </button>
          <ConfirmDialog open={asked} onOpenChange={setAsked} title="For good?" onConfirm={() => {}} />
          <Toaster />
        </>
      )
    }
    render(<Page />)
    await user.click(screen.getByText('Show'))
    const ask = await screen.findByRole('button', { name: 'Ask' })
    act(() => screen.getByLabelText('Search').focus())
    await user.click(ask)
    const cancel = await screen.findByRole('button', { name: 'Cancel' })
    await waitFor(() => expect(screen.queryByText('Deleted')).toBeNull())
    expect(document.activeElement).toBe(cancel)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search')))
  })

  it('leaves Escape to a popup that had the focus before the toast', async () => {
    const onOpenChange = open()
    say('Not saved')
    const popup = document.body.appendChild(document.createElement('div'))
    popup.setAttribute('role', 'listbox')
    popup.tabIndex = -1
    const action = await screen.findByRole('button', { name: 'Retry Not saved' })
    // Not through the dialog's trap, which a popup of the library is part of.
    act(() => void action.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: popup })))
    const escape = () => act(() => void action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    escape()
    expect(onOpenChange).not.toHaveBeenCalled()
    popup.remove()
    escape()
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })
})
