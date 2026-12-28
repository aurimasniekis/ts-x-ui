import { describe, expect, it } from 'vitest'
import { distance } from './focus-wrong.js'

describe('distance', () => {
  const to = (first: number, field: number, last: number) => distance({ first, field, last }, 100, 300)

  it('does not move what is in view, also at the very edge', () => {
    expect(to(100, 120, 300)).toBe(0)
  })
  it('shows the message below and the label above', () => {
    expect(to(260, 280, 340)).toBe(48)
    expect(to(60, 80, 140)).toBe(-48)
  })
  it('gives up the label before the message', () => {
    expect(to(100, 200, 360)).toBe(68)
  })
  it('puts the field at the top when its message does not fit', () => {
    expect(to(180, 200, 900)).toBe(92)
    expect(to(60, 80, 900)).toBe(-28)
  })
})
