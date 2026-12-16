import type { LoginProviderId, VerifiedIdentity } from '../domain/identity'
import type { Env } from '../env'

export interface OAuthCallbackResult {
  identity: VerifiedIdentity
  returnTo: string
}

/**
 * Adapter contract for browser-redirect OAuth/OIDC login providers.
 *
 * A future social provider (for example Facebook) implements this interface,
 * adds its provider id to `LoginProviderId`, exposes its own routes/handlers,
 * and returns only a verified provider-neutral identity. Provider tokens never
 * leave the adapter. One-time PIN by email is not an OAuth redirect flow and
 * would use a separate adapter contract while sharing the same identity and
 * sign-in use case.
 */
export interface OAuthProvider {
  readonly id: LoginProviderId
  isConfigured(env: Env): boolean
  buildAuthorizationUrl(env: Env, returnTo: string): Promise<string>
  completeCallback(env: Env, code: string, state: string): Promise<OAuthCallbackResult>
}
