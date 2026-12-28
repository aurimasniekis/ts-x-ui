import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SecretOnceDialog } from './tokens.js'

describe('SecretOnceDialog', () => {
  it('closes with one click', async () => {
    const onClose = vi.fn()
    render(<SecretOnceDialog label="Token" secret="s3cret_once" onClose={onClose} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not close with a double click, which would close the next secret unseen', async () => {
    const onClose = vi.fn()
    render(<SecretOnceDialog label="Token" secret="s3cret_once" onClose={onClose} />)
    await userEvent.setup().dblClick(screen.getByRole('button', { name: 'I have copied it' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes with the keyboard', async () => {
    const onClose = vi.fn()
    render(<SecretOnceDialog label="Token" secret="s3cret_once" onClose={onClose} />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'I have copied it' }).focus()
    await user.keyboard('{Enter}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
