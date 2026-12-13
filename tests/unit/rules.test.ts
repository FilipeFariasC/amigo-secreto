import { describe, expect, it } from 'vitest'

import { drawBlocker, invitationState, invitationStatusLabel } from '../../worker/domain/rules'

describe('drawBlocker', () => {
  const now = new Date('2026-12-20T12:00:00.000Z')

  it('blocks before the deadline', () => {
    expect(
      drawBlocker({
        status: 'collecting',
        deadline: '2026-12-20T13:00:00.000Z',
        acceptedCount: 5,
        now,
      }),
    ).toBe('deadline_not_reached')
  })

  it('allows drawing exactly at the deadline', () => {
    expect(
      drawBlocker({
        status: 'collecting',
        deadline: '2026-12-20T12:00:00.000Z',
        acceptedCount: 3,
        now,
      }),
    ).toBeNull()
  })

  it('blocks with fewer than three participants', () => {
    expect(
      drawBlocker({
        status: 'collecting',
        deadline: '2026-12-20T11:00:00.000Z',
        acceptedCount: 2,
        now,
      }),
    ).toBe('not_enough_participants')
  })

  it('reports an existing draw', () => {
    expect(
      drawBlocker({
        status: 'drawn',
        deadline: '2026-12-20T11:00:00.000Z',
        acceptedCount: 4,
        now,
      }),
    ).toBe('already_drawn')
  })

  it('blocks while another draw runs', () => {
    expect(
      drawBlocker({
        status: 'drawing',
        deadline: '2026-12-20T11:00:00.000Z',
        acceptedCount: 4,
        now,
      }),
    ).toBe('event_not_collecting')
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
