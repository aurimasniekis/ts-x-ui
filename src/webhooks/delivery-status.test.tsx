import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DeliveryStatus } from './webhooks.js'

describe('DeliveryStatus', () => {
  it.each(['__proto__', 'constructor'])('shows a status it does not name as it is: %s', (status) => {
    render(<DeliveryStatus status={status} />)
    expect(screen.getByText(status)).toBeInTheDocument()
  })
})
