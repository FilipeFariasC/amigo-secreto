import { describe, expect, it } from 'vitest'

import { localReturnTo } from '../../src/lib/navigation'

describe('localReturnTo', () => {
  it('defaults to the private dashboard after login', () => {
    expect(localReturnTo(null)).toBe('/dashboard')
    expect(localReturnTo(undefined)).toBe('/dashboard')
    expect(localReturnTo('https://evil.example')).toBe('/dashboard')
    expect(localReturnTo('//evil.example')).toBe('/dashboard')
    expect(localReturnTo('/\\evil.example')).toBe('/dashboard')
  })

  it('preserves same-site destinations, including the public home', () => {
    expect(localReturnTo('/')).toBe('/')
    expect(localReturnTo('/dashboard')).toBe('/dashboard')
    expect(localReturnTo('/events/1?x=1')).toBe('/events/1?x=1')
    expect(localReturnTo('/invite/abc')).toBe('/invite/abc')
  })
})
