import { describe, expect, it } from 'vitest'

import { randomIndex } from '../../src/lib/random'

describe('randomIndex', () => {
  it('rejects invalid ranges', () => {
    expect(() => randomIndex(0)).toThrow(RangeError)
    expect(() => randomIndex(-1)).toThrow(RangeError)
    expect(() => randomIndex(1.5)).toThrow(RangeError)
  })

  it('returns indices within the requested range', () => {
    expect(randomIndex(1)).toBe(0)
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const value = randomIndex(7)
      expect(Number.isInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(7)
    }
  })
})
