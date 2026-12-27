import { describe, expect, it } from 'vitest'
import { ssoErrorText } from './adapter.js'

describe('ssoErrorText', () => {
  it('explains a code it knows', () => {
    expect(ssoErrorText('denied')).toBe('Single sign-on was cancelled.')
  })

  it('gives the general text for a code it does not know', () => {
    expect(ssoErrorText('nope')).toBe('Single sign-on failed. Try again.')
  })

  it.each(['__proto__', 'constructor'])('gives the general text for %s, not what the object inherits', (code) => {
    expect(ssoErrorText(code)).toBe('Single sign-on failed. Try again.')
  })
})
