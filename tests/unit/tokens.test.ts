import { describe, expect, it } from 'vitest'

import {
  base64UrlDecode,
  base64UrlEncode,
  constantTimeEqual,
  randomToken,
  sha256Hex,
} from '../../worker/domain/tokens'

describe('tokens', () => {
  it('generates URL-safe random tokens of the requested size', () => {
    const token = randomToken(32)
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(token.length).toBeGreaterThanOrEqual(43)
    expect(randomToken(32)).not.toBe(token)
  })

  it('hashes with SHA-256 hex', async () => {
    expect(await sha256Hex('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    )
  })

  it('round-trips base64url bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
    expect([...base64UrlDecode(base64UrlEncode(bytes))]).toEqual([...bytes])
  })

  it('compares strings in constant time semantics', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true)
    expect(constantTimeEqual('abc', 'abd')).toBe(false)
    expect(constantTimeEqual('abc', 'ab')).toBe(false)
  })
})
