import { describe, expect, it } from 'vitest'

import {
  effectiveEventStatus,
  isProvisionalDraw,
  type EventLifecycle,
} from '../../worker/domain/eventLifecycle'

const event = (overrides: Partial<EventLifecycle> = {}): EventLifecycle => ({
  status: 'collecting',
  cancelled_at: null,
  confirmed_at: null,
  ...overrides,
})

describe('effectiveEventStatus', () => {
  it('returns the raw status when no overlay applies', () => {
    expect(effectiveEventStatus(event())).toBe('collecting')
    expect(effectiveEventStatus(event({ status: 'drawn' }))).toBe('drawn')
    expect(effectiveEventStatus(event({ status: 'archived' }))).toBe('archived')
    expect(effectiveEventStatus(event({ status: 'drawing' }))).toBe('drawing')
  })

  it('reports confirmed for a drawn event with confirmed_at', () => {
    expect(
      effectiveEventStatus(event({ status: 'drawn', confirmed_at: '2026-12-28T10:00:00.000Z' })),
    ).toBe('confirmed')
  })

  it('keeps archived ahead of confirmed', () => {
    expect(
      effectiveEventStatus(
        event({
          status: 'archived',
          confirmed_at: '2026-12-28T10:00:00.000Z',
        }),
      ),
    ).toBe('archived')
  })

  it('keeps cancellation ahead of every other state', () => {
    expect(
      effectiveEventStatus(
        event({
          status: 'drawn',
          confirmed_at: '2026-12-28T10:00:00.000Z',
          cancelled_at: '2026-12-28T11:00:00.000Z',
        }),
      ),
    ).toBe('cancelled')
    expect(
      effectiveEventStatus(
        event({
          status: 'archived',
          cancelled_at: '2026-12-28T11:00:00.000Z',
        }),
      ),
    ).toBe('cancelled')
  })
})

describe('isProvisionalDraw', () => {
  it('is true only for an uncancelled, unconfirmed drawn event', () => {
    expect(isProvisionalDraw(event({ status: 'drawn' }))).toBe(true)
    expect(
      isProvisionalDraw(event({ status: 'drawn', confirmed_at: '2026-12-28T10:00:00.000Z' })),
    ).toBe(false)
    expect(
      isProvisionalDraw(event({ status: 'drawn', cancelled_at: '2026-12-28T10:00:00.000Z' })),
    ).toBe(false)
    expect(isProvisionalDraw(event({ status: 'collecting' }))).toBe(false)
  })
})
