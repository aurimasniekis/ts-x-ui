import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HealthStatus } from './pages.js'

describe('HealthStatus', () => {
  it.each(['__proto__', 'constructor'])('shows a state it does not name as it is: %s', (status) => {
    render(<HealthStatus status={status} />)
    expect(screen.getByText(status)).toBeInTheDocument()
  })
})
