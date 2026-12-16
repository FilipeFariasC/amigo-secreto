import { describe, expect, it } from 'vitest'

import { devLoginIdentity } from '../../worker/auth/dev'
import { assertVerifiedIdentity, type VerifiedIdentity } from '../../worker/domain/identity'

const validIdentity = (overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity => ({
  provider: 'google',
  subject: 'subject-1',
  email: 'person@example.com',
  emailVerified: true,
  name: 'Person',
  pictureUrl: null,
  ...overrides,
})

describe('provider-neutral identity', () => {
  it('accepts a complete verified identity', () => {
    expect(() => assertVerifiedIdentity(validIdentity())).not.toThrow()
  })

  it('rejects missing boundary fields', () => {
    expect(() => assertVerifiedIdentity(validIdentity({ subject: '  ' }))).toThrow(/subject/)
    expect(() => assertVerifiedIdentity(validIdentity({ email: '' }))).toThrow(/email/)
    expect(() => assertVerifiedIdentity(validIdentity({ name: ' ' }))).toThrow(/name/)
  })

  it('builds development identities with a normalized email subject', () => {
    const identity = devLoginIdentity({ email: 'Dev.User@Example.com', name: 'Dev User' })

    expect(identity).toEqual({
      provider: 'dev',
      subject: 'dev.user@example.com',
      email: 'dev.user@example.com',
      emailVerified: true,
      name: 'Dev User',
      pictureUrl: null,
    })
  })
})
