import { describe, expect, it } from 'vitest'

import { localReturnTo } from '../../src/lib/navigation'

describe('localReturnTo', () => {
  it('defaults to the private dashboard after login', () => {
    expect(localReturnTo(null)).toBe('/painel')
    expect(localReturnTo(undefined)).toBe('/painel')
    expect(localReturnTo('https://evil.example')).toBe('/painel')
    expect(localReturnTo('//evil.example')).toBe('/painel')
    expect(localReturnTo('/\\evil.example')).toBe('/painel')
  })

  it('preserves same-site destinations, including the public home', () => {
    expect(localReturnTo('/')).toBe('/')
    expect(localReturnTo('/painel')).toBe('/painel')
    expect(localReturnTo('/events/1?x=1')).toBe('/events/1?x=1')
    expect(localReturnTo('/invite/abc')).toBe('/invite/abc')
  })
})
