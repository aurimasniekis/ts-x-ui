import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { McpToolClass } from './index.js'

describe('McpToolClass', () => {
  it.each(['__proto__', 'constructor'])('shows a class it does not name as it is: %s', (value) => {
    render(<McpToolClass value={value} />)
    expect(screen.getByText(value)).toBeInTheDocument()
  })
})
