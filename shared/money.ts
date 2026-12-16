import type { EventBudget } from './types'

/** R$ 999.999,99 in centavos: keeps values safely inside JSON integers. */
export const MAX_BUDGET_MINOR = 99_999_999

const BRL_LOCALE = 'pt-BR'

const trimCurrencyPrefix = (raw: string): string =>
  raw
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '')

/**
 * Parses a pt-BR money input ("50", "50,00", "1.234,56", "50.00") into integer
 * centavos. Returns null for malformed, negative, or out-of-range values.
 */
export const parseBrlToMinor = (raw: string): number | null => {
  const text = trimCurrencyPrefix(raw)
  if (text.length === 0) return null

  let normalized: string
  if (text.includes(',')) {
    const valid = /^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(text) || /^\d+,\d{1,2}$/.test(text)
    if (!valid) return null
    normalized = text.replace(/\./g, '').replace(',', '.')
  } else {
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
    normalized = text
  }

  const [whole = '', fraction = ''] = normalized.split('.')
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(minor) || minor < 0 || minor > MAX_BUDGET_MINOR) return null
  return minor
}

/** Formats centavos as Brazilian currency, e.g. "R$ 50,00". */
export const formatBrlMinor = (minor: number): string =>
  new Intl.NumberFormat(BRL_LOCALE, { style: 'currency', currency: 'BRL' })
    .format(minor / 100)
    .replace(/\u00a0/g, ' ')

/** Formats centavos for a plain text input without the currency symbol. */
export const formatMinorInput = (minor: number): string =>
  `${Math.floor(minor / 100)},${String(minor % 100).padStart(2, '0')}`

/** Human-readable range for event cards and surfaces. */
export const formatBudgetRange = (budget: Pick<EventBudget, 'minMinor' | 'maxMinor'>): string => {
  const minimum = formatBrlMinor(budget.minMinor)
  const maximum = formatBrlMinor(budget.maxMinor)
  if (budget.minMinor === budget.maxMinor) return minimum
  if (budget.minMinor === 0) return `Até ${maximum}`
  return `${minimum} a ${maximum}`
}

export type BudgetInputResult =
  | { ok: true; budget: { minMinor: number; maxMinor: number } | null }
  | { ok: false; field: 'min' | 'max'; message: string }

/**
 * Maps the two optional budget inputs to API centavos. Leaving both blank
 * clears the budget; a blank minimum defaults to zero when a maximum exists.
 */
export const parseBudgetInputs = (minInput: string, maxInput: string): BudgetInputResult => {
  const minimumText = minInput.trim()
  const maximumText = maxInput.trim()
  if (minimumText === '' && maximumText === '') return { ok: true, budget: null }

  const minMinor = minimumText === '' ? 0 : parseBrlToMinor(minimumText)
  if (minMinor === null) {
    return { ok: false, field: 'min', message: 'Informe um valor mínimo válido, como 50,00.' }
  }

  const maxMinor = parseBrlToMinor(maximumText)
  if (maxMinor === null) {
    return { ok: false, field: 'max', message: 'Informe um valor máximo válido, como 100,00.' }
  }

  if (maxMinor < minMinor) {
    return {
      ok: false,
      field: 'max',
      message: 'O valor máximo precisa ser maior ou igual ao mínimo.',
    }
  }

  return { ok: true, budget: { minMinor, maxMinor } }
}
