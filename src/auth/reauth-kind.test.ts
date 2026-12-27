import { describe, expect, it } from 'vitest'
import { ApiError, createClient } from '../api/client.js'
import { goxAuth } from './adapter.js'

const kindOf = (code: string) => goxAuth(createClient()).reauthKind(new ApiError(403, code, 'Refused'))

describe('reauthKind', () => {
  it('knows what the server wants to see again', () => {
    expect([kindOf('reauth_required'), kindOf('mfa_required')]).toEqual(['password', 'code'])
  })

  it.each(['__proto__', 'constructor'])('asks for nothing on a refusal with the code %s', (code) => {
    expect(kindOf(code)).toBeUndefined()
  })
})
