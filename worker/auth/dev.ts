import type { DevLoginInput } from '../../shared/contracts'
import type { VerifiedIdentity } from '../domain/identity'

/**
 * Local/test login adapter, gated by `isDevLoginEnabled` (never production).
 * The subject is the lowercased email; persistence dual-writes the legacy
 * `users.google_sub` column as `dev:<email>`, matching pre-migration rows.
 */
export const devLoginIdentity = (input: DevLoginInput): VerifiedIdentity => {
  const email = input.email.toLowerCase()
  return {
    provider: 'dev',
    subject: email,
    email,
    emailVerified: true,
    name: input.name,
    pictureUrl: null,
  }
}
