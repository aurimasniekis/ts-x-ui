import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { ActivityFeed, type FeedEntry } from './index.js'

const entries: FeedEntry[] = [
  { id: 1, kind: 'message', text: 'I will **check** it.', author: 'Reviewer' },
  { id: 2, kind: 'action', name: 'Read', title: 'main.go', status: 'ok', durationMs: 1200, sections: [{ label: 'Output', text: 'package main' }] },
  { id: 3, kind: 'action', name: 'Test', status: 'running' },
  { id: 4, kind: 'notice', tone: 'danger', title: 'Out of tokens' },
]

it('draws output only once it is opened', async () => {
  render(<ActivityFeed entries={entries} />)
  expect(screen.getByText('check').tagName).toBe('STRONG')
  expect(screen.queryByText('package main')).toBeNull()
  await userEvent.click(screen.getByText('main.go'))
  expect(await screen.findByText('package main')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Done' })).toBeInTheDocument()
})
it('shows what is running only while more may come', () => {
  const { rerender } = render(<ActivityFeed entries={entries} />)
  expect(screen.queryByRole('img', { name: 'Running' })).toBeNull()
  rerender(<ActivityFeed entries={entries} live />)
  expect(screen.getByRole('img', { name: 'Running' })).toBeInTheDocument()
})
it('says why it is empty', () => {
  const { rerender } = render(<ActivityFeed entries={[]} />)
  expect(screen.getByText('Nothing happened.')).toBeInTheDocument()
  rerender(<ActivityFeed entries={[]} live />)
  expect(screen.getByText(/Waiting/)).toBeInTheDocument()
})
