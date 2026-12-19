import { describe, expect, it } from 'vitest'

import { canResendInvitationEmail } from '../../src/lib/invitations'

const base = {
  kind: 'personal',
  email: 'friend@example.com',
  status: 'pending',
  emailDelivery: 'sent',
} as const

describe('invitation email resend rule', () => {
  it('allows a pending personal invitation whose email was delivered', () => {
    expect(canResendInvitationEmail({ ...base })).toBe(true)
  })

  it('rejects an invitation whose email was rejected', () => {
    expect(canResendInvitationEmail({ ...base, emailDelivery: 'failed' })).toBe(false)
  })

  it('rejects open links, missing emails, and non-pending invitations', () => {
    expect(canResendInvitationEmail({ ...base, kind: 'open' })).toBe(false)
    expect(canResendInvitationEmail({ ...base, email: null })).toBe(false)
    for (const status of ['accepted', 'revoked', 'expired'] as const) {
      expect(canResendInvitationEmail({ ...base, status })).toBe(false)
    }
  })

  it('rejects delivery states that were never sent', () => {
    for (const emailDelivery of ['not_requested', 'disabled'] as const) {
      expect(canResendInvitationEmail({ ...base, emailDelivery })).toBe(false)
    }
  })
})
