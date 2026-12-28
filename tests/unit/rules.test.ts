import { describe, expect, it } from 'vitest'

import {
  drawBlocker,
  invitationState,
  invitationStatusLabel,
  invitationWindow,
} from '../../worker/domain/rules'

describe('drawBlocker', () => {
  it('allows drawing before the deadline when there are enough participants', () => {
    expect(drawBlocker({ status: 'collecting', acceptedCount: 4 })).toBeNull()
    expect(drawBlocker({ status: 'collecting', acceptedCount: 5 })).toBeNull()
  })

  it('blocks with fewer than four participants', () => {
    expect(drawBlocker({ status: 'collecting', acceptedCount: 3 })).toBe('not_enough_participants')
    expect(drawBlocker({ status: 'collecting', acceptedCount: 2 })).toBe('not_enough_participants')
  })

  it('reports an existing draw', () => {
    expect(drawBlocker({ status: 'drawn', acceptedCount: 4 })).toBe('already_drawn')
    expect(drawBlocker({ status: 'confirmed', acceptedCount: 4 })).toBe('already_drawn')
    expect(drawBlocker({ status: 'archived', acceptedCount: 4 })).toBe('already_drawn')
  })

  it('blocks while another draw runs', () => {
    expect(drawBlocker({ status: 'drawing', acceptedCount: 4 })).toBe('event_not_collecting')
  })
})

describe('invitationWindow', () => {
  const now = new Date('2026-12-20T12:00:00.000Z')
  const base = {
    status: 'collecting' as const,
    cancelled_at: null,
    confirmed_at: null,
    starts_at: '2030-12-24T20:00:00.000Z',
    invitation_deadline: '2030-12-20T20:00:00.000Z',
  }

  it('is open while collecting and before the invitation deadline', () => {
    expect(invitationWindow(base, now)).toBe('collecting')
  })

  it('closes the invitation window once the invitation deadline passes while collecting', () => {
    expect(
      invitationWindow({ ...base, invitation_deadline: '2026-12-20T11:59:00.000Z' }, now),
    ).toBe('closed')
  })

  it('switches to post-draw for a provisional draw until the event start', () => {
    expect(invitationWindow({ ...base, status: 'drawn' }, now)).toBe('post_draw')
    expect(
      invitationWindow({ ...base, status: 'drawn', starts_at: '2026-12-20T11:59:00.000Z' }, now),
    ).toBe('closed')
  })

  it('is closed after confirmation, cancellation, or archival', () => {
    expect(
      invitationWindow({ ...base, status: 'drawn', confirmed_at: '2026-12-19T00:00:00.000Z' }, now),
    ).toBe('closed')
    expect(invitationWindow({ ...base, cancelled_at: '2026-12-19T00:00:00.000Z' }, now)).toBe(
      'closed',
    )
    expect(invitationWindow({ ...base, status: 'archived' }, now)).toBe('closed')
    expect(invitationWindow({ ...base, status: 'drawing' }, now)).toBe('closed')
  })
})

describe('invitationState', () => {
  const now = new Date('2026-12-20T12:00:00.000Z')

  it('is available before expiry', () => {
    expect(
      invitationState(
        { consumedAt: null, revokedAt: null, expiresAt: '2026-12-20T12:00:01.000Z' },
        now,
      ),
    ).toBe('available')
  })

  it('expires exactly at the deadline', () => {
    expect(
      invitationState(
        { consumedAt: null, revokedAt: null, expiresAt: '2026-12-20T12:00:00.000Z' },
        now,
      ),
    ).toBe('expired')
  })

  it('reports consumed and revoked states', () => {
    expect(
      invitationState(
        {
          consumedAt: '2026-12-19T00:00:00.000Z',
          revokedAt: null,
          expiresAt: '2026-12-21T00:00:00.000Z',
        },
        now,
      ),
    ).toBe('consumed')

    expect(
      invitationState(
        {
          consumedAt: null,
          revokedAt: '2026-12-19T00:00:00.000Z',
          expiresAt: '2026-12-21T00:00:00.000Z',
        },
        now,
      ),
    ).toBe('revoked')
  })

  it('maps to API labels', () => {
    expect(
      invitationStatusLabel(
        { consumedAt: null, revokedAt: null, expiresAt: '2026-12-21T00:00:00.000Z' },
        now,
      ),
    ).toBe('pending')
    expect(
      invitationStatusLabel(
        {
          consumedAt: '2026-12-19T00:00:00.000Z',
          revokedAt: null,
          expiresAt: '2026-12-21T00:00:00.000Z',
        },
        now,
      ),
    ).toBe('accepted')
    expect(
      invitationStatusLabel(
        { consumedAt: null, revokedAt: null, expiresAt: '2026-12-19T00:00:00.000Z' },
        now,
      ),
    ).toBe('expired')
  })
})
