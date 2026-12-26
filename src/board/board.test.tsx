import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { Board, SortableList, type BoardColumn } from './index.js'
import { place } from './move.js'

it('places cards', () => {
  const p = { a: ['1', '2'], b: ['3'] }
  expect(place(p, '1', 'b', 1)).toEqual({ a: ['2'], b: ['3', '1'] })
  expect(place(p, '1', 'a', 1)).toEqual({ a: ['2', '1'], b: ['3'] })
  expect(place(p, '1', 'b', 99)).toEqual({ a: ['2'], b: ['3', '1'] })
})

const columns: BoardColumn<string>[] = [
  { id: 'todo', title: 'To do', cards: ['Paint', 'Sail'] },
  { id: 'done', title: 'Done', cards: [] },
  { id: 'old', title: 'Archive', cards: [], locked: true },
]
const props = { label: 'Work', columns, cardId: (c: string) => c, cardLabel: (c: string) => c, renderCard: (c: string) => <p>{c}</p> }

it('moves a card from its menu, and back when that fails', async () => {
  const user = userEvent.setup()
  let fail!: (e: Error) => void
  const onMove = vi.fn(() => new Promise((_, reject) => (fail = reject)))
  render(<Board {...props} onMove={onMove} />)
  await user.click(screen.getByRole('button', { name: 'Move Paint to…' }))
  expect(screen.getAllByRole('menuitem').map((m) => m.textContent?.trim())).toEqual(['Done'])
  await user.click(screen.getByRole('menuitem', { name: 'Done' }))
  expect(onMove).toHaveBeenCalledWith({ card: 'Paint', from: 'todo', to: 'done', index: 0 })
  const done = screen.getByRole('region', { name: 'Done' })
  expect(within(done).getByText('Paint', { selector: 'p' })).toBeInTheDocument()
  fail(new Error('offline'))
  await waitFor(() => expect(within(done).queryByText('Paint', { selector: 'p' })).toBeNull())
})
it('has nothing to move cards with when it is read-only', () => {
  render(<Board {...props} />)
  expect(screen.queryByRole('button')).toBeNull()
})
it('SortableList has a named handle for every item, unless disabled', () => {
  const list = { items: ['One', 'Two'], itemId: (i: string) => i, itemLabel: (i: string) => i, label: 'Order', onReorder: () => {}, children: (i: string) => i }
  const { rerender } = render(<SortableList {...list} />)
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Move One', 'Move Two'])
  rerender(<SortableList {...list} disabled />)
  expect(screen.queryByRole('button')).toBeNull()
})
