import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { NavLink } from './adapter.js'

describe('links without a router', () => {
  afterEach(() => window.history.replaceState({}, '', '/'))

  it('does not take an encoded slash for an encoded percent sign', () => {
    window.history.replaceState({}, '', '/guide/%2F')
    render(<NavLink to="/guide/%252F">Guide</NavLink>)
    expect(screen.getByRole('link', { name: 'Guide' })).not.toHaveAttribute('aria-current')
  })
})
