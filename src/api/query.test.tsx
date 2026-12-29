import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QueryBoundary, type QueryBoundaryProps } from './query.js'

describe('QueryBoundary', () => {
  it('shows that a retry runs until the reload has answered', async () => {
    const user = userEvent.setup()
    let answer!: (result: unknown) => void
    // A reload that is still waiting while the error is still there.
    const refetch = vi.fn(() => new Promise((resolve) => (answer = resolve)))
    const query = { data: undefined, isError: true, error: new Error('no answer'), refetch } as unknown as QueryBoundaryProps<string[]>['query']
    render(<QueryBoundary query={query} title="The notes could not be loaded">{(notes) => <p>{notes.join(', ')}</p>}</QueryBoundary>)

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Trying again' })).toHaveAttribute('aria-disabled', 'true')

    await act(async () => answer({ isError: false }))
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
