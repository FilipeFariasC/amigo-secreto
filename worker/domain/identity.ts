/**
 * Provider-neutral sign-in identity.
 *
 * Authentication adapters verify provider-specific tokens or codes at the
 * boundary and return this plain shape. The rest of the application never
 * reads provider-specific claims, so a new login method only needs an adapter
 * plus persistence/configuration wiring.
 *
 * Future providers (not implemented): `facebook` (OAuth) and `email_otp`
 * (one-time PIN sent by email through the email Worker). Add the provider id
 * here together with its adapter, routes, config, docs, and tests. The database
 * stores provider ids as text, so adding a provider needs no schema migration.
 */
export type LoginProviderId = 'google' | 'dev'

export interface VerifiedIdentity {
  provider: LoginProviderId
  /** Immutable subject issued by the provider, unique within the provider. */
  subject: string
  email: string
  emailVerified: boolean
  name: string
  pictureUrl: string | null
}

const REQUIRED_TEXT_FIELDS = ['provider', 'subject', 'email', 'name'] as const

/** Defensive boundary check for identities returned by adapters. */
export const assertVerifiedIdentity = (identity: VerifiedIdentity): void => {
  for (const field of REQUIRED_TEXT_FIELDS) {
    if (identity[field].trim().length === 0) {
      throw new Error(`Verified identity is missing ${field}`)
    }
  }
}
