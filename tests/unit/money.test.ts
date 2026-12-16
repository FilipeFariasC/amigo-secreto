import { describe, expect, it } from 'vitest'

import {
  formatBrlMinor,
  formatBudgetRange,
  formatMinorInput,
  parseBrlToMinor,
  parseBudgetInputs,
} from '../../shared/money'

describe('parseBrlToMinor', () => {
  it('parses common Brazilian money inputs into centavos', () => {
    expect(parseBrlToMinor('50')).toBe(5000)
    expect(parseBrlToMinor('50,00')).toBe(5000)
    expect(parseBrlToMinor('50,5')).toBe(5050)
    expect(parseBrlToMinor('1.234,56')).toBe(123456)
    expect(parseBrlToMinor('R$ 50,50')).toBe(5050)
    expect(parseBrlToMinor('50.25')).toBe(5025)
    expect(parseBrlToMinor('0')).toBe(0)
  })

  it('rejects malformed, negative, and out-of-range inputs', () => {
    expect(parseBrlToMinor('')).toBeNull()
    expect(parseBrlToMinor('   ')).toBeNull()
    expect(parseBrlToMinor('abc')).toBeNull()
    expect(parseBrlToMinor('-5')).toBeNull()
    expect(parseBrlToMinor('1.234')).toBeNull()
    expect(parseBrlToMinor('50,123')).toBeNull()
    expect(parseBrlToMinor('1.000.000,00')).toBeNull()
  })
})

describe('BRL formatting', () => {
  it('formats centavos as currency and as an input value', () => {
    expect(formatBrlMinor(5000)).toBe('R$ 50,00')
    expect(formatBrlMinor(123456)).toBe('R$ 1.234,56')
    expect(formatMinorInput(5000)).toBe('50,00')
    expect(formatMinorInput(505)).toBe('5,05')
  })

  it('formats budget ranges for different shapes', () => {
    expect(formatBudgetRange({ minMinor: 0, maxMinor: 10000 })).toBe('Até R$ 100,00')
    expect(formatBudgetRange({ minMinor: 5000, maxMinor: 5000 })).toBe('R$ 50,00')
    expect(formatBudgetRange({ minMinor: 5000, maxMinor: 10000 })).toBe('R$ 50,00 a R$ 100,00')
  })
})

describe('parseBudgetInputs', () => {
  it('clears the budget when both fields are blank', () => {
    expect(parseBudgetInputs('', '  ')).toEqual({ ok: true, budget: null })
  })

  it('defaults a blank minimum to zero when a maximum is provided', () => {
    expect(parseBudgetInputs('', '100,00')).toEqual({
      ok: true,
      budget: { minMinor: 0, maxMinor: 10000 },
    })
  })

  it('validates malformed values and inverted ranges', () => {
    expect(parseBudgetInputs('abc', '100,00')).toMatchObject({ ok: false, field: 'min' })
    expect(parseBudgetInputs('50,00', '')).toMatchObject({ ok: false, field: 'max' })
    expect(parseBudgetInputs('50,00', 'abc')).toMatchObject({ ok: false, field: 'max' })
    expect(parseBudgetInputs('100,00', '50,00')).toMatchObject({ ok: false, field: 'max' })
  })
})
